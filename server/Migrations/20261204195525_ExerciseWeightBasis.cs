using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Lift.Api.Migrations
{
    /// <inheritdoc />
    public partial class ExerciseWeightBasis : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<decimal>(
                name: "WeightKg",
                table: "WorkoutSets",
                type: "numeric(8,3)",
                precision: 8,
                scale: 3,
                nullable: true,
                oldClrType: typeof(decimal),
                oldType: "numeric(7,2)",
                oldPrecision: 7,
                oldScale: 2,
                oldNullable: true);

            migrationBuilder.AddColumn<string>(
                name: "WeightBasis",
                table: "WorkoutSets",
                type: "character varying(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "total");

            migrationBuilder.AlterColumn<decimal>(
                name: "OneRepMaxKg",
                table: "WorkoutExercises",
                type: "numeric(8,3)",
                precision: 8,
                scale: 3,
                nullable: true,
                oldClrType: typeof(decimal),
                oldType: "numeric(7,2)",
                oldPrecision: 7,
                oldScale: 2,
                oldNullable: true);

            migrationBuilder.AddColumn<string>(
                name: "OneRepMaxWeightBasis",
                table: "WorkoutExercises",
                type: "character varying(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "total");

            migrationBuilder.AlterColumn<decimal>(
                name: "OneRepMaxKg",
                table: "WorkoutExerciseOptions",
                type: "numeric(8,3)",
                precision: 8,
                scale: 3,
                nullable: true,
                oldClrType: typeof(decimal),
                oldType: "numeric(7,2)",
                oldPrecision: 7,
                oldScale: 2,
                oldNullable: true);

            migrationBuilder.AddColumn<string>(
                name: "OneRepMaxWeightBasis",
                table: "WorkoutExerciseOptions",
                type: "character varying(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "total");

            migrationBuilder.AlterColumn<decimal>(
                name: "OneRepMaxKg",
                table: "ExerciseLibrary",
                type: "numeric(8,3)",
                precision: 8,
                scale: 3,
                nullable: true,
                oldClrType: typeof(decimal),
                oldType: "numeric(7,2)",
                oldPrecision: 7,
                oldScale: 2,
                oldNullable: true);

            migrationBuilder.AddColumn<string>(
                name: "OneRepMaxWeightBasis",
                table: "ExerciseLibrary",
                type: "character varying(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "total");

            migrationBuilder.AddColumn<string>(
                name: "WeightBasis",
                table: "ExerciseLibrary",
                type: "character varying(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "total");

            migrationBuilder.AddColumn<int>(
                name: "WeightBasisVersion",
                table: "ExerciseLibrary",
                type: "integer",
                nullable: false,
                defaultValue: 1);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "WeightBasis",
                table: "WorkoutSets");

            migrationBuilder.DropColumn(
                name: "OneRepMaxWeightBasis",
                table: "WorkoutExercises");

            migrationBuilder.DropColumn(
                name: "OneRepMaxWeightBasis",
                table: "WorkoutExerciseOptions");

            migrationBuilder.DropColumn(
                name: "OneRepMaxWeightBasis",
                table: "ExerciseLibrary");

            migrationBuilder.DropColumn(
                name: "WeightBasis",
                table: "ExerciseLibrary");

            migrationBuilder.DropColumn(
                name: "WeightBasisVersion",
                table: "ExerciseLibrary");

            migrationBuilder.AlterColumn<decimal>(
                name: "WeightKg",
                table: "WorkoutSets",
                type: "numeric(7,2)",
                precision: 7,
                scale: 2,
                nullable: true,
                oldClrType: typeof(decimal),
                oldType: "numeric(8,3)",
                oldPrecision: 8,
                oldScale: 3,
                oldNullable: true);

            migrationBuilder.AlterColumn<decimal>(
                name: "OneRepMaxKg",
                table: "WorkoutExercises",
                type: "numeric(7,2)",
                precision: 7,
                scale: 2,
                nullable: true,
                oldClrType: typeof(decimal),
                oldType: "numeric(8,3)",
                oldPrecision: 8,
                oldScale: 3,
                oldNullable: true);

            migrationBuilder.AlterColumn<decimal>(
                name: "OneRepMaxKg",
                table: "WorkoutExerciseOptions",
                type: "numeric(7,2)",
                precision: 7,
                scale: 2,
                nullable: true,
                oldClrType: typeof(decimal),
                oldType: "numeric(8,3)",
                oldPrecision: 8,
                oldScale: 3,
                oldNullable: true);

            migrationBuilder.AlterColumn<decimal>(
                name: "OneRepMaxKg",
                table: "ExerciseLibrary",
                type: "numeric(7,2)",
                precision: 7,
                scale: 2,
                nullable: true,
                oldClrType: typeof(decimal),
                oldType: "numeric(8,3)",
                oldPrecision: 8,
                oldScale: 3,
                oldNullable: true);
        }
    }
}
