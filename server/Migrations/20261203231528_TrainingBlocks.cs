using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Lift.Api.Migrations
{
    /// <inheritdoc />
    public partial class TrainingBlocks : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "TrainingBlockSessionId",
                table: "WorkoutSessions",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "TrainingBlocks",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OwnerId = table.Column<string>(type: "text", nullable: false),
                    Name = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    Weeks = table.Column<int>(type: "integer", nullable: false),
                    StartDate = table.Column<DateOnly>(type: "date", nullable: false),
                    ScheduleVersion = table.Column<int>(type: "integer", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TrainingBlocks", x => x.Id);
                    table.ForeignKey(
                        name: "FK_TrainingBlocks_AspNetUsers_OwnerId",
                        column: x => x.OwnerId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "TrainingBlockSessions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TrainingBlockId = table.Column<Guid>(type: "uuid", nullable: false),
                    OwnerId = table.Column<string>(type: "text", nullable: false),
                    RoutineId = table.Column<Guid>(type: "uuid", nullable: true),
                    RoutineName = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    WeekNumber = table.Column<int>(type: "integer", nullable: false),
                    DayOffset = table.Column<int>(type: "integer", nullable: false),
                    ProgramOrder = table.Column<int>(type: "integer", nullable: false),
                    PlannedDate = table.Column<DateOnly>(type: "date", nullable: false),
                    ScheduledDate = table.Column<DateOnly>(type: "date", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TrainingBlockSessions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_TrainingBlockSessions_AspNetUsers_OwnerId",
                        column: x => x.OwnerId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_TrainingBlockSessions_Routines_RoutineId",
                        column: x => x.RoutineId,
                        principalTable: "Routines",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_TrainingBlockSessions_TrainingBlocks_TrainingBlockId",
                        column: x => x.TrainingBlockId,
                        principalTable: "TrainingBlocks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_WorkoutSessions_TrainingBlockSessionId",
                table: "WorkoutSessions",
                column: "TrainingBlockSessionId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_TrainingBlocks_OwnerId_CreatedAt",
                table: "TrainingBlocks",
                columns: new[] { "OwnerId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_TrainingBlockSessions_OwnerId",
                table: "TrainingBlockSessions",
                column: "OwnerId");

            migrationBuilder.CreateIndex(
                name: "IX_TrainingBlockSessions_RoutineId",
                table: "TrainingBlockSessions",
                column: "RoutineId");

            migrationBuilder.CreateIndex(
                name: "IX_TrainingBlockSessions_TrainingBlockId_ProgramOrder",
                table: "TrainingBlockSessions",
                columns: new[] { "TrainingBlockId", "ProgramOrder" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_TrainingBlockSessions_TrainingBlockId_ScheduledDate",
                table: "TrainingBlockSessions",
                columns: new[] { "TrainingBlockId", "ScheduledDate" });

            migrationBuilder.AddForeignKey(
                name: "FK_WorkoutSessions_TrainingBlockSessions_TrainingBlockSessionId",
                table: "WorkoutSessions",
                column: "TrainingBlockSessionId",
                principalTable: "TrainingBlockSessions",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_WorkoutSessions_TrainingBlockSessions_TrainingBlockSessionId",
                table: "WorkoutSessions");

            migrationBuilder.DropTable(
                name: "TrainingBlockSessions");

            migrationBuilder.DropTable(
                name: "TrainingBlocks");

            migrationBuilder.DropIndex(
                name: "IX_WorkoutSessions_TrainingBlockSessionId",
                table: "WorkoutSessions");

            migrationBuilder.DropColumn(
                name: "TrainingBlockSessionId",
                table: "WorkoutSessions");
        }
    }
}
