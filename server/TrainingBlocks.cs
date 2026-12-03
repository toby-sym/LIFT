namespace Lift.Api;

public sealed record TrainingBlockScheduleInput(Guid RoutineId, int DayOffset);

public sealed record CreateTrainingBlockInput(
    string Name,
    int Weeks,
    DateOnly StartDate,
    IReadOnlyList<TrainingBlockScheduleInput> WeeklySchedule);

public sealed record RescheduleTrainingBlockSessionInput(
    DateOnly NewDate,
    bool ConfirmChanges = false,
    int? ExpectedScheduleVersion = null);

public sealed record TrainingBlockSessionDto(
    Guid Id,
    Guid? RoutineId,
    string RoutineName,
    int WeekNumber,
    int ProgramOrder,
    DateOnly PlannedDate,
    DateOnly ScheduledDate,
    Guid? WorkoutSessionId,
    bool Completed,
    bool InProgress,
    bool IsNext,
    bool CanStart);

public sealed record TrainingBlockDto(
    Guid Id,
    string Name,
    int Weeks,
    DateOnly StartDate,
    DateOnly EndDate,
    int ScheduleVersion,
    int CompletedSessions,
    int TotalSessions,
    Guid? NextSessionId,
    IReadOnlyList<TrainingBlockSessionDto> Sessions);

public sealed record TrainingBlockRescheduleChange(
    Guid SessionId,
    string RoutineName,
    DateOnly FromDate,
    DateOnly ToDate,
    bool IsRequestedSession);

public sealed record TrainingBlockRescheduleResponse(
    TrainingBlockDto Block,
    bool Applied,
    bool ConfirmationRequired,
    string? Message,
    IReadOnlyList<TrainingBlockRescheduleChange> Changes);

public sealed record TrainingBlockSchedulePlan(
    IReadOnlyList<TrainingBlockRescheduleChange> Changes,
    string? Error);

public static class TrainingBlockScheduling
{
    public static TrainingBlockDto ToResponse(TrainingBlock block)
    {
        var ordered = block.Sessions.OrderBy(x => x.ProgramOrder).ToList();
        var next = ordered.FirstOrDefault(x => x.WorkoutSession?.CompletedAt is null);
        var sessions = ordered.Select(session =>
        {
            var completed = session.WorkoutSession?.CompletedAt is not null;
            var inProgress = session.WorkoutSession is not null && !completed;
            var isNext = session.Id == next?.Id;
            return new TrainingBlockSessionDto(
                session.Id,
                session.RoutineId,
                session.RoutineName,
                session.WeekNumber,
                session.ProgramOrder,
                session.PlannedDate,
                session.ScheduledDate,
                session.WorkoutSession?.Id,
                completed,
                inProgress,
                isNext,
                isNext && !inProgress && session.RoutineId.HasValue);
        }).ToList();
        var endDate = block.StartDate.AddDays(block.Weeks * 7 - 1);
        return new TrainingBlockDto(
            block.Id,
            block.Name,
            block.Weeks,
            block.StartDate,
            endDate,
            block.ScheduleVersion,
            sessions.Count(x => x.Completed),
            sessions.Count,
            next?.Id,
            sessions);
    }

    public static List<TrainingBlockSession> CreateSessions(
        TrainingBlock block,
        IReadOnlyList<TrainingBlockScheduleInput> weeklySchedule,
        IReadOnlyDictionary<Guid, Routine> routines)
    {
        var schedule = weeklySchedule.OrderBy(x => x.DayOffset).ToList();
        var sessions = new List<TrainingBlockSession>(block.Weeks * schedule.Count);
        var programOrder = 0;
        for (var week = 0; week < block.Weeks; week++)
        {
            foreach (var item in schedule)
            {
                var routine = routines[item.RoutineId];
                var date = block.StartDate.AddDays(week * 7 + item.DayOffset);
                sessions.Add(new TrainingBlockSession
                {
                    TrainingBlockId = block.Id,
                    OwnerId = block.OwnerId,
                    RoutineId = routine.Id,
                    RoutineName = routine.Name,
                    WeekNumber = week + 1,
                    DayOffset = item.DayOffset,
                    ProgramOrder = programOrder++,
                    PlannedDate = date,
                    ScheduledDate = date
                });
            }
        }
        return sessions;
    }

    public static TrainingBlockSchedulePlan PlanReschedule(
        TrainingBlock block,
        TrainingBlockSession requested,
        DateOnly newDate,
        IReadOnlySet<DateOnly>? occupiedDates = null)
    {
        if (requested.WorkoutSession is not null)
            return new([], "A session with a linked workout cannot be moved. Finish or discard its workout first.");
        if (newDate == requested.ScheduledDate)
            return new([], null);
        if (occupiedDates?.Contains(newDate) == true)
            return new([], "Another pending training block session is already scheduled for that date. Choose a different date.");

        var ordered = block.Sessions.OrderBy(x => x.ProgramOrder).ToList();
        var requestedIndex = ordered.FindIndex(x => x.Id == requested.Id);
        if (requestedIndex < 0) return new([], "That session is not part of this training block.");
        var previous = ordered.Take(requestedIndex).LastOrDefault();
        if (previous is not null && newDate <= previous.ScheduledDate)
            return new([], $"Choose a date after {previous.ScheduledDate:MMM d} to keep the block in order.");

        var changes = new List<TrainingBlockRescheduleChange>
        {
            new(requested.Id, requested.RoutineName, requested.ScheduledDate, newDate, true)
        };
        var lastDate = newDate;
        foreach (var later in ordered.Skip(requestedIndex + 1))
        {
            if (later.ScheduledDate > lastDate)
            {
                lastDate = later.ScheduledDate;
                continue;
            }
            if (later.WorkoutSession is not null)
            {
                var state = later.WorkoutSession.CompletedAt.HasValue ? "completed" : "in progress";
                return new([], $"This move would shift {later.RoutineName}, which is already {state}. Choose a later date.");
            }
            var shiftedDate = lastDate;
            do
            {
                if (shiftedDate == DateOnly.MaxValue)
                    return new([], "There is no later calendar date available for the next pending session.");
                shiftedDate = shiftedDate.AddDays(1);
            } while (occupiedDates?.Contains(shiftedDate) == true);
            changes.Add(new TrainingBlockRescheduleChange(later.Id, later.RoutineName,
                later.ScheduledDate, shiftedDate, false));
            lastDate = shiftedDate;
        }
        return new(changes, null);
    }
}
