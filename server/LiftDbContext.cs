using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace Lift.Api;

public sealed class LiftDbContext(DbContextOptions<LiftDbContext> options) : IdentityDbContext<IdentityUser>(options)
{
    public DbSet<ExerciseDefinition> ExerciseLibrary => Set<ExerciseDefinition>();
    public DbSet<BodyweightEntry> BodyweightEntries => Set<BodyweightEntry>();
    public DbSet<Routine> Routines => Set<Routine>();
    public DbSet<RoutineExercise> RoutineExercises => Set<RoutineExercise>();
    public DbSet<RoutineExerciseOption> RoutineExerciseOptions => Set<RoutineExerciseOption>();
    public DbSet<WorkoutSession> WorkoutSessions => Set<WorkoutSession>();
    public DbSet<WorkoutExercise> WorkoutExercises => Set<WorkoutExercise>();
    public DbSet<WorkoutExerciseOption> WorkoutExerciseOptions => Set<WorkoutExerciseOption>();
    public DbSet<WorkoutSet> WorkoutSets => Set<WorkoutSet>();
    public DbSet<WorkoutLoggingPreference> WorkoutLoggingPreferences => Set<WorkoutLoggingPreference>();
    public DbSet<ReviewConversation> ReviewConversations => Set<ReviewConversation>();
    public DbSet<ReviewChatMessage> ReviewChatMessages => Set<ReviewChatMessage>();
    public DbSet<ReviewAiUsageBucket> ReviewAiUsageBuckets => Set<ReviewAiUsageBucket>();
    public DbSet<TrainingBlock> TrainingBlocks => Set<TrainingBlock>();
    public DbSet<TrainingBlockSession> TrainingBlockSessions => Set<TrainingBlockSession>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<ExerciseDefinition>(entity =>
        {
            entity.HasIndex(x => new { x.OwnerId, x.NormalizedName }).IsUnique();
            entity.Property(x => x.Name).HasMaxLength(100);
            entity.Property(x => x.NormalizedName).HasMaxLength(100);
            entity.Property(x => x.Kind).HasMaxLength(20);
            entity.Property(x => x.WeightBasis).HasMaxLength(20).IsRequired().HasDefaultValue(ExerciseWeightBasis.Total);
            entity.Property(x => x.OneRepMaxWeightBasis).HasMaxLength(20).IsRequired().HasDefaultValue(ExerciseWeightBasis.Total);
            entity.Property(x => x.WeightBasisVersion).IsConcurrencyToken().HasDefaultValue(1);
            entity.Property(x => x.OneRepMaxKg).HasPrecision(8, 3);
            entity.HasOne<IdentityUser>().WithMany().HasForeignKey(x => x.OwnerId).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<BodyweightEntry>(entity =>
        {
            entity.HasIndex(x => new { x.OwnerId, x.MeasuredOn });
            entity.Property(x => x.WeightKg).HasPrecision(7, 2);
            entity.HasOne<IdentityUser>().WithMany().HasForeignKey(x => x.OwnerId).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<Routine>(entity =>
        {
            entity.HasIndex(x => new { x.OwnerId, x.CreatedAt });
            entity.Property(x => x.Name).HasMaxLength(100);
            entity.HasOne<IdentityUser>().WithMany().HasForeignKey(x => x.OwnerId).OnDelete(DeleteBehavior.Cascade);
            entity.HasMany(x => x.Exercises).WithOne().HasForeignKey(x => x.RoutineId).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<RoutineExercise>(entity =>
        {
            entity.Property(x => x.Name).HasMaxLength(100);
            entity.Property(x => x.Section).HasMaxLength(20);
            entity.Property(x => x.TargetTempo).HasMaxLength(20);
            entity.Property(x => x.TargetResistanceLevel).HasPrecision(7, 2);
            entity.Property(x => x.TargetRpm).HasPrecision(7, 2);
            entity.HasIndex(x => new { x.RoutineId, x.Order });
            entity.HasOne(x => x.ExerciseDefinition).WithMany().HasForeignKey(x => x.ExerciseDefinitionId).OnDelete(DeleteBehavior.SetNull);
            entity.HasMany(x => x.Options).WithOne().HasForeignKey(x => x.RoutineExerciseId).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<RoutineExerciseOption>(entity =>
        {
            entity.Property(x => x.Name).HasMaxLength(100);
            entity.HasIndex(x => new { x.RoutineExerciseId, x.Order }).IsUnique();
            entity.HasOne(x => x.ExerciseDefinition).WithMany().HasForeignKey(x => x.ExerciseDefinitionId).OnDelete(DeleteBehavior.SetNull);
        });
        modelBuilder.Entity<WorkoutSession>(entity =>
        {
            entity.HasIndex(x => new { x.OwnerId, x.StartedAt });
            entity.Property(x => x.Name).HasMaxLength(100);
            entity.Property(x => x.Notes).HasMaxLength(2000);
            entity.Property(x => x.RatingNote).HasMaxLength(500);
            entity.HasOne<IdentityUser>().WithMany().HasForeignKey(x => x.OwnerId).OnDelete(DeleteBehavior.Cascade);
            entity.HasMany(x => x.Exercises).WithOne().HasForeignKey(x => x.SessionId).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<WorkoutExercise>(entity =>
        {
            entity.Property(x => x.Name).HasMaxLength(100);
            entity.Property(x => x.SlotName).HasMaxLength(100);
            entity.Property(x => x.Kind).HasMaxLength(20);
            entity.Property(x => x.Section).HasMaxLength(20);
            entity.Property(x => x.TargetTempo).HasMaxLength(20);
            entity.Property(x => x.OneRepMaxKg).HasPrecision(8, 3);
            entity.Property(x => x.OneRepMaxWeightBasis).HasMaxLength(20).IsRequired().HasDefaultValue(ExerciseWeightBasis.Total);
            entity.Property(x => x.TargetResistanceLevel).HasPrecision(7, 2);
            entity.Property(x => x.TargetRpm).HasPrecision(7, 2);
            entity.HasIndex(x => new { x.SessionId, x.Order });
            entity.HasOne<RoutineExercise>().WithMany().HasForeignKey(x => x.RoutineSlotId).OnDelete(DeleteBehavior.SetNull);
            entity.HasOne(x => x.ExerciseDefinition).WithMany().HasForeignKey(x => x.ExerciseDefinitionId).OnDelete(DeleteBehavior.SetNull);
            entity.HasMany(x => x.Options).WithOne().HasForeignKey(x => x.WorkoutExerciseId).OnDelete(DeleteBehavior.Cascade);
            entity.HasMany(x => x.Sets).WithOne().HasForeignKey(x => x.ExerciseId).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<WorkoutExerciseOption>(entity =>
        {
            entity.Property(x => x.Name).HasMaxLength(100);
            entity.Property(x => x.Kind).HasMaxLength(20);
            entity.Property(x => x.OneRepMaxKg).HasPrecision(8, 3);
            entity.Property(x => x.OneRepMaxWeightBasis).HasMaxLength(20).IsRequired().HasDefaultValue(ExerciseWeightBasis.Total);
            entity.HasIndex(x => new { x.WorkoutExerciseId, x.Order }).IsUnique();
            entity.HasOne(x => x.ExerciseDefinition).WithMany().HasForeignKey(x => x.ExerciseDefinitionId).OnDelete(DeleteBehavior.SetNull);
        });
        modelBuilder.Entity<WorkoutSet>(entity =>
        {
            entity.Property(x => x.WeightKg).HasPrecision(8, 3);
            entity.Property(x => x.WeightBasis).HasMaxLength(20).IsRequired().HasDefaultValue(ExerciseWeightBasis.Total);
            entity.Property(x => x.BodyMassKg).HasPrecision(7, 2);
            entity.Property(x => x.Rpe).HasPrecision(3, 1);
            entity.Property(x => x.Rir).HasPrecision(3, 1);
            entity.Property(x => x.ActualTempo).HasMaxLength(20);
            entity.Property(x => x.ResistanceLevel).HasPrecision(7, 2);
            entity.Property(x => x.Rpm).HasPrecision(7, 2);
            entity.HasIndex(x => new { x.ExerciseId, x.Order });
        });
        modelBuilder.Entity<WorkoutLoggingPreference>(entity =>
        {
            entity.HasKey(x => x.OwnerId);
            entity.HasOne<IdentityUser>().WithMany().HasForeignKey(x => x.OwnerId).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<ReviewConversation>(entity =>
        {
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Title).HasMaxLength(120).IsRequired();
            entity.Property(x => x.TimeZoneId).HasMaxLength(100).IsRequired();
            entity.Property(x => x.ContextSummaryJson).HasMaxLength(2000).IsRequired();
            entity.HasOne<IdentityUser>().WithMany().HasForeignKey(x => x.OwnerId).OnDelete(DeleteBehavior.Cascade);
            entity.HasMany(x => x.Messages).WithOne().HasForeignKey(x => x.ConversationId).OnDelete(DeleteBehavior.Cascade);
            entity.HasIndex(x => new { x.OwnerId, x.UpdatedAt });
        });
        modelBuilder.Entity<ReviewChatMessage>(entity =>
        {
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Role).HasMaxLength(16).IsRequired();
            entity.Property(x => x.Content).HasMaxLength(2000).IsRequired();
            entity.Property(x => x.EvidenceJson).HasMaxLength(4000).IsRequired();
            entity.HasIndex(x => new { x.ConversationId, x.Sequence }).IsUnique();
        });
        modelBuilder.Entity<ReviewAiUsageBucket>(entity =>
        {
            entity.HasKey(x => new { x.BucketKey, x.UtcDate });
            entity.Property(x => x.BucketKey).HasMaxLength(160).IsRequired();
        });
        modelBuilder.Entity<TrainingBlock>(entity =>
        {
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Name).HasMaxLength(100).IsRequired();
            entity.Property(x => x.ScheduleVersion).IsConcurrencyToken();
            entity.HasIndex(x => new { x.OwnerId, x.CreatedAt });
            entity.HasOne<IdentityUser>().WithMany().HasForeignKey(x => x.OwnerId).OnDelete(DeleteBehavior.Cascade);
            entity.HasMany(x => x.Sessions).WithOne(x => x.Block).HasForeignKey(x => x.TrainingBlockId).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<TrainingBlockSession>(entity =>
        {
            entity.HasKey(x => x.Id);
            entity.Property(x => x.RoutineName).HasMaxLength(100).IsRequired();
            entity.HasOne<IdentityUser>().WithMany().HasForeignKey(x => x.OwnerId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(x => x.Routine).WithMany().HasForeignKey(x => x.RoutineId).OnDelete(DeleteBehavior.SetNull);
            entity.HasOne(x => x.Block).WithMany(x => x.Sessions).HasForeignKey(x => x.TrainingBlockId).OnDelete(DeleteBehavior.Cascade);
            entity.HasIndex(x => new { x.TrainingBlockId, x.ProgramOrder }).IsUnique();
            entity.HasIndex(x => new { x.TrainingBlockId, x.ScheduledDate });
        });
        modelBuilder.Entity<WorkoutSession>(entity =>
        {
            entity.HasOne(x => x.TrainingBlockSession).WithOne(x => x.WorkoutSession)
                .HasForeignKey<WorkoutSession>(x => x.TrainingBlockSessionId).OnDelete(DeleteBehavior.SetNull);
            entity.HasIndex(x => x.TrainingBlockSessionId).IsUnique();
        });
    }
}

public sealed class ExerciseDefinition
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string OwnerId { get; set; }
    public required string Name { get; set; }
    public required string NormalizedName { get; set; }
    public string Kind { get; set; } = "strength";
    public string WeightBasis { get; set; } = ExerciseWeightBasis.Total;
    public string OneRepMaxWeightBasis { get; set; } = ExerciseWeightBasis.Total;
    public int WeightBasisVersion { get; set; } = 1;
    public decimal? OneRepMaxKg { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public sealed class BodyweightEntry
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string OwnerId { get; set; }
    public decimal WeightKg { get; set; }
    public DateOnly MeasuredOn { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public sealed class Routine
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string OwnerId { get; set; }
    public required string Name { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public List<RoutineExercise> Exercises { get; set; } = [];
}

public sealed class RoutineExercise
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid RoutineId { get; set; }
    public Guid? ExerciseDefinitionId { get; set; }
    public Guid? GroupId { get; set; }
    public int Order { get; set; }
    public required string Name { get; set; }
    public int Sets { get; set; }
    public int TargetReps { get; set; }
    public string Section { get; set; } = "work";
    public string? TargetTempo { get; set; }
    public int? TargetHeartRateMin { get; set; }
    public int? TargetHeartRateMax { get; set; }
    public decimal? TargetResistanceLevel { get; set; }
    public decimal? TargetRpm { get; set; }
    public int? TargetDurationSeconds { get; set; }
    public ExerciseDefinition? ExerciseDefinition { get; set; }
    public List<RoutineExerciseOption> Options { get; set; } = [];
}

public sealed class RoutineExerciseOption
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid RoutineExerciseId { get; set; }
    public Guid? ExerciseDefinitionId { get; set; }
    public int Order { get; set; }
    public required string Name { get; set; }
    public ExerciseDefinition? ExerciseDefinition { get; set; }
}

public sealed class WorkoutSession
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string OwnerId { get; set; }
    public Guid? RoutineId { get; set; }
    public Guid? TrainingBlockSessionId { get; set; }
    public required string Name { get; set; }
    public DateTime StartedAt { get; set; } = DateTime.UtcNow;
    public DateTime? CompletedAt { get; set; }
    public DateTime? WorkoutDay { get; set; }
    public DateTime? EffectiveDate => WorkoutDay ?? CompletedAt;
    public bool ExcludedFromStats { get; set; }
    public string Notes { get; set; } = "";
    public int? Rating { get; set; }
    public string RatingNote { get; set; } = "";
    public List<WorkoutExercise> Exercises { get; set; } = [];
    public TrainingBlockSession? TrainingBlockSession { get; set; }
}

public sealed class WorkoutExercise
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid SessionId { get; set; }
    public Guid? RoutineSlotId { get; set; }
    public Guid? ExerciseDefinitionId { get; set; }
    public Guid? GroupId { get; set; }
    public int Order { get; set; }
    public bool Skipped { get; set; }
    public string? SlotName { get; set; }
    public required string Name { get; set; }
    public string Kind { get; set; } = "strength";
    public decimal? OneRepMaxKg { get; set; }
    public string OneRepMaxWeightBasis { get; set; } = ExerciseWeightBasis.Total;
    public string Section { get; set; } = "work";
    public string? TargetTempo { get; set; }
    public int? TargetHeartRateMin { get; set; }
    public int? TargetHeartRateMax { get; set; }
    public decimal? TargetResistanceLevel { get; set; }
    public decimal? TargetRpm { get; set; }
    public ExerciseDefinition? ExerciseDefinition { get; set; }
    public List<WorkoutExerciseOption> Options { get; set; } = [];
    public List<WorkoutSet> Sets { get; set; } = [];
}

public sealed class WorkoutExerciseOption
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid WorkoutExerciseId { get; set; }
    public Guid? ExerciseDefinitionId { get; set; }
    public int Order { get; set; }
    public required string Name { get; set; }
    public string Kind { get; set; } = "strength";
    public decimal? OneRepMaxKg { get; set; }
    public string OneRepMaxWeightBasis { get; set; } = ExerciseWeightBasis.Total;
    public ExerciseDefinition? ExerciseDefinition { get; set; }
}

public sealed class WorkoutSet
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ExerciseId { get; set; }
    public int Order { get; set; }
    public int TargetReps { get; set; }
    public int? TargetDurationSeconds { get; set; }
    public decimal? WeightKg { get; set; }
    public string WeightBasis { get; set; } = ExerciseWeightBasis.Total;
    public decimal? BodyMassKg { get; set; }
    public int? Reps { get; set; }
    public decimal? Rpe { get; set; }
    public decimal? Rir { get; set; }
    public string? ActualTempo { get; set; }
    public int? DurationSeconds { get; set; }
    public int? HeartRateBpm { get; set; }
    public decimal? ResistanceLevel { get; set; }
    public decimal? Rpm { get; set; }
    public bool Completed { get; set; }
}

public sealed class WorkoutLoggingPreference
{
    public required string OwnerId { get; set; }
    public bool ShowRpe { get; set; } = true;
    public bool ShowRir { get; set; } = true;
}

public sealed class ReviewConversation
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string OwnerId { get; set; }
    public required string Title { get; set; } = "New training review";
    public DateOnly ScopeStart { get; set; }
    public DateOnly ScopeEnd { get; set; }
    public required string TimeZoneId { get; set; } = "UTC";
    public int ScopeVersion { get; set; } = 1;
    public int NextSequence { get; set; } = 1;
    public string ContextSummaryJson { get; set; } = "{\"version\":1,\"statedGoals\":[],\"openQuestions\":[]}";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public List<ReviewChatMessage> Messages { get; set; } = [];
}

public sealed class ReviewChatMessage
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ConversationId { get; set; }
    public int Sequence { get; set; }
    public int ScopeVersion { get; set; }
    public required string Role { get; set; }
    public required string Content { get; set; }
    public string EvidenceJson { get; set; } = "[]";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public sealed class ReviewAiUsageBucket
{
    public required string BucketKey { get; set; }
    public DateOnly UtcDate { get; set; }
    public int Requests { get; set; }
}

public sealed class TrainingBlock
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string OwnerId { get; set; }
    public required string Name { get; set; }
    public int Weeks { get; set; }
    public DateOnly StartDate { get; set; }
    public int ScheduleVersion { get; set; } = 1;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public List<TrainingBlockSession> Sessions { get; set; } = [];
}

public sealed class TrainingBlockSession
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TrainingBlockId { get; set; }
    public required string OwnerId { get; set; }
    public Guid? RoutineId { get; set; }
    public required string RoutineName { get; set; }
    public int WeekNumber { get; set; }
    public int DayOffset { get; set; }
    public int ProgramOrder { get; set; }
    public DateOnly PlannedDate { get; set; }
    public DateOnly ScheduledDate { get; set; }
    public TrainingBlock? Block { get; set; }
    public Routine? Routine { get; set; }
    public WorkoutSession? WorkoutSession { get; set; }
}
