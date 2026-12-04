using System.Data;
using System.Globalization;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Lift.Api;

public static class LiftEndpoints
{
    public static void MapLiftEndpoints(this WebApplication app)
    {
        app.MapGet("/api/health", () => Results.Ok(new { status = "ok" }));

        var api = app.MapGroup("/api").RequireAuthorization();
        api.MapGet("/me", async (ClaimsPrincipal user, LiftDbContext db) =>
        {
            var preferences = await db.WorkoutLoggingPreferences.AsNoTracking()
                .FirstOrDefaultAsync(x => x.OwnerId == Owner(user));
            return Results.Ok(new
            {
                email = user.FindFirstValue(ClaimTypes.Email),
                workoutLoggingSettings = new
                {
                    showRpe = preferences?.ShowRpe ?? true,
                    showRir = preferences?.ShowRir ?? true
                }
            });
        });
        api.MapPut("/me/workout-settings", async (
            WorkoutLoggingSettingsInput input, LiftDbContext db, ClaimsPrincipal user) =>
        {
            var ownerId = Owner(user);
            var preferences = await db.WorkoutLoggingPreferences.FirstOrDefaultAsync(x => x.OwnerId == ownerId);
            if (preferences is null)
            {
                preferences = new WorkoutLoggingPreference { OwnerId = ownerId };
                db.WorkoutLoggingPreferences.Add(preferences);
            }
            preferences.ShowRpe = input.ShowRpe;
            preferences.ShowRir = input.ShowRir;
            await db.SaveChangesAsync();
            return Results.Ok(new { showRpe = preferences.ShowRpe, showRir = preferences.ShowRir });
        });
        api.MapPost("/auth/logout", async (SignInManager<IdentityUser> signInManager) =>
        {
            await signInManager.SignOutAsync();
            return Results.NoContent();
        });

        api.MapGet("/exercises", async (LiftDbContext db, ClaimsPrincipal user) =>
        {
            var exercises = await db.ExerciseLibrary.AsNoTracking()
                .Where(x => x.OwnerId == Owner(user))
                .OrderBy(x => x.Name)
                .ToListAsync();
            return Results.Ok(exercises.Select(ToResponse));
        });

        api.MapPost("/exercises/{id:guid}/weight-basis-preview", async (
            Guid id, ExerciseWeightBasisPreviewInput input, LiftDbContext db, ClaimsPrincipal user) =>
        {
            if (input.TargetWeightBasis != ExerciseWeightBasis.PerSide)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["targetWeightBasis"] = ["Historical conversion is available when changing recorded total loads to per-side loads."] });
            var ownerId = Owner(user);
            var exercise = await db.ExerciseLibrary.AsNoTracking()
                .FirstOrDefaultAsync(x => x.Id == id && x.OwnerId == ownerId);
            if (exercise is null) return Results.NotFound();
            if (exercise.Kind != "strength")
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["targetWeightBasis"] = ["Weight basis applies to loaded strength exercises only."] });
            return Results.Ok(await BuildWeightBasisPreview(db, exercise, ownerId));
        });

        api.MapPost("/exercises", async (ExerciseLibraryInput input, LiftDbContext db, ClaimsPrincipal user) =>
        {
            var errors = Validate(input);
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            var ownerId = Owner(user);
            var normalizedName = Normalize(input.Name);
            if (await db.ExerciseLibrary.AnyAsync(x => x.OwnerId == ownerId && x.NormalizedName == normalizedName))
                return Results.Conflict(new { message = "An exercise with that name already exists." });

            var exercise = new ExerciseDefinition
            {
                OwnerId = ownerId,
                Name = input.Name.Trim(),
                NormalizedName = normalizedName,
                Kind = input.Kind,
                WeightBasis = input.WeightBasis ?? ExerciseWeightBasis.Total,
                OneRepMaxWeightBasis = input.OneRepMaxWeightBasis ?? input.WeightBasis ?? ExerciseWeightBasis.Total,
                OneRepMaxKg = input.OneRepMaxKg
            };
            db.ExerciseLibrary.Add(exercise);
            await db.SaveChangesAsync();
            return Results.Created($"/api/exercises/{exercise.Id}", ToResponse(exercise));
        });

        api.MapPut("/exercises/{id:guid}", async (Guid id, ExerciseLibraryInput input, LiftDbContext db, ClaimsPrincipal user) =>
        {
            var errors = Validate(input);
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            var ownerId = Owner(user);
            var exercise = await db.ExerciseLibrary.FirstOrDefaultAsync(x => x.Id == id && x.OwnerId == ownerId);
            if (exercise is null) return Results.NotFound();
            var normalizedName = Normalize(input.Name);
            if (await db.ExerciseLibrary.AnyAsync(x => x.OwnerId == ownerId && x.Id != id && x.NormalizedName == normalizedName))
                return Results.Conflict(new { message = "An exercise with that name already exists." });

            var nextBasis = input.WeightBasis ?? exercise.WeightBasis;
            var oneRepMaxBasis = input.OneRepMaxWeightBasis ?? exercise.OneRepMaxWeightBasis;
            if (!ExerciseWeightBasis.IsValid(nextBasis) || !ExerciseWeightBasis.IsApplicableTo(input.Kind, nextBasis))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["weightBasis"] = ["Choose a valid basis for this exercise type."] });
            if (!ExerciseWeightBasis.IsValid(oneRepMaxBasis))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["oneRepMaxWeightBasis"] = ["Choose a valid basis for the entered 1RM."] });
            var totalSnapshots = nextBasis == ExerciseWeightBasis.PerSide && input.Kind == "strength"
                ? await WeightBasisSnapshots(db, ownerId, id, ExerciseWeightBasis.Total)
                : [];
            var needsConversion = nextBasis == ExerciseWeightBasis.PerSide && totalSnapshots.Count > 0;
            if (needsConversion && input.BasisConversion is null)
                return Results.Conflict(new
                {
                    code = "weight_basis_confirmation_required",
                    message = "Review the affected workout sets and confirm their conversion before saving this basis.",
                    preview = await BuildWeightBasisPreview(db, exercise, ownerId)
                });
            if (input.BasisConversion is not null && nextBasis != ExerciseWeightBasis.PerSide)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["basisConversion"] = ["A conversion confirmation is only valid for per-side load."] });

            await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable);
            try
            {
                if (input.BasisConversion is not null)
                {
                    var rows = await WeightBasisSnapshots(db, ownerId, id, ExerciseWeightBasis.Total);
                    var fingerprint = WeightBasisFingerprint(rows);
                    if (input.BasisConversion.ExpectedWeightBasisVersion != exercise.WeightBasisVersion ||
                        input.BasisConversion.ExpectedSetCount != rows.Count ||
                        !string.Equals(input.BasisConversion.ExpectedFingerprint, fingerprint, StringComparison.Ordinal))
                    {
                        await transaction.RollbackAsync();
                        return Results.Conflict(new { code = "weight_basis_preview_stale", message = "Saved exercise data changed. Review an updated conversion preview before saving." });
                    }

                    await WeightBasisSets(db, ownerId, id, ExerciseWeightBasis.Total)
                        .ExecuteUpdateAsync(update => update
                            .SetProperty(x => x.WeightKg, x => x.WeightKg / 2m)
                            .SetProperty(x => x.WeightBasis, ExerciseWeightBasis.PerSide));
                }

                exercise.Name = input.Name.Trim();
                exercise.NormalizedName = normalizedName;
                exercise.Kind = input.Kind;
                exercise.OneRepMaxKg = input.OneRepMaxKg;
                exercise.WeightBasis = nextBasis;
                exercise.OneRepMaxWeightBasis = oneRepMaxBasis;
                exercise.WeightBasisVersion++;
                await db.RoutineExerciseOptions.Where(x => x.ExerciseDefinitionId == id)
                    .ExecuteUpdateAsync(update => update.SetProperty(x => x.Name, exercise.Name));
                await db.SaveChangesAsync();
                await transaction.CommitAsync();
                return Results.Ok(ToResponse(exercise));
            }
            catch (DbUpdateConcurrencyException)
            {
                await transaction.RollbackAsync();
                return Results.Conflict(new { code = "weight_basis_preview_stale", message = "This exercise changed in another request. Reload it and review the saved basis before trying again." });
            }
            catch (PostgresException exception) when (exception.SqlState == PostgresErrorCodes.SerializationFailure)
            {
                await transaction.RollbackAsync();
                return Results.Conflict(new { code = "weight_basis_preview_stale", message = "Workout data changed in another request. Review an updated conversion preview before saving." });
            }
        });

        api.MapDelete("/exercises/{id:guid}", async (Guid id, LiftDbContext db, ClaimsPrincipal user) =>
        {
            var exercise = await db.ExerciseLibrary.FirstOrDefaultAsync(x => x.Id == id && x.OwnerId == Owner(user));
            if (exercise is null) return Results.NotFound();
            if (await db.RoutineExercises.AnyAsync(x => x.ExerciseDefinitionId == id) ||
                await db.RoutineExerciseOptions.AnyAsync(x => x.ExerciseDefinitionId == id) ||
                await db.WorkoutExercises.AnyAsync(x => x.ExerciseDefinitionId == id) ||
                await db.WorkoutExerciseOptions.AnyAsync(x => x.ExerciseDefinitionId == id))
                return Results.Conflict(new { message = "This exercise is used by a routine or workout. Edit those records before removing it." });
            db.ExerciseLibrary.Remove(exercise);
            await db.SaveChangesAsync();
            return Results.NoContent();
        });

        api.MapGet("/bodyweight", async (LiftDbContext db, ClaimsPrincipal user) =>
        {
            var entries = await db.BodyweightEntries.AsNoTracking()
                .Where(x => x.OwnerId == Owner(user))
                .OrderByDescending(x => x.MeasuredOn)
                .ThenByDescending(x => x.CreatedAt)
                .ToListAsync();
            return Results.Ok(entries.Select(ToResponse));
        });

        api.MapPost("/bodyweight", async (BodyweightInput input, LiftDbContext db, ClaimsPrincipal user) =>
        {
            var errors = Validate(input);
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            var entry = new BodyweightEntry
            {
                OwnerId = Owner(user),
                WeightKg = input.WeightKg,
                MeasuredOn = input.MeasuredOn
            };
            db.BodyweightEntries.Add(entry);
            await db.SaveChangesAsync();
            return Results.Created($"/api/bodyweight/{entry.Id}", ToResponse(entry));
        });

        api.MapPut("/bodyweight/{id:guid}", async (Guid id, BodyweightInput input, LiftDbContext db, ClaimsPrincipal user) =>
        {
            var errors = Validate(input);
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            var entry = await db.BodyweightEntries.FirstOrDefaultAsync(x => x.Id == id && x.OwnerId == Owner(user));
            if (entry is null) return Results.NotFound();
            entry.WeightKg = input.WeightKg;
            entry.MeasuredOn = input.MeasuredOn;
            await db.SaveChangesAsync();
            return Results.Ok(ToResponse(entry));
        });

        api.MapDelete("/bodyweight/{id:guid}", async (Guid id, LiftDbContext db, ClaimsPrincipal user) =>
        {
            var entry = await db.BodyweightEntries.FirstOrDefaultAsync(x => x.Id == id && x.OwnerId == Owner(user));
            if (entry is null) return Results.NotFound();
            db.BodyweightEntries.Remove(entry);
            await db.SaveChangesAsync();
            return Results.NoContent();
        });

        api.MapGet("/routines", async (LiftDbContext db, ClaimsPrincipal user) =>
        {
            var routines = await db.Routines.AsNoTracking()
                .Where(x => x.OwnerId == Owner(user))
                .Include(x => x.Exercises)
                    .ThenInclude(x => x.ExerciseDefinition)
                .Include(x => x.Exercises)
                    .ThenInclude(x => x.Options)
                        .ThenInclude(x => x.ExerciseDefinition)
                .OrderByDescending(x => x.CreatedAt)
                .ToListAsync();
            return Results.Ok(routines.Select(ToResponse));
        });

        api.MapPost("/routines", async (RoutineInput input, LiftDbContext db, ClaimsPrincipal user) =>
        {
            var errors = Validate(input);
            foreach (var error in ValidateExerciseOptions(input)) errors[error.Key] = error.Value;
            foreach (var error in ValidateCardioTargets(input)) errors[error.Key] = error.Value;
            foreach (var error in ValidateRoutineGroups(input)) errors[error.Key] = error.Value;
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            if (await HasUnownedExerciseAsync(input.Exercises, db, Owner(user)))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["exercises"] = ["Choose exercises from your own library."] });

            var routine = new Routine
            {
                OwnerId = Owner(user),
                Name = input.Name.Trim(),
                Exercises = await BuildExercisesAsync(input.Exercises, db, Owner(user))
            };
            foreach (var exercise in routine.Exercises) exercise.RoutineId = routine.Id;
            db.Routines.Add(routine);
            await db.SaveChangesAsync();
            return Results.Created($"/api/routines/{routine.Id}", ToResponse(routine));
        });

        api.MapPut("/routines/{id:guid}", async (Guid id, RoutineInput input, LiftDbContext db, ClaimsPrincipal user) =>
        {
            var errors = Validate(input);
            foreach (var error in ValidateExerciseOptions(input)) errors[error.Key] = error.Value;
            foreach (var error in ValidateCardioTargets(input)) errors[error.Key] = error.Value;
            foreach (var error in ValidateRoutineGroups(input)) errors[error.Key] = error.Value;
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            if (await HasUnownedExerciseAsync(input.Exercises, db, Owner(user)))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["exercises"] = ["Choose exercises from your own library."] });

            var routine = await db.Routines.Include(x => x.Exercises)
                    .ThenInclude(x => x.ExerciseDefinition)
                .Include(x => x.Exercises)
                    .ThenInclude(x => x.Options)
                        .ThenInclude(x => x.ExerciseDefinition)
                .FirstOrDefaultAsync(x => x.Id == id && x.OwnerId == Owner(user));
            if (routine is null) return Results.NotFound();
            if (await HasInvalidSlotIdsAsync(input.Exercises, routine, db))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["exercises"] = ["An exercise slot does not belong to this routine."] });

            routine.Name = input.Name.Trim();
            var originalSlots = routine.Exercises.ToList();
            var replacements = await BuildExercisesAsync(input.Exercises, db, Owner(user), originalSlots);
            var retainedIds = replacements.Select(x => x.Id).ToHashSet();
            db.RoutineExercises.RemoveRange(originalSlots.Where(x => !retainedIds.Contains(x.Id)));
            foreach (var exercise in replacements) exercise.RoutineId = routine.Id;
            db.RoutineExercises.AddRange(replacements.Where(x => originalSlots.All(old => old.Id != x.Id)));
            routine.Exercises = replacements;
            await db.SaveChangesAsync();
            return Results.Ok(ToResponse(routine));
        });

        api.MapDelete("/routines/{id:guid}", async (Guid id, LiftDbContext db, ClaimsPrincipal user) =>
        {
            var routine = await db.Routines.FirstOrDefaultAsync(x => x.Id == id && x.OwnerId == Owner(user));
            if (routine is null) return Results.NotFound();
            db.Routines.Remove(routine);
            await db.SaveChangesAsync();
            return Results.NoContent();
        });

        api.MapGet("/training-blocks", async (LiftDbContext db, ClaimsPrincipal user) =>
        {
            var blocks = await db.TrainingBlocks.AsNoTracking()
                .Where(x => x.OwnerId == Owner(user))
                .Include(x => x.Sessions).ThenInclude(x => x.WorkoutSession)
                .OrderByDescending(x => x.CreatedAt)
                .ToListAsync();
            return Results.Ok(blocks.Select(TrainingBlockScheduling.ToResponse));
        });

        api.MapGet("/training-blocks/{id:guid}", async (Guid id, LiftDbContext db, ClaimsPrincipal user) =>
        {
            var block = await db.TrainingBlocks.AsNoTracking()
                .Include(x => x.Sessions).ThenInclude(x => x.WorkoutSession)
                .FirstOrDefaultAsync(x => x.Id == id && x.OwnerId == Owner(user));
            return block is null ? Results.NotFound() : Results.Ok(TrainingBlockScheduling.ToResponse(block));
        });

        api.MapPost("/training-blocks", async (
            CreateTrainingBlockInput input, LiftDbContext db, ClaimsPrincipal user) =>
        {
            var errors = new Dictionary<string, string[]>();
            if (string.IsNullOrWhiteSpace(input.Name) || input.Name.Trim().Length > 100)
                errors["name"] = ["Enter a block name of up to 100 characters."];
            if (input.Weeks is not (4 or 6))
                errors["weeks"] = ["Choose a four- or six-week block."];
            if (input.WeeklySchedule is null || input.WeeklySchedule.Count is < 1 or > 7)
                errors["weeklySchedule"] = ["Add 1 to 7 sessions to the weekly schedule."];
            else
            {
                if (input.WeeklySchedule.Any(x => x.DayOffset is < 0 or > 6))
                    errors["weeklySchedule"] = ["Choose a day from the start date through the next six days."];
                else if (input.WeeklySchedule.Select(x => x.DayOffset).Distinct().Count() != input.WeeklySchedule.Count)
                    errors["weeklySchedule"] = ["Schedule one session per day. Choose a different day for each routine."];
            }
            if (input.Weeks is 4 or 6 && input.StartDate > DateOnly.MaxValue.AddDays(-(input.Weeks * 7 - 1)))
                errors["startDate"] = ["Choose a start date with enough calendar days for the block."];
            if (errors.Count > 0) return Results.ValidationProblem(errors);

            var ownerId = Owner(user);
            var weeklySchedule = input.WeeklySchedule!;
            var routineIds = weeklySchedule.Select(x => x.RoutineId).Distinct().ToList();
            var routines = await db.Routines.AsNoTracking()
                .Where(x => x.OwnerId == ownerId && routineIds.Contains(x.Id))
                .ToDictionaryAsync(x => x.Id);
            if (routines.Count != routineIds.Count)
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["weeklySchedule"] = ["Choose routines saved to your account."]
                });

            var block = new TrainingBlock
            {
                OwnerId = ownerId,
                Name = input.Name.Trim(),
                Weeks = input.Weeks,
                StartDate = input.StartDate
            };
            block.Sessions = TrainingBlockScheduling.CreateSessions(block, weeklySchedule, routines);
            db.TrainingBlocks.Add(block);
            await db.SaveChangesAsync();
            return Results.Created($"/api/training-blocks/{block.Id}", TrainingBlockScheduling.ToResponse(block));
        });

        api.MapPost("/training-blocks/{id:guid}/sessions/{sessionId:guid}/reschedule", async (
            Guid id, Guid sessionId, RescheduleTrainingBlockSessionInput input,
            LiftDbContext db, ClaimsPrincipal user) =>
        {
            var block = await db.TrainingBlocks
                .Include(x => x.Sessions).ThenInclude(x => x.WorkoutSession)
                .FirstOrDefaultAsync(x => x.Id == id && x.OwnerId == Owner(user));
            if (block is null) return Results.NotFound();
            var session = block.Sessions.FirstOrDefault(x => x.Id == sessionId);
            if (session is null) return Results.NotFound();
            if (input.ExpectedScheduleVersion.HasValue && input.ExpectedScheduleVersion.Value != block.ScheduleVersion)
                return Results.Conflict(new { message = "The block schedule changed. Review the current dates and try again." });

            var occupiedDates = await db.TrainingBlockSessions.AsNoTracking()
                .Where(x => x.OwnerId == block.OwnerId && x.TrainingBlockId != block.Id)
                .Select(x => x.ScheduledDate)
                .ToHashSetAsync();
            var plan = TrainingBlockScheduling.PlanReschedule(block, session, input.NewDate, occupiedDates);
            if (plan.Error is not null) return Results.Conflict(new { message = plan.Error });
            if (plan.Changes.Count == 0)
                return Results.Ok(new TrainingBlockRescheduleResponse(
                    TrainingBlockScheduling.ToResponse(block), true, false, null, []));
            if (plan.Changes.Count > 1 && !input.ConfirmChanges)
                return Results.Ok(new TrainingBlockRescheduleResponse(
                    TrainingBlockScheduling.ToResponse(block), false, true,
                    "Moving this session also moves the following pending dates. Review the changes before saving.",
                    plan.Changes));
            if (input.ConfirmChanges && input.ExpectedScheduleVersion is null)
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["expectedScheduleVersion"] = ["Reload the block before confirming these date changes."]
                });

            foreach (var change in plan.Changes)
                block.Sessions.First(x => x.Id == change.SessionId).ScheduledDate = change.ToDate;
            block.ScheduleVersion++;
            try
            {
                await db.SaveChangesAsync();
            }
            catch (DbUpdateConcurrencyException)
            {
                return Results.Conflict(new { message = "The block schedule changed. Reload it and review the dates again." });
            }
            return Results.Ok(new TrainingBlockRescheduleResponse(
                TrainingBlockScheduling.ToResponse(block), true, false, null, plan.Changes));
        });

        api.MapGet("/sessions/active", async (LiftDbContext db, ClaimsPrincipal user) =>
        {
            var session = await SessionQuery(db)
                .Where(x => x.OwnerId == Owner(user) && x.CompletedAt == null)
                .OrderByDescending(x => x.StartedAt)
                .FirstOrDefaultAsync();
            return session is null ? Results.NoContent() : Results.Ok(ToResponse(session));
        });

        api.MapGet("/sessions/{id:guid}/performance", async (Guid id, LiftDbContext db, ClaimsPrincipal user) =>
        {
            var ownerId = Owner(user);
            var active = await SessionQuery(db)
                .FirstOrDefaultAsync(x => x.Id == id && x.OwnerId == ownerId && x.CompletedAt == null);
            if (active is null) return Results.NotFound();

            var performance = new List<object>();
            foreach (var exercise in active.Exercises.Where(x => !x.Skipped))
            {
                var activeBasis = exercise.ExerciseDefinition?.WeightBasis ?? ExerciseWeightBasis.Total;
                var matchingEntries = db.WorkoutExercises.AsNoTracking().Where(x => x.Kind == exercise.Kind);
                if (exercise.ExerciseDefinitionId is Guid definitionId)
                    matchingEntries = matchingEntries.Where(x => x.ExerciseDefinitionId == definitionId);
                else
                {
                    var normalizedName = Normalize(exercise.Name);
                    matchingEntries = matchingEntries.Where(x => x.ExerciseDefinitionId == null && x.Name.ToUpper() == normalizedName);
                }

                var entries = await matchingEntries
                    .Where(x => db.WorkoutSessions.Any(past => past.Id == x.SessionId && past.OwnerId == ownerId &&
                        past.CompletedAt != null && !past.ExcludedFromStats))
                    .Include(x => x.Sets)
                    .ToListAsync();
                var sessionIds = entries.Select(x => x.SessionId).Distinct().ToArray();
                var sessions = await db.WorkoutSessions.AsNoTracking()
                    .Where(x => sessionIds.Contains(x.Id))
                    .Select(x => new { x.Id, x.WorkoutDay, x.CompletedAt })
                    .ToListAsync();
                var sessionInfo = sessions.ToDictionary(x => x.Id);
                var completedSets = entries.SelectMany(entry => entry.Sets
                        .Where(set => set.Completed)
                        .Select(set => new
                        {
                            entry.SessionId,
                            set.Order,
                            set.Reps,
                            weightKg = exercise.Kind == "bodyweight" ? set.WeightKg ?? 0m : set.WeightKg,
                            weightBasis = set.WeightBasis,
                            set.DurationSeconds
                        }))
                    .ToList();

                var pastSessions = completedSets.GroupBy(x => x.SessionId)
                    .Select(group =>
                    {
                        var info = sessionInfo[group.Key];
                        var occurredAt = info.WorkoutDay ?? info.CompletedAt!.Value;
                        var sets = group.OrderBy(x => x.Order).ToList();
                        return new
                        {
                            OccurredAt = occurredAt,
                            CompletedAt = info.CompletedAt!.Value,
                            Date = info.WorkoutDay?.ToString("yyyy-MM-dd") ?? DateOnly.FromDateTime(occurredAt).ToString("yyyy-MM-dd"),
                            Sets = sets.Select(set => new { set.Reps, set.weightKg, set.weightBasis, set.DurationSeconds }).ToList()
                        };
                    })
                    .OrderByDescending(x => x.OccurredAt)
                    .ThenByDescending(x => x.CompletedAt)
                    .ToList();
                var recentSessions = pastSessions.Take(8).Select(x => new
                {
                    date = x.Date,
                    sets = x.Sets.Select(set => new
                    {
                        reps = set.Reps,
                        weightKg = set.weightKg,
                        weightBasis = set.weightBasis,
                        durationSeconds = set.DurationSeconds
                    })
                }).ToList();
                var bestByReps = exercise.Kind == "cardio"
                    ? []
                    : completedSets.Where(x => x.Reps is > 0 && x.weightKg.HasValue)
                        .GroupBy(x => new { Reps = x.Reps!.Value, x.weightBasis })
                        .Select(group => new { reps = group.Key.Reps, weightKg = group.Max(x => x.weightKg!.Value), weightBasis = group.Key.weightBasis })
                        .OrderBy(x => x.reps)
                        .ToList();

                performance.Add(new
                {
                    workoutExerciseId = exercise.Id,
                    exerciseId = exercise.ExerciseDefinitionId,
                    name = exercise.Name,
                    kind = exercise.Kind,
                    weightBasis = activeBasis,
                    sessions = recentSessions,
                    bestByReps
                });
            }
            return Results.Ok(new { sessionId = active.Id, exercises = performance });
        });

        api.MapGet("/sessions/history", async (LiftDbContext db, ClaimsPrincipal user) =>
        {
            var sessions = await SessionQuery(db)
                .Where(x => x.OwnerId == Owner(user) && x.CompletedAt != null)
                .OrderByDescending(x => x.WorkoutDay ?? x.CompletedAt).ThenByDescending(x => x.CompletedAt)
                .Take(30)
                .ToListAsync();
            return Results.Ok(sessions.Select(ToResponse));
        });

        api.MapGet("/sessions/{id:guid}/history", async (Guid id, LiftDbContext db, ClaimsPrincipal user) =>
        {
            var session = await SessionQuery(db).FirstOrDefaultAsync(x =>
                x.Id == id && x.OwnerId == Owner(user) && x.CompletedAt != null);
            return session is null ? Results.NotFound() : Results.Ok(ToResponse(session));
        });

        api.MapPost("/sessions", async (StartSessionInput input, LiftDbContext db, ClaimsPrincipal user) =>
        {
            var ownerId = Owner(user);
            if (await db.WorkoutSessions.AnyAsync(x => x.OwnerId == ownerId && x.CompletedAt == null))
                return Results.Conflict(new { message = "Finish or discard your current workout first." });

            TrainingBlockSession? blockSession = null;
            TrainingBlock? selectedBlock = null;
            if (input.BlockSessionId.HasValue)
            {
                var block = await db.TrainingBlocks
                    .Include(x => x.Sessions).ThenInclude(x => x.WorkoutSession)
                    .FirstOrDefaultAsync(x => x.OwnerId == ownerId && x.Sessions.Any(s => s.Id == input.BlockSessionId.Value));
                if (block is null) return Results.NotFound();
                blockSession = block.Sessions.First(x => x.Id == input.BlockSessionId.Value);
                if (blockSession.WorkoutSession is not null)
                    return Results.Conflict(new { message = "This planned session already has a linked workout." });
                var earlier = block.Sessions.OrderBy(x => x.ProgramOrder)
                    .TakeWhile(x => x.Id != blockSession.Id)
                    .FirstOrDefault(x => x.WorkoutSession?.CompletedAt is null);
                if (earlier is not null)
                    return Results.Conflict(new { message = $"Complete {earlier.RoutineName} first to keep this block in order." });
                if (input.RoutineId.HasValue && input.RoutineId != blockSession.RoutineId)
                    return Results.Conflict(new { message = "This routine does not match the selected block session." });
                selectedBlock = block;
            }
            else if (!input.RoutineId.HasValue)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["routineId"] = ["Choose a routine to start a standalone workout."] });
            }

            var routineId = blockSession?.RoutineId ?? input.RoutineId;
            var routine = await db.Routines.AsNoTracking().Include(x => x.Exercises)
                    .ThenInclude(x => x.ExerciseDefinition)
                .Include(x => x.Exercises)
                    .ThenInclude(x => x.Options)
                        .ThenInclude(x => x.ExerciseDefinition)
                .FirstOrDefaultAsync(x => x.Id == routineId && x.OwnerId == ownerId);
            if (routine is null)
                return blockSession is null
                    ? Results.NotFound()
                    : Results.Conflict(new { message = "The routine saved in this block is no longer available. Edit or replace the routine before starting this session." });
            if (selectedBlock is not null) selectedBlock.ScheduleVersion++;

            var session = new WorkoutSession
            {
                OwnerId = ownerId,
                RoutineId = routine.Id,
                TrainingBlockSessionId = blockSession?.Id,
                Name = routine.Name,
                Exercises = routine.Exercises.OrderBy(x => x.Order).Select((exercise, order) => new WorkoutExercise
                {
                    Order = order,
                    RoutineSlotId = exercise.Id,
                    GroupId = exercise.GroupId,
                    SlotName = exercise.Name,
                    ExerciseDefinitionId = exercise.Options.Count == 0 ? exercise.ExerciseDefinitionId : null,
                    Kind = exercise.Options.Count == 0 ? exercise.ExerciseDefinition?.Kind ?? "strength" : "strength",
                    OneRepMaxKg = exercise.Options.Count == 0 ? exercise.ExerciseDefinition?.OneRepMaxKg : null,
                    OneRepMaxWeightBasis = exercise.Options.Count == 0 ? exercise.ExerciseDefinition?.OneRepMaxWeightBasis ?? ExerciseWeightBasis.Total : ExerciseWeightBasis.Total,
                    Section = exercise.Section,
                    TargetTempo = exercise.TargetTempo,
                    TargetHeartRateMin = exercise.TargetHeartRateMin,
                    TargetHeartRateMax = exercise.TargetHeartRateMax,
                    TargetResistanceLevel = exercise.TargetResistanceLevel,
                    TargetRpm = exercise.TargetRpm,
                    Name = exercise.Options.Count == 0 ? exercise.ExerciseDefinition?.Name ?? exercise.Name : exercise.Name,
                    Options = new[]
                    {
                        new WorkoutExerciseOption
                        {
                            Order = 0,
                            ExerciseDefinitionId = exercise.ExerciseDefinitionId,
                            Name = exercise.ExerciseDefinition?.Name ?? exercise.Name,
                            Kind = exercise.ExerciseDefinition?.Kind ?? "strength",
                            OneRepMaxKg = exercise.ExerciseDefinition?.OneRepMaxKg,
                            OneRepMaxWeightBasis = exercise.ExerciseDefinition?.OneRepMaxWeightBasis ?? ExerciseWeightBasis.Total
                        }
                    }.Concat(exercise.Options.OrderBy(x => x.Order).Select(option => new WorkoutExerciseOption
                    {
                        Order = option.Order + 1,
                        ExerciseDefinitionId = option.ExerciseDefinitionId,
                        Name = option.ExerciseDefinition?.Name ?? option.Name,
                        Kind = option.ExerciseDefinition?.Kind ?? "strength",
                        OneRepMaxKg = option.ExerciseDefinition?.OneRepMaxKg,
                        OneRepMaxWeightBasis = option.ExerciseDefinition?.OneRepMaxWeightBasis ?? ExerciseWeightBasis.Total
                    })).ToList(),
                    Sets = Enumerable.Range(0, exercise.Sets).Select(setOrder => new WorkoutSet
                    {
                        Order = setOrder,
                        TargetReps = exercise.TargetReps,
                        TargetDurationSeconds = exercise.TargetDurationSeconds,
                        WeightBasis = exercise.Options.Count == 0
                            ? exercise.ExerciseDefinition?.WeightBasis ?? ExerciseWeightBasis.Total
                            : ExerciseWeightBasis.Total
                    }).ToList()
                }).ToList()
            };
            db.WorkoutSessions.Add(session);
            try
            {
                await db.SaveChangesAsync();
            }
            catch (DbUpdateConcurrencyException) when (blockSession is not null)
            {
                return Results.Conflict(new { message = "The block schedule changed. Reload it before starting this session." });
            }
            catch (DbUpdateException) when (blockSession is not null)
            {
                return Results.Conflict(new { message = "This planned session was started elsewhere. Reload the block before continuing." });
            }
            return Results.Created($"/api/sessions/{session.Id}", ToResponse(session));
        });

        api.MapPost("/sessions/{id:guid}/exercises", async (Guid id, MovementInput input, LiftDbContext db, ClaimsPrincipal user) =>
        {
            var owner = Owner(user);
            var session = await SessionQuery(db).FirstOrDefaultAsync(x => x.Id == id && x.OwnerId == owner);
            if (session is null) return Results.NotFound();
            var movement = input.SlotId is null ? null : session.Exercises.FirstOrDefault(x => x.Id == input.SlotId);
            if (input.SlotId.HasValue && movement is null) return Results.NotFound();
            var logged = movement?.Sets.Any(HasLoggedValues) == true;
            if (input.ExerciseId is null)
            {
                if (movement is null) return Results.Conflict(new { message = "Choose an exercise to add." });
                if (!input.Skip) movement.Skipped = false;
                else
                {
                    if (logged) return Results.Conflict(new { message = "An exercise with saved set data cannot be skipped." });
                    movement.Skipped = true;
                }
            }
            else
            {
                var definition = await db.ExerciseLibrary.FirstOrDefaultAsync(x => x.Id == input.ExerciseId && x.OwnerId == owner);
                if (definition is null) return Results.NotFound();
                if (logged && session.CompletedAt.HasValue && input.ConfirmCorrection)
                {
                    if (movement!.Kind != definition.Kind)
                        return Results.Conflict(new { message = "Correcting to a different exercise type needs its sets to be reviewed individually." });
                    db.WorkoutExerciseOptions.RemoveRange(movement.Options);
                    movement.Options.Clear();
                    movement.Name = definition.Name;
                    movement.SlotName = definition.Name;
                    movement.ExerciseDefinition = definition;
                    movement.ExerciseDefinitionId = definition.Id;
                    movement.Kind = definition.Kind;
                    movement.OneRepMaxKg = definition.OneRepMaxKg;
                }
                else
                {
                    if (logged && session.CompletedAt.HasValue)
                        return Results.Conflict(new { message = "Confirm the correction to attribute these sets to a different exercise." });
                    var templates = movement?.Sets.OrderBy(x => x.Order).ToList() ?? [];
                    var setCount = movement is null ? input.Sets : Math.Max(1, templates.Count);
                    if (setCount is < 1 or > 20) return Results.BadRequest(new { message = "Choose 1 to 20 sets." });
                    if (movement is not null && !logged) movement.Skipped = true;
                    movement = new WorkoutExercise
                    {
                        Name = definition.Name,
                        SlotName = definition.Name,
                        SessionId = id,
                        Order = session.Exercises.Select(x => x.Order).DefaultIfEmpty(-1).Max() + 1,
                        ExerciseDefinition = definition,
                        ExerciseDefinitionId = definition.Id,
                        Kind = definition.Kind,
                        OneRepMaxKg = definition.OneRepMaxKg,
                        OneRepMaxWeightBasis = definition.OneRepMaxWeightBasis,
                        Sets = Enumerable.Range(0, setCount).Select(order => new WorkoutSet
                        {
                            Order = order,
                            TargetReps = templates.Count > order ? templates[order].TargetReps : 8,
                            TargetDurationSeconds = templates.Count > order ? templates[order].TargetDurationSeconds : null,
                            WeightBasis = definition.WeightBasis
                        }).ToList()
                    };
                    db.WorkoutExercises.Add(movement);
                }
            }
            await db.SaveChangesAsync();
            return Results.Ok(ToResponse(session));
        });

        api.MapPut("/sessions/{id:guid}/exercises/{workoutExerciseId:guid}/choice", async (
            Guid id, Guid workoutExerciseId, ExerciseChoiceInput input, LiftDbContext db, ClaimsPrincipal user) =>
        {
            var session = await SessionQuery(db)
                .FirstOrDefaultAsync(x => x.Id == id && x.OwnerId == Owner(user));
            if (session is null) return Results.NotFound();
            var exercise = session.Exercises.FirstOrDefault(x => x.Id == workoutExerciseId);
            if (exercise is null) return Results.NotFound();
            var choice = exercise.Options.FirstOrDefault(x => x.ExerciseDefinitionId == input.ExerciseId);
            if (choice is null) return Results.ValidationProblem(new Dictionary<string, string[]> { ["exerciseId"] = ["Choose one of the options saved for this workout."] });
            if (exercise.ExerciseDefinitionId == choice.ExerciseDefinitionId)
            {
                exercise.Skipped = false;
                foreach (var set in exercise.Sets.Where(x => !x.Completed && x.WeightKg is null))
                    set.WeightBasis = choice.ExerciseDefinition?.WeightBasis ?? ExerciseWeightBasis.Total;
                await db.SaveChangesAsync();
                return Results.Ok(ToResponse(session));
            }

            if (exercise.Sets.Any(HasLoggedValues))
                return Results.Conflict(new { message = "Add the new exercise separately to keep these logged sets." });
            exercise.ExerciseDefinitionId = choice.ExerciseDefinitionId;
            exercise.ExerciseDefinition = choice.ExerciseDefinition;
            exercise.Name = choice.Name;
            exercise.Kind = choice.Kind;
            exercise.OneRepMaxKg = choice.OneRepMaxKg;
            exercise.OneRepMaxWeightBasis = choice.ExerciseDefinition?.OneRepMaxWeightBasis ?? choice.OneRepMaxWeightBasis;
            exercise.Skipped = false;
            foreach (var set in exercise.Sets.Where(x => !x.Completed && x.WeightKg is null))
                set.WeightBasis = choice.ExerciseDefinition?.WeightBasis ?? ExerciseWeightBasis.Total;
            await db.SaveChangesAsync();
            return Results.Ok(ToResponse(session));
        });

        api.MapPut("/sessions/{id:guid}/sets/{setId:guid}", async (
            Guid id, Guid setId, SetInput input, LiftDbContext db, ClaimsPrincipal user) =>
        {
            var session = await SessionQuery(db)
                .FirstOrDefaultAsync(x => x.Id == id && x.OwnerId == Owner(user));
            if (session is null) return Results.NotFound();
            var set = session.Exercises.SelectMany(x => x.Sets).FirstOrDefault(x => x.Id == setId);
            if (set is null) return Results.NotFound();
            var exercise = session.Exercises.First(x => x.Sets.Any(s => s.Id == setId));
            var preferences = await db.WorkoutLoggingPreferences.AsNoTracking()
                .FirstOrDefaultAsync(x => x.OwnerId == Owner(user));
            var rpe = preferences?.ShowRpe == false ? set.Rpe : input.Rpe;
            var rir = preferences?.ShowRir == false ? set.Rir : input.Rir;
            var errors = Validate(input with { Rpe = rpe, Rir = rir });
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            if (exercise.ExerciseDefinitionId is null && session.CompletedAt is null)
                return Results.Conflict(new { message = "Choose an exercise option before logging sets." });

            if (input.Completed && exercise.Kind == "strength" && input.WeightKg is null)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["weightKg"] = ["Enter an external load to complete this strength set."] });
            if (input.Completed && (exercise.Kind is "strength" or "bodyweight") && (input.Reps is null or < 1))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["reps"] = ["Enter at least one rep to complete this set."] });
            if (input.Completed && exercise.Kind == "cardio" && (input.DurationSeconds is null or < 1))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["durationSeconds"] = ["Enter at least one second to complete a cardio interval."] });

            if (!set.Completed && set.WeightKg is null && exercise.Kind == "strength")
                set.WeightBasis = exercise.ExerciseDefinition?.WeightBasis ?? ExerciseWeightBasis.Total;
            set.WeightKg = input.WeightKg;
            set.Reps = input.Reps;
            set.Rpe = rpe;
            set.Rir = rir;
            set.ActualTempo = string.IsNullOrWhiteSpace(input.ActualTempo) ? null : input.ActualTempo.Trim();
            set.DurationSeconds = input.DurationSeconds;
            set.HeartRateBpm = input.HeartRateBpm;
            set.ResistanceLevel = input.ResistanceLevel;
            set.Rpm = input.Rpm;
            set.Completed = input.Completed;
            set.BodyMassKg = session.CompletedAt != null && exercise.Kind == "bodyweight" ? set.BodyMassKg : input.Completed && exercise.Kind == "bodyweight"
                ? await db.BodyweightEntries.AsNoTracking()
                    .Where(x => x.OwnerId == Owner(user))
                    .OrderByDescending(x => x.MeasuredOn)
                    .ThenByDescending(x => x.CreatedAt)
                    .Select(x => (decimal?)x.WeightKg)
                    .FirstOrDefaultAsync()
                : null;
            await db.SaveChangesAsync();
            return Results.Ok(ToResponse(session));
        });

        api.MapPut("/sessions/{id:guid}/notes", async (
            Guid id, NotesInput input, LiftDbContext db, ClaimsPrincipal user) =>
        {
            if (input.Notes is null || input.Notes.Length > 2000)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["notes"] = ["Notes must be 2,000 characters or fewer."] });
            var session = await db.WorkoutSessions.FirstOrDefaultAsync(x =>
                x.Id == id && x.OwnerId == Owner(user) && x.CompletedAt == null);
            if (session is null) return Results.NotFound();
            session.Notes = input.Notes.Trim();
            await db.SaveChangesAsync();
            return Results.NoContent();
        });

        api.MapPut("/sessions/{id:guid}/rating", async (
            Guid id, RatingInput input, LiftDbContext db, ClaimsPrincipal user) =>
        {
            var errors = Validate(input);
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            var session = await db.WorkoutSessions.FirstOrDefaultAsync(x =>
                x.Id == id && x.OwnerId == Owner(user) && x.CompletedAt == null);
            if (session is null) return Results.NotFound();
            session.Rating = input.Rating;
            session.RatingNote = input.Note.Trim();
            await db.SaveChangesAsync();
            return Results.NoContent();
        });

        api.MapPost("/sessions/{id:guid}/finish", async (Guid id, LiftDbContext db, ClaimsPrincipal user) =>
        {
            var session = await SessionQuery(db)
                .FirstOrDefaultAsync(x => x.Id == id && x.OwnerId == Owner(user) && x.CompletedAt == null);
            if (session is null) return Results.NotFound();
            if (!session.Exercises.SelectMany(x => x.Sets).Any(x => x.Completed))
                return Results.BadRequest(new { message = "Complete at least one set before finishing." });
            session.CompletedAt = DateTime.UtcNow;
            await db.SaveChangesAsync();
            return Results.Ok(ToResponse(session));
        });

        api.MapDelete("/sessions/{id:guid}", async (Guid id, LiftDbContext db, ClaimsPrincipal user) =>
        {
            var session = await db.WorkoutSessions.FirstOrDefaultAsync(x =>
                x.Id == id && x.OwnerId == Owner(user) && x.CompletedAt == null);
            if (session is null) return Results.NotFound();
            db.WorkoutSessions.Remove(session);
            await db.SaveChangesAsync();
            return Results.NoContent();
        });

        api.MapPut("/sessions/{id:guid}/history", async (Guid id, HistoryInput input, LiftDbContext db, ClaimsPrincipal user) =>
        {
            if (string.IsNullOrWhiteSpace(input.Name) || input.Name.Length > 100 || input.Notes is null || input.Notes.Length > 2000 || input.Note is null || input.Note.Length > 500 || input.Rating is < 1 or > 5)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["history"] = ["Enter a name of up to 100 characters, valid notes and a rating from 1 to 5."] });
            var session = await db.WorkoutSessions.FirstOrDefaultAsync(x => x.Id == id && x.OwnerId == Owner(user) && x.CompletedAt != null);
            if (session is null) return Results.NotFound();
            if (input.WorkoutDate is DateOnly day) session.WorkoutDay = day.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
            session.Name = input.Name.Trim(); session.Notes = input.Notes.Trim(); session.Rating = input.Rating;
            session.RatingNote = input.Note.Trim(); session.ExcludedFromStats = input.ExcludedFromStats;
            await db.SaveChangesAsync();
            return Results.NoContent();
        });

        api.MapDelete("/sessions/{id:guid}/history", async (Guid id, LiftDbContext db, ClaimsPrincipal user) =>
        {
            var session = await db.WorkoutSessions.FirstOrDefaultAsync(x => x.Id == id && x.OwnerId == Owner(user) && x.CompletedAt != null);
            if (session is null) return Results.NotFound();
            db.WorkoutSessions.Remove(session);
            await db.SaveChangesAsync();
            return Results.NoContent();
        });

        api.MapGet("/exercises/{id:guid}/progress", async (Guid id, LiftDbContext db, ClaimsPrincipal user) =>
        {
            var exercise = await db.ExerciseLibrary.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id && x.OwnerId == Owner(user));
            if (exercise is null) return Results.NotFound();
        var sessions = await SessionQuery(db)
                .Where(x => x.OwnerId == Owner(user) && x.CompletedAt != null && !x.ExcludedFromStats)
                .OrderByDescending(x => x.WorkoutDay ?? x.CompletedAt).ThenByDescending(x => x.CompletedAt)
                .Take(365)
                .ToListAsync();
            var points = new List<object>();
            var history = new List<object>();
            foreach (var session in sessions.OrderBy(x => x.EffectiveDate))
            {
                var sets = session.Exercises.Where(x => x.ExerciseDefinitionId == id)
                    .SelectMany(x => x.Sets.Where(set => set.Completed)
                        .Select(set => new { x.Kind, Set = set }))
                    .ToList();
                if (sets.Count == 0) continue;
                var date = session.WorkoutDay?.ToString("yyyy-MM-dd") ?? session.CompletedAt?.ToString("O");
                history.Add(new
                {
                    date,
                    sets = sets.Select(x => new
                    {
                        reps = x.Set.Reps,
                        weightKg = x.Set.WeightKg,
                        weightBasis = x.Set.WeightBasis
                    }).ToList()
                });
                var comparableSets = sets.Where(x => x.Set.WeightBasis == exercise.WeightBasis).ToList();
                if (comparableSets.Count == 0) continue;
                var loads = comparableSets.Select(x => EffectiveLoad(x.Kind, x.Set)).Where(x => x.HasValue).Select(x => x!.Value).ToList();
                var reps = comparableSets.Sum(x => x.Set.Reps ?? 0);
                var estimatedMax = comparableSets.Select(x => EstimateOneRepMax(x.Kind, x.Set)).Where(x => x.HasValue).Select(x => x!.Value).ToList();
                var volumeComplete = comparableSets.Count > 0 && comparableSets.All(x => EffectiveLoad(x.Kind, x.Set).HasValue && x.Set.Reps.HasValue);
                decimal? volumeKg = volumeComplete ? comparableSets.Sum(x => ExerciseWeightBasis.TonnageLoad(x.Kind, x.Set)!.Value * x.Set.Reps!.Value) : null;
                points.Add(new
                {
                    date,
                    weightBasis = exercise.WeightBasis,
                    bestLoadKg = loads.Count > 0 ? loads.Max() : (decimal?)null,
                    totalReps = reps,
                    estimatedOneRmKg = estimatedMax.Count > 0 ? estimatedMax.Max() : (decimal?)null,
                    volumeKg,
                    volumeComplete,
                    sets = comparableSets.Select(x => new
                    {
                        reps = x.Set.Reps,
                        weightKg = x.Set.WeightKg,
                        weightBasis = x.Set.WeightBasis
                    }).ToList()
                });
            }
            return Results.Ok(new { exerciseId = exercise.Id, exercise.Name, weightBasis = exercise.WeightBasis, points, history });
        });

        api.MapGet("/stats", async (LiftDbContext db, ClaimsPrincipal user) =>
        {
            var sessions = await SessionQuery(db)
                .Where(x => x.OwnerId == Owner(user) && x.CompletedAt != null && !x.ExcludedFromStats)
                .ToListAsync();
            var today = DateTime.UtcNow.Date;
            var monday = today.AddDays(-((int)today.DayOfWeek + 6) % 7);
            var weeklySets = sessions.Where(x => x.EffectiveDate >= monday)
                .Sum(x => x.Exercises.Sum(e => e.Sets.Count(s => s.Completed)));
            var bests = sessions.SelectMany(x => x.Exercises)
                .SelectMany(e => e.Sets.Where(s => s.Completed && s.WeightKg.HasValue)
                    .Select(s => new { e.ExerciseDefinitionId, e.Name, e.Kind, s.WeightBasis, s.WeightKg }))
                .GroupBy(x => new
                {
                    Key = x.ExerciseDefinitionId?.ToString() ?? Normalize(x.Name),
                    x.Kind,
                    WeightBasis = x.Kind == "strength" ? x.WeightBasis : ExerciseWeightBasis.Total
                })
                .Select(g => new
                {
                    exerciseId = g.First().ExerciseDefinitionId,
                    exercise = g.First().Name,
                    weightBasis = g.Key.Kind == "strength" ? g.Key.WeightBasis : null,
                    weightKg = g.Max(x => x.WeightKg)
                })
                .OrderBy(x => x.exercise)
                .ToList();
            var personalRecords = sessions.SelectMany(session => session.Exercises
                    .Where(exercise => exercise.Kind != "cardio")
                    .SelectMany(exercise => exercise.Sets.Where(set => set.Completed)
                        .Select(set => new { exercise.ExerciseDefinitionId, exercise.Name, exercise.Kind, Set = set })))
                .GroupBy(x => new { Key = x.ExerciseDefinitionId?.ToString() ?? Normalize(x.Name), x.Kind, x.Set.WeightBasis })
                .Select(group =>
                {
                    var rows = group.ToList();
                    var loadedRows = rows.Select(row => new { row.ExerciseDefinitionId, row.Name, Load = EffectiveLoad(row.Kind, row.Set), Reps = row.Set.Reps })
                        .Where(row => row.Load.HasValue).ToList();
                    var mostReps = loadedRows.Where(row => row.Reps.HasValue).OrderByDescending(row => row.Reps).FirstOrDefault();
                    var estimates = rows.Select(row => EstimateOneRepMax(row.Kind, row.Set)).Where(value => value.HasValue).Select(value => value!.Value).ToList();
                    return new
                    {
                        exerciseId = rows[0].ExerciseDefinitionId,
                        exercise = rows[0].Name,
                        weightBasis = group.Key.Kind == "strength" ? group.Key.WeightBasis : null,
                        heaviestSetKg = loadedRows.Count > 0 ? loadedRows.Max(row => row.Load) : (decimal?)null,
                        mostReps = mostReps?.Reps,
                        mostRepsAtKg = mostReps?.Load,
                        estimatedOneRmKg = estimates.Count > 0 ? estimates.Max() : (decimal?)null
                    };
                })
                .OrderBy(row => row.exercise)
                .ToList();
            var tonnageRecords = sessions.Select(SessionTonnage).Where(result => result.Complete && result.TonnageKg.HasValue)
                .Select(result => result.TonnageKg!.Value).ToList();
            var sessionTonnageRecordKg = tonnageRecords.Count > 0 ? tonnageRecords.Max() : (decimal?)null;
            return Results.Ok(new { workouts = sessions.Count, weeklySets, bests, personalRecords, sessionTonnageRecordKg });
        });

        api.MapGet("/review/snapshot", async (
            DateOnly? startDate, DateOnly? endDate, string? timeZoneId,
            ReviewChatService review, ClaimsPrincipal user, CancellationToken cancellationToken) =>
        {
            if (startDate is null || endDate is null || !ReviewSnapshotBuilder.IsValidRange(startDate.Value, endDate.Value))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["range"] = ["Choose a date range of 1 to 31 days."] });
            var snapshot = await review.GetSnapshotAsync(Owner(user), startDate.Value, endDate.Value, timeZoneId, cancellationToken);
            return snapshot is null ? Results.NotFound() : Results.Ok(snapshot);
        });

        api.MapGet("/training-review", async (LiftDbContext db, ClaimsPrincipal user, IConfiguration configuration) =>
        {
            var today = DateTime.UtcNow.Date;
            var earliest = TrainingReviewAnalysis.EarliestDate(today);
            var sessions = await SessionQuery(db)
                .Where(x => x.OwnerId == Owner(user) && x.CompletedAt != null && !x.ExcludedFromStats &&
                    (x.WorkoutDay ?? x.CompletedAt) >= earliest)
                .ToListAsync();
            return Results.Ok(TrainingReviewAnalysis.Create(sessions, today, aiSummaryAvailable: false));
        });

        api.MapGet("/review/conversations", async (
            ReviewChatService review, ClaimsPrincipal user, CancellationToken cancellationToken) =>
            Results.Ok(await review.ListAsync(Owner(user), cancellationToken)));

        api.MapPost("/review/conversations", async (
            ReviewConversationInput input, ReviewChatService review, ClaimsPrincipal user, CancellationToken cancellationToken) =>
        {
            if (!ReviewSnapshotBuilder.IsValidRange(input.StartDate, input.EndDate))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["range"] = ["Choose a date range of 1 to 31 days."] });
            var conversation = await review.CreateAsync(Owner(user), input.StartDate, input.EndDate, input.TimeZoneId, cancellationToken);
            return Results.Created($"/api/review/conversations/{conversation.Conversation.Id}", conversation);
        });

        api.MapGet("/review/conversations/{conversationId:guid}", async (
            Guid conversationId, ReviewChatService review, ClaimsPrincipal user, CancellationToken cancellationToken) =>
        {
            var conversation = await review.GetAsync(Owner(user), conversationId, cancellationToken);
            return conversation is null ? Results.NotFound() : Results.Ok(conversation);
        });

        api.MapPut("/review/conversations/{conversationId:guid}/scope", async (
            Guid conversationId, ReviewConversationInput input, ReviewChatService review,
            ClaimsPrincipal user, CancellationToken cancellationToken) =>
        {
            if (!ReviewSnapshotBuilder.IsValidRange(input.StartDate, input.EndDate))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["range"] = ["Choose a date range of 1 to 31 days."] });
            var conversation = await review.UpdateScopeAsync(Owner(user), conversationId, input.StartDate,
                input.EndDate, input.TimeZoneId, cancellationToken);
            return conversation is null ? Results.NotFound() : Results.Ok(conversation);
        });

        api.MapPost("/review/conversations/{conversationId:guid}/messages", async (
            Guid conversationId, ReviewChatQuestionInput input, ReviewChatService review,
            ClaimsPrincipal user, CancellationToken cancellationToken) =>
        {
            if (string.IsNullOrWhiteSpace(input.Question) || input.Question.Trim().Length > 1000)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["question"] = ["Enter a question of up to 1,000 characters."] });
            var result = await review.SendAsync(Owner(user), conversationId, input.Question, cancellationToken);
            return result is null ? Results.NotFound() : Results.Ok(result);
        });

        api.MapDelete("/review/conversations/{conversationId:guid}", async (
            Guid conversationId, ReviewChatService review, ClaimsPrincipal user, CancellationToken cancellationToken) =>
            await review.DeleteAsync(Owner(user), conversationId, cancellationToken) ? Results.NoContent() : Results.NotFound());
    }

    private static bool HasLoggedValues(WorkoutSet set) => set.Completed || set.WeightKg.HasValue || set.Reps.HasValue ||
        set.BodyMassKg.HasValue || set.Rpe.HasValue || set.Rir.HasValue || set.ActualTempo is not null ||
        set.DurationSeconds.HasValue || set.HeartRateBpm.HasValue || set.ResistanceLevel.HasValue || set.Rpm.HasValue;

    private static string Owner(ClaimsPrincipal user) => user.FindFirstValue(ClaimTypes.NameIdentifier)!;

    private static IQueryable<WorkoutSession> SessionQuery(LiftDbContext db) =>
        db.WorkoutSessions
            .Include(x => x.Exercises).ThenInclude(x => x.Sets)
            .Include(x => x.Exercises).ThenInclude(x => x.ExerciseDefinition)
            .Include(x => x.Exercises).ThenInclude(x => x.Options).ThenInclude(x => x.ExerciseDefinition)
            .AsSplitQuery();

    private static async Task<List<RoutineExercise>> BuildExercisesAsync(
        List<ExerciseInput> exercises, LiftDbContext db, string ownerId, List<RoutineExercise>? existing = null)
    {
        var result = new List<RoutineExercise>();
        var existingById = existing?.ToDictionary(x => x.Id) ?? [];
        for (var order = 0; order < exercises.Count; order++)
        {
            var input = exercises[order];
            var slot = input.Id is Guid slotId && existingById.Remove(slotId, out var current)
                ? current
                : new RoutineExercise { Name = "" };
            var requestedOptions = input.Options is { Count: > 0 }
                ? input.Options
                : [new ExerciseOptionInput(input.Name, input.ExerciseId)];
            var resolved = new List<ExerciseDefinition>();
            foreach (var option in requestedOptions)
            {
                var optionName = option.Name.Trim();
                var normalizedName = Normalize(optionName);
                var libraryExercise = option.ExerciseId is Guid exerciseId
                    ? await db.ExerciseLibrary.FirstOrDefaultAsync(x => x.Id == exerciseId && x.OwnerId == ownerId)
                    : db.ExerciseLibrary.Local.FirstOrDefault(x => x.OwnerId == ownerId && x.NormalizedName == normalizedName);
                libraryExercise ??= db.ExerciseLibrary.Local.FirstOrDefault(x => x.OwnerId == ownerId && x.NormalizedName == normalizedName);
                libraryExercise ??= await db.ExerciseLibrary.FirstOrDefaultAsync(x =>
                    x.OwnerId == ownerId && x.NormalizedName == normalizedName);
                if (libraryExercise is null)
                {
                    libraryExercise = new ExerciseDefinition
                    {
                        OwnerId = ownerId,
                        Name = optionName,
                        NormalizedName = normalizedName,
                        Kind = "strength"
                    };
                    db.ExerciseLibrary.Add(libraryExercise);
                }
                if (resolved.All(x => x.Id != libraryExercise.Id)) resolved.Add(libraryExercise);
            }
            if (resolved.Count == 0) continue;

            slot.Order = order;
            slot.Name = input.Name.Trim();
            slot.ExerciseDefinitionId = resolved[0].Id;
            slot.ExerciseDefinition = resolved[0];
            slot.Sets = input.Sets;
            slot.TargetReps = input.TargetReps;
            slot.Section = input.Section;
            slot.TargetTempo = string.IsNullOrWhiteSpace(input.TargetTempo) ? null : input.TargetTempo.Trim();
            slot.TargetHeartRateMin = input.TargetHeartRateMin;
            slot.TargetHeartRateMax = input.TargetHeartRateMax;
            slot.TargetResistanceLevel = input.TargetResistanceLevel;
            slot.TargetRpm = input.TargetRpm;
            slot.TargetDurationSeconds = input.TargetDurationSeconds;
            slot.GroupId = input.GroupId;
            var priorOptions = slot.Options.OrderBy(x => x.Order).ToList();
            var nextOptions = resolved.Skip(1).Select((definition, optionOrder) =>
            {
                var option = optionOrder < priorOptions.Count ? priorOptions[optionOrder] : new RoutineExerciseOption { Name = definition.Name };
                option.Order = optionOrder;
                option.ExerciseDefinitionId = definition.Id;
                option.ExerciseDefinition = definition;
                option.Name = definition.Name;
                return option;
            }).ToList();
            db.RoutineExerciseOptions.RemoveRange(priorOptions.Skip(nextOptions.Count));
            slot.Options = nextOptions;
            result.Add(slot);
        }
        return result;
    }

    private static async Task<bool> HasUnownedExerciseAsync(List<ExerciseInput> exercises, LiftDbContext db, string ownerId)
    {
        var ids = exercises.SelectMany(x => x.Options is { Count: > 0 }
                ? x.Options.Where(o => o.ExerciseId.HasValue).Select(o => o.ExerciseId!.Value)
                : x.ExerciseId.HasValue ? [x.ExerciseId.Value] : [])
            .Distinct().ToList();
        if (ids.Count == 0) return false;
        return await db.ExerciseLibrary.CountAsync(x => x.OwnerId == ownerId && ids.Contains(x.Id)) != ids.Count;
    }

    private static async Task<bool> HasInvalidSlotIdsAsync(List<ExerciseInput> exercises, Routine routine, LiftDbContext db)
    {
        var ids = exercises.Where(x => x.Id.HasValue).Select(x => x.Id!.Value).Distinct().ToList();
        if (ids.Count == 0) return false;
        var existingIds = routine.Exercises.Select(x => x.Id).ToHashSet();
        if (ids.Any(x => !existingIds.Contains(x))) return true;
        return await db.RoutineExercises.CountAsync(x => ids.Contains(x.Id) && x.RoutineId == routine.Id) != ids.Count;
    }

    private static string Normalize(string value) => value.Trim().ToUpperInvariant();

    private static IQueryable<WorkoutSet> WeightBasisSets(
        LiftDbContext db, string ownerId, Guid exerciseId, string basis) =>
        db.WorkoutSets.Where(set => set.WeightBasis == basis &&
            db.WorkoutExercises.Any(exercise => exercise.Id == set.ExerciseId &&
                exercise.ExerciseDefinitionId == exerciseId && exercise.Kind == "strength" &&
                db.WorkoutSessions.Any(session => session.Id == exercise.SessionId && session.OwnerId == ownerId)));

    private static async Task<List<WeightBasisSetSnapshot>> WeightBasisSnapshots(
        LiftDbContext db, string ownerId, Guid exerciseId, string basis) =>
        await (from set in db.WorkoutSets.AsNoTracking()
               join exercise in db.WorkoutExercises.AsNoTracking() on set.ExerciseId equals exercise.Id
               join session in db.WorkoutSessions.AsNoTracking() on exercise.SessionId equals session.Id
               where session.OwnerId == ownerId && exercise.ExerciseDefinitionId == exerciseId &&
                     exercise.Kind == "strength" && set.WeightBasis == basis && set.WeightKg.HasValue
               select new WeightBasisSetSnapshot(set.Id, set.WeightKg!.Value, session.Id))
            .ToListAsync();

    private static async Task<ExerciseWeightBasisPreview> BuildWeightBasisPreview(
        LiftDbContext db, ExerciseDefinition exercise, string ownerId)
    {
        var rows = await WeightBasisSnapshots(db, ownerId, exercise.Id, ExerciseWeightBasis.Total);
        return new ExerciseWeightBasisPreview(
            exercise.WeightBasisVersion,
            rows.Count,
            rows.Select(x => x.SessionId).Distinct().Count(),
            WeightBasisFingerprint(rows),
            exercise.OneRepMaxKg,
            exercise.OneRepMaxKg,
            exercise.OneRepMaxWeightBasis,
            rows.OrderBy(x => x.SetId).Take(3)
                .Select(x => new WeightBasisConversionExample(x.WeightKg, x.WeightKg / 2m)).ToList());
    }

    private static string WeightBasisFingerprint(IEnumerable<WeightBasisSetSnapshot> rows)
    {
        var canonical = string.Join('\n', rows.OrderBy(x => x.SetId)
            .Select(x => $"{x.SetId:N}:{x.WeightKg.ToString(CultureInfo.InvariantCulture)}"));
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(canonical)));
    }

    private static bool IsValidTempo(string? tempo)
    {
        if (string.IsNullOrWhiteSpace(tempo)) return true;
        var parts = tempo.Trim().Split('-');
        return parts.Length is 3 or 4 && parts.All(part => int.TryParse(part, out var seconds) && seconds is >= 0 and <= 99);
    }

    private static Dictionary<string, string[]> ValidateCardioTargets(RoutineInput input)
    {
        foreach (var slot in input.Exercises ?? [])
        {
            if (slot is null) continue;
            var hasMin = slot.TargetHeartRateMin.HasValue;
            var hasMax = slot.TargetHeartRateMax.HasValue;
            if (hasMin != hasMax || hasMin && (slot.TargetHeartRateMin is < 30 or > 240 || slot.TargetHeartRateMax is < 30 or > 240 || slot.TargetHeartRateMin > slot.TargetHeartRateMax))
                return new Dictionary<string, string[]> { ["exercises"] = ["Target heart-rate minimum and maximum must form a range from 30 to 240 bpm."] };
            if (slot.TargetResistanceLevel is < 0 or > 9999.99m)
                return new Dictionary<string, string[]> { ["exercises"] = ["Target resistance must be between 0 and 9,999.99."] };
            if (slot.TargetRpm is < 1 or > 300)
                return new Dictionary<string, string[]> { ["exercises"] = ["Target RPM must be between 1 and 300."] };
            if (slot.TargetDurationSeconds is < 1 or > 14400)
                return new Dictionary<string, string[]> { ["exercises"] = ["Target duration must be between 1 second and 4 hours."] };
        }
        return [];
    }

    private static Dictionary<string, string[]> ValidateRoutineGroups(RoutineInput input)
    {
        if (input.Exercises is null) return [];
        var groups = input.Exercises.Where(x => x?.GroupId is not null).GroupBy(x => x!.GroupId!.Value);
        if (groups.Any(group => group.Count() is < 2 or > 8))
            return new Dictionary<string, string[]> { ["exercises"] = ["Each superset, tri-set or giant set must group 2 to 8 exercise slots."] };
        return [];
    }

    private static Dictionary<string, string[]> Validate(RoutineInput input)
    {
        var errors = new Dictionary<string, string[]>();
        if (string.IsNullOrWhiteSpace(input.Name) || input.Name.Trim().Length > 100)
            errors["name"] = ["Name must be 1 to 100 characters."];
        if (input.Exercises is null || input.Exercises.Count is < 1 or > 20)
            errors["exercises"] = ["Add 1 to 20 exercises."];
        else if (input.Exercises.Any(x => x is null || string.IsNullOrWhiteSpace(x.Name) ||
                     x.Name.Trim().Length > 100 || x.Sets is < 1 or > 10 || x.TargetReps is < 1 or > 100 ||
                     x.Section is not ("work" or "warmup" or "cooldown") || !IsValidTempo(x.TargetTempo)))
            errors["exercises"] = ["Each exercise needs a name, 1–10 sets and a target of 1–100 reps."];
        return errors;
    }

    private static Dictionary<string, string[]> ValidateExerciseOptions(RoutineInput input)
    {
        var errors = new Dictionary<string, string[]>();
        if (input.Exercises is null) return errors;
        foreach (var slot in input.Exercises)
        {
            if (slot is null) continue;
            var options = slot.Options is { Count: > 0 }
                ? slot.Options
                : [new ExerciseOptionInput(slot.Name, slot.ExerciseId)];
            if (options.Count is < 1 or > 8 || options.Any(x => x is null || string.IsNullOrWhiteSpace(x.Name) || x.Name.Trim().Length > 100))
            {
                errors["exercises"] = ["Each slot needs 1 to 8 named exercise options."];
                return errors;
            }
            var optionNames = options.Select(x => Normalize(x.Name));
            var optionIds = options.Where(x => x.ExerciseId.HasValue).Select(x => x.ExerciseId!.Value).ToList();
            if (optionNames.Distinct(StringComparer.Ordinal).Count() != optionNames.Count() || optionIds.Distinct().Count() != optionIds.Count)
            {
                errors["exercises"] = ["An exercise option cannot appear more than once in a slot."];
                return errors;
            }
        }
        var slotIds = input.Exercises.Where(x => x.Id.HasValue).Select(x => x.Id!.Value).ToList();
        if (slotIds.Distinct().Count() != slotIds.Count)
            errors["exercises"] = ["An exercise slot cannot appear more than once in a routine."];
        return errors;
    }

    private static Dictionary<string, string[]> Validate(ExerciseLibraryInput input)
    {
        var errors = new Dictionary<string, string[]>();
        if (string.IsNullOrWhiteSpace(input.Name) || input.Name.Trim().Length > 100)
            errors["name"] = ["Name must be 1 to 100 characters."];
        if (input.Kind is not ("strength" or "bodyweight" or "cardio"))
            errors["kind"] = ["Choose strength, bodyweight, or cardio."];
        var weightBasis = input.WeightBasis ?? ExerciseWeightBasis.Total;
        var oneRepMaxBasis = input.OneRepMaxWeightBasis ?? weightBasis;
        if (!ExerciseWeightBasis.IsValid(weightBasis))
            errors["weightBasis"] = ["Choose total, per-side, or added-plates load basis."];
        else if (!ExerciseWeightBasis.IsApplicableTo(input.Kind, weightBasis))
            errors["weightBasis"] = ["Weight basis applies to loaded strength exercises only."];
        if (!ExerciseWeightBasis.IsValid(oneRepMaxBasis))
            errors["oneRepMaxWeightBasis"] = ["Choose a valid basis for the entered 1RM."];
        else if (!ExerciseWeightBasis.IsApplicableTo(input.Kind, oneRepMaxBasis))
            errors["oneRepMaxWeightBasis"] = ["A per-side or added-plates 1RM basis applies to loaded strength exercises only."];
        if (input.OneRepMaxKg is < 1 or > 9999.99m)
            errors["oneRepMaxKg"] = ["Entered 1RM must be between 1 and 9,999.99 kg."];
        if (input.Kind == "cardio" && input.OneRepMaxKg.HasValue)
            errors["oneRepMaxKg"] = ["A 1RM applies to strength or bodyweight movements, not cardio."];
        return errors;
    }

    private static Dictionary<string, string[]> Validate(BodyweightInput input)
    {
        var errors = new Dictionary<string, string[]>();
        if (input.WeightKg is < 1 or > 500)
            errors["weightKg"] = ["Bodyweight must be between 1 and 500 kg."];
        return errors;
    }

    private static Dictionary<string, string[]> Validate(SetInput input)
    {
        var errors = new Dictionary<string, string[]>();
        if (input.WeightKg is < 0 or > 9999.99m)
            errors["weightKg"] = ["Weight must be between 0 and 9,999.99 kg."];
        if (input.Reps is < 0 or > 1000)
            errors["reps"] = ["Reps must be between 0 and 1,000."];
        if (!IsValidTempo(input.ActualTempo))
            errors["actualTempo"] = ["Tempo should use three or four non-negative counts, such as 3-1-1."];
        if (input.DurationSeconds is < 0 or > 14400)
            errors["durationSeconds"] = ["Duration must be between 0 seconds and 4 hours."];
        if (input.HeartRateBpm is < 30 or > 240)
            errors["heartRateBpm"] = ["Heart rate must be between 30 and 240 bpm."];
        if (input.ResistanceLevel is < 0 or > 9999.99m)
            errors["resistanceLevel"] = ["Resistance must be between 0 and 9,999.99."];
        if (input.Rpm is < 0 or > 300)
            errors["rpm"] = ["RPM must be between 0 and 300."];
        if (input.Rpe is < 1 or > 10 || input.Rpe.HasValue && input.Rpe.Value * 2 % 1 != 0)
            errors["rpe"] = ["RPE must use half-point steps from 1 to 10."];
        if (input.Rir is < 0 or > 10 || input.Rir.HasValue && input.Rir.Value * 2 % 1 != 0)
            errors["rir"] = ["RIR must use half-point steps from 0 to 10."];
        if (input.Rpe.HasValue && input.Rir.HasValue && input.Rpe.Value + input.Rir.Value != 10)
            errors["effort"] = ["RPE and RIR must add up to 10 when both are entered."];
        return errors;
    }

    private static Dictionary<string, string[]> Validate(RatingInput input)
    {
        var errors = new Dictionary<string, string[]>();
        if (input.Rating is < 1 or > 5)
            errors["rating"] = ["Session rating must be between 1 and 5, or omitted."];
        if (input.Note is null || input.Note.Length > 500)
            errors["note"] = ["Rating notes must be 500 characters or fewer."];
        return errors;
    }

    private static readonly decimal[] RpeChartAtTen = [100m, 95.5m, 92.2m, 89.2m, 86.3m, 83.7m, 81.1m, 78.6m, 76.2m, 73.9m, 71.7m, 69.5m];

    private static decimal? EffectiveLoad(string kind, WorkoutSet set) => ExerciseWeightBasis.EffectiveLoad(kind, set);

    private static decimal? ChartPercentage(int? reps, decimal? rpe, decimal? rir)
    {
        if (reps is null or < 1 or > 12) return null;
        var effort = rpe ?? (rir.HasValue ? 10m - rir.Value : null);
        if (effort is null or < 6 or > 10) return null;
        var effectiveReps = reps.Value + (10m - effort.Value);
        if (effectiveReps is < 1 or > 12) return null;
        var lowerRep = (int)Math.Floor(effectiveReps);
        var lowerPercent = RpeChartAtTen[lowerRep - 1];
        if (effectiveReps == lowerRep || lowerRep == 12) return lowerPercent;
        var upperPercent = RpeChartAtTen[lowerRep];
        return lowerPercent + (upperPercent - lowerPercent) * (effectiveReps - lowerRep);
    }

    private static decimal? EstimateOneRepMax(string kind, WorkoutSet set)
    {
        var load = EffectiveLoad(kind, set);
        var percent = ChartPercentage(set.Reps, set.Rpe, set.Rir);
        return load.HasValue && percent.HasValue
            ? Math.Round(load.Value * 100m / percent.Value, 1)
            : null;
    }

    private static decimal? PercentageOfOneRepMax(string kind, decimal? enteredMax, WorkoutSet set)
    {
        var load = EffectiveLoad(kind, set);
        if (load.HasValue && enteredMax is > 0)
            return Math.Round(load.Value / enteredMax.Value * 100m, 1);
        var estimate = EstimateOneRepMax(kind, set);
        return estimate.HasValue ? ChartPercentage(set.Reps, set.Rpe, set.Rir) : null;
    }

    private static object SessionMetrics(WorkoutSession session)
    {
        var completed = session.Exercises
            .Where(exercise => exercise.Kind != "cardio")
            .SelectMany(exercise => exercise.Sets.Where(set => set.Completed)
                .Select(set => set.Reps))
            .ToList();
        var totalReps = completed.Sum(reps => reps ?? 0);
        var (tonnageKg, tonnageComplete) = SessionTonnage(session);
        return new { totalReps, tonnageKg, tonnageComplete };
    }

    private static (decimal? TonnageKg, bool Complete) SessionTonnage(WorkoutSession session)
    {
        var completed = session.Exercises
            .Where(exercise => exercise.Kind != "cardio")
            .SelectMany(exercise => exercise.Sets.Where(set => set.Completed).Select(set => new { exercise.Kind, Set = set }))
            .ToList();
        if (completed.Count == 0) return (null, false);
        if (completed.Any(set => !ExerciseWeightBasis.HasComparableFullLoad(set.Kind, set.Set)))
            return (null, false);
        var tonnageKg = 0m;
        var tonnageComplete = true;
        foreach (var set in completed)
        {
            var load = ExerciseWeightBasis.TonnageLoad(set.Kind, set.Set);
            if (!load.HasValue)
            {
                tonnageComplete = false;
                continue;
            }
            tonnageKg += load.Value * (set.Set.Reps ?? 0);
        }
        return (tonnageKg, tonnageComplete);
    }

    private static object ToResponse(Routine routine) => new
    {
        routine.Id,
        routine.Name,
        routine.CreatedAt,
        exercises = routine.Exercises.OrderBy(x => x.Order).Select(x => new
        {
            x.Id, x.Name, exerciseId = x.ExerciseDefinitionId, x.GroupId,
            groupType = GroupType(x.GroupId, routine.Exercises.Count(member => member.GroupId == x.GroupId)), x.Sets, x.TargetReps,
            section = x.Section,
            targetTempo = x.TargetTempo,
            x.TargetHeartRateMin, x.TargetHeartRateMax, targetResistanceLevel = x.TargetResistanceLevel,
            targetRpm = x.TargetRpm, x.TargetDurationSeconds,
            options = new[]
            {
                new
                {
                    exerciseId = x.ExerciseDefinitionId,
                    name = x.ExerciseDefinition?.Name ?? x.Name,
                    kind = x.ExerciseDefinition?.Kind ?? "strength",
                    weightBasis = x.ExerciseDefinition?.WeightBasis ?? ExerciseWeightBasis.Total
                }
            }.Concat(x.Options.OrderBy(o => o.Order).Select(o => new
            {
                exerciseId = o.ExerciseDefinitionId,
                name = o.ExerciseDefinition?.Name ?? o.Name,
                kind = o.ExerciseDefinition?.Kind ?? "strength",
                weightBasis = o.ExerciseDefinition?.WeightBasis ?? ExerciseWeightBasis.Total
            }))
        })
    };

    private static object ToResponse(WorkoutSession session) => new
    {
        session.Id,
        session.RoutineId,
        session.TrainingBlockSessionId,
        session.Name,
        session.StartedAt,
        session.CompletedAt,
        workoutDate = session.WorkoutDay?.ToString("yyyy-MM-dd"),
        session.Notes,
        session.Rating,
        session.RatingNote,
        session.ExcludedFromStats,
        durationSeconds = (long)Math.Max(0, ((session.CompletedAt ?? DateTime.UtcNow) - session.StartedAt).TotalSeconds),
        metrics = SessionMetrics(session),
        exercises = session.Exercises.OrderBy(x => x.Order).Select(x => new
        {
            x.Id, x.Name, slotName = x.SlotName ?? x.Name, exerciseId = x.ExerciseDefinitionId,
            x.Order, routineSlotId = x.RoutineSlotId, x.GroupId, skipped = x.Skipped,
            groupType = GroupType(x.GroupId, session.Exercises.Count(member => member.GroupId == x.GroupId)),
            kind = x.Kind,
            weightBasis = x.ExerciseDefinition?.WeightBasis ?? ExerciseWeightBasis.Total,
            oneRepMaxKg = x.OneRepMaxKg,
            oneRepMaxWeightBasis = x.OneRepMaxWeightBasis,
            section = x.Section, targetTempo = x.TargetTempo,
            x.TargetHeartRateMin, x.TargetHeartRateMax, targetResistanceLevel = x.TargetResistanceLevel, targetRpm = x.TargetRpm,
            options = x.Options.OrderBy(o => o.Order).Select(o => new
            {
                o.Id, exerciseId = o.ExerciseDefinitionId, o.Name, o.Kind,
                weightBasis = o.ExerciseDefinition?.WeightBasis ?? ExerciseWeightBasis.Total,
                oneRepMaxKg = o.OneRepMaxKg, oneRepMaxWeightBasis = o.OneRepMaxWeightBasis
            }),
            sets = x.Sets.OrderBy(s => s.Order).Select(s => new
            {
                s.Id, s.Order, s.TargetReps, targetDurationSeconds = s.TargetDurationSeconds, s.DurationSeconds, s.HeartRateBpm,
                resistanceLevel = s.ResistanceLevel, s.Rpm,
                s.WeightKg, weightBasis = s.WeightBasis, s.BodyMassKg, s.Reps, s.Rpe, s.Rir, actualTempo = s.ActualTempo,
                estimatedOneRmKg = EstimateOneRepMax(x.Kind, s),
                percentageOfOneRm = x.OneRepMaxKg.HasValue && x.OneRepMaxWeightBasis != s.WeightBasis
                    ? null
                    : PercentageOfOneRepMax(x.Kind, x.OneRepMaxKg, s),
                s.Completed
            })
        })
    };

    private static object ToResponse(ExerciseDefinition exercise) => new
    {
        exercise.Id,
        exercise.Name,
        exercise.Kind,
        weightBasis = exercise.WeightBasis,
        oneRepMaxKg = exercise.OneRepMaxKg,
        oneRepMaxWeightBasis = exercise.OneRepMaxWeightBasis,
        weightBasisVersion = exercise.WeightBasisVersion,
        exercise.CreatedAt
    };

    private static object ToResponse(BodyweightEntry entry) => new
    {
        entry.Id,
        entry.WeightKg,
        entry.MeasuredOn,
        entry.CreatedAt
    };

    private static string? GroupType(Guid? groupId, int count) => groupId is null ? null : count switch
    {
        2 => "superset",
        3 => "tri-set",
        > 3 => "giant set",
        _ => "group"
    };
}

public sealed record ExerciseInput(string Name, int Sets, int TargetReps, Guid? ExerciseId = null, Guid? Id = null, List<ExerciseOptionInput>? Options = null, string Section = "work", string? TargetTempo = null, int? TargetHeartRateMin = null, int? TargetHeartRateMax = null, decimal? TargetResistanceLevel = null, decimal? TargetRpm = null, int? TargetDurationSeconds = null, Guid? GroupId = null);
public sealed record ExerciseOptionInput(string Name, Guid? ExerciseId = null);
public sealed record ExerciseLibraryInput(
    string Name,
    string Kind,
    decimal? OneRepMaxKg = null,
    string? WeightBasis = null,
    string? OneRepMaxWeightBasis = null,
    WeightBasisConversionConfirmation? BasisConversion = null);
public sealed record ExerciseWeightBasisPreviewInput(string TargetWeightBasis);
public sealed record WeightBasisConversionConfirmation(int ExpectedWeightBasisVersion, int ExpectedSetCount, string ExpectedFingerprint);
public sealed record WeightBasisConversionExample(decimal BeforeKg, decimal AfterKg);
public sealed record ExerciseWeightBasisPreview(
    int WeightBasisVersion,
    int AffectedSetCount,
    int AffectedWorkoutCount,
    string Fingerprint,
    decimal? OneRepMaxBeforeKg,
    decimal? OneRepMaxAfterKg,
    string OneRepMaxWeightBasis,
    IReadOnlyList<WeightBasisConversionExample> Examples);
public sealed record WeightBasisSetSnapshot(Guid SetId, decimal WeightKg, Guid SessionId);
public sealed record BodyweightInput(decimal WeightKg, DateOnly MeasuredOn);
public sealed record RoutineInput(string Name, List<ExerciseInput> Exercises);
public sealed record StartSessionInput(Guid? RoutineId, Guid? BlockSessionId = null);
public sealed record MovementInput(Guid? SlotId, Guid? ExerciseId, int Sets = 1, bool ConfirmCorrection = false, bool Skip = true);
public sealed record ExerciseChoiceInput(Guid ExerciseId, bool ClearLoggedSets = false);
public sealed record SetInput(decimal? WeightKg, int? Reps, bool Completed, decimal? Rpe = null, decimal? Rir = null, string? ActualTempo = null, int? DurationSeconds = null, int? HeartRateBpm = null, decimal? ResistanceLevel = null, decimal? Rpm = null);
public sealed record NotesInput(string Notes);
public sealed record RatingInput(int? Rating, string Note = "");
public sealed record WorkoutLoggingSettingsInput(bool ShowRpe, bool ShowRir);

public sealed record HistoryInput(string Name, string Notes, int? Rating, string Note, bool ExcludedFromStats, DateOnly? WorkoutDate = null);
