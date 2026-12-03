using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Lift.Api.Migrations
{
    /// <inheritdoc />
    public partial class WorkoutLoggingPreferences : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "WorkoutLoggingPreferences",
                columns: table => new
                {
                    OwnerId = table.Column<string>(type: "text", nullable: false),
                    ShowRpe = table.Column<bool>(type: "boolean", nullable: false),
                    ShowRir = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_WorkoutLoggingPreferences", x => x.OwnerId);
                    table.ForeignKey(
                        name: "FK_WorkoutLoggingPreferences_AspNetUsers_OwnerId",
                        column: x => x.OwnerId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "WorkoutLoggingPreferences");
        }
    }
}
