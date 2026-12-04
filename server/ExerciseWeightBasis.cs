namespace Lift.Api;

public static class ExerciseWeightBasis
{
    public const string Total = "total";
    public const string PerSide = "perSide";
    public const string AddedPlates = "addedPlates";

    public static bool IsValid(string? basis) => basis is Total or PerSide or AddedPlates;

    public static bool IsApplicableTo(string kind, string basis) =>
        kind == "strength" || basis == Total;

    public static string Label(string basis) => basis switch
    {
        PerSide => "per side / per dumbbell",
        AddedPlates => "added plates only",
        _ => "total load"
    };

    public static decimal? EffectiveLoad(string kind, WorkoutSet set) => kind switch
    {
        "bodyweight" when set.BodyMassKg.HasValue => set.BodyMassKg.Value + (set.WeightKg ?? 0m),
        "bodyweight" => null,
        "cardio" => null,
        _ => set.WeightKg
    };

    public static decimal? TonnageLoad(string kind, WorkoutSet set)
    {
        var load = EffectiveLoad(kind, set);
        return load.HasValue && kind == "strength" && set.WeightBasis == PerSide
            ? load.Value * 2m
            : load;
    }

    public static bool HasComparableFullLoad(string kind, WorkoutSet set) =>
        kind != "strength" || set.WeightBasis != AddedPlates;
}
