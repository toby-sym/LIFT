# LIFT

LIFT is a personal training journal with a React, TypeScript and Tailwind frontend, an ASP.NET Core API, ASP.NET Core Identity, EF Core and PostgreSQL.

## Live app

[Open LIFT](https://lift.toby-sym.co.uk/) — the hosted app reflects the `release` branch.

## Run locally

You need .NET 10, Node.js 24 (or a Vite compatible version), npm and PostgreSQL. The included Compose file starts a local PostgreSQL database if Docker Desktop is available.

From the repository root:

```powershell
docker compose up -d db
dotnet tool restore
dotnet tool run dotnet-ef database update --project server --startup-project server
dotnet run --project server --launch-profile http
```

In a second terminal:

```powershell
npm ci --prefix client
npm run dev --prefix client
```

Open <http://localhost:5173>. Vite forwards account and API requests to the C# server at `http://localhost:5294`. The local database credentials are in `compose.yaml` and `server/appsettings.Development.json`; they are for development only. If you use an existing PostgreSQL instance, change the development connection string before applying migrations.

## Features

### Training studio interface

- A responsive dark interface with lime accents, locally hosted Manrope typography, custom icons and a redesigned sign-in screen.
- Animated page entrances, statistic counters, chart lines and bars, hover feedback, workout progress rings and completion notifications. Motion respects the device's reduced-motion preference.
- An interactive activity chart with 7-day and 28-day views, recent sessions and a 12-week training calendar. Activity views use the latest 30 completed workouts returned by the history API; their captions state this limit.
- Search and type filters for the exercise library, desktop navigation and a fixed mobile navigation bar.
- Native dialogs with keyboard focus containment, Escape dismissal and validation messages inside the form.
- A shared rest countdown that keeps running when a workout set is saved and accounts for time spent in a background tab.

### Routines and exercise choices

- Create routines with up to 20 ordered exercise slots, set and rep targets, a warm-up / working / cool-down section, and an optional target tempo such as `3-1-1`.
- Add up to eight alternatives to a slot. For example, an “Incline chest press” slot can offer cable and machine presses. The user picks one option for each workout; set and rep targets are shared by the choices.
- Keep a private exercise library and classify movements as loaded strength, bodyweight or cardio. Routine choices can use library entries or custom names.
- Group 2–8 slots to train as a superset (2), tri-set (3) or giant set (4 or more).
- Start a workout from a routine, or log an individual workout. Changing an exercise choice after logging sets asks before clearing those sets.

### Workout logging and metrics

- Record load, reps, completion and optional RPE / RIR for each strength or bodyweight set. Bodyweight sets can also record added load. Completed bodyweight sets save the user's current body mass as a snapshot so later bodyweight edits do not rewrite workout history.
- Total reps and tonnage are separate metrics. Total reps sums reps from completed strength and bodyweight sets. Tonnage sums effective load multiplied by reps; for bodyweight sets, effective load is body mass plus added load. Tonnage is partial when a completed set lacks load or reps, a bodyweight snapshot is missing, or an added-plates-only load cannot represent the full movement. Cardio intervals are not included in strength tonnage.
- Strength exercises can log total movement load, load per side / per dumbbell, or added plates only. Per-side tonnage counts both matching sides so a confirmed total-to-per-side history conversion preserves volume. Editing an exercise from total to per-side previews the owner-scoped historical sets and requires explicit confirmation; the conversion is transactional and repeat submissions are rejected. Reps, workout dates and bodyweight snapshots are unchanged. The saved 1RM keeps its own visible basis and is used for percentages only when it matches a set's basis. Progress, personal records and Review comparisons keep different bases separate. Switching to added-plates-only changes future logging and leaves older sets in their recorded basis; LIFT does not infer a bar or lever weight.
- Add an entered 1RM per exercise, or see an estimated 1RM and working load percentage based on the logged reps and RPE. Estimates use a generalized RPE chart for 1–12 reps at RPE 6–10 and should be treated as estimates.
- Record optional actual tempo, exercise notes, workout rating and note. Session duration is tracked, and a 90-second rest timer is available between sets.
- Log cardio intervals manually with duration, heart rate, resistance and RPM. Routines can prescribe a target duration, heart-rate range, resistance or RPM. There is no live device integration.

### History and progress

- Browse completed workouts and weekly completed-set totals.
- Compare the most recent 28 days with the previous 28 days for completed sessions, sets, tonnage, training time, ratings and recorded RPE. An eight-week chart shows weekly set totals.
- View personal records for heaviest effective load, most reps at a load, estimated 1RM and complete session tonnage.
- View per-exercise history charts for load, reps, estimated 1RM and volume.
- Review exact exercise variations separately, with recent load, reps, estimated 1RM and effort trends. LIFT flags repeated performance and rising RPE for the same load and reps, and shows the sessions behind each signal.
- See set mix by LIFT's strength, bodyweight and cardio classifications. The exercise library does not currently classify muscle groups.
- Record body mass over time and see its trend.
- Compare two sessions of the same routine by overall totals and aligned routine slots. Different choices within a slot remain distinct in the comparison.

Training Review opens on a factual snapshot for the last seven local calendar days. It distinguishes logged replacements and explicit skips in routine-based sessions, and compares those totals with the preceding date range. You can change the range, ask a focused question, and reopen or delete saved conversations. Opening the tab or viewing the factual snapshot does not call an AI model.

When a question is sent, LIFT selects a small, account-owned set of computed totals and relevant exercise/date facts. Workout notes and LIFT account identifiers are not included in the model context. The Cloudflare credential is used by the server and never sent to the browser. Full visible conversations are stored per account; only a short, versioned summary of stated goals and unanswered questions plus a bounded recent-turn tail is reused for follow-up context. The assistant is read-only and evidence links are created and checked by LIFT.

The on-demand chat uses Cloudflare Workers AI with `@cf/meta/llama-3.3-70b-instruct-fp8-fast`. Configure `CLOUDFLARE_ACCOUNT_ID` and the server-side secret `CLOUDFLARE_API_TOKEN` to enable it. `CLOUDFLARE_AI_MODEL` is optional; unsupported or retired model IDs fall back to the supported v1 model. LIFT applies daily per-account and overall request caps. If AI is unconfigured, unavailable, or over quota, saved chats and the computed snapshot remain available.

### Accounts and data

Sign-up, sign-in and sign-out use ASP.NET Core Identity. Each API operation scopes routines, exercises, body-mass entries and workout history to the signed-in account. Identity cookies are HTTP-only and SameSite Strict.

## Deployment

The UI and API use the same origin in production. Set `ConnectionStrings__Lift` in the server environment and apply all EF Core migrations before starting a new deployment:

```powershell
$env:ConnectionStrings__Lift = 'Host=YOUR_HOST;Database=lift;Username=YOUR_USER;Password=YOUR_PASSWORD'
dotnet tool run dotnet-ef database update --project server --startup-project server
```

`Dockerfile` builds the React app and hosts it from the ASP.NET Core app on port 8080. Put that container behind HTTPS and provide the PostgreSQL connection string through your deployment platform. The repository does not include a hosted environment or database credentials.

For the optional Review chat, set `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` and, if needed, `CLOUDFLARE_AI_MODEL` in the server's deployment environment. Keep the token on the server; it is never sent to the browser. The factual review remains available if the account ID or token is not configured.

### Release version shown in the app

Run the **Release Creator** GitHub Actions workflow from `main` and enter the release number as `MAJOR.MINOR.PATCH`, for example `1.0.2`. The workflow merges `main` into `release`, writes that number to `client/release-version.txt` on `release`, and tags the resulting commit `v1.0.2`. It then creates a GitHub Release. A Coolify Docker build from that release commit reads the file and embeds the number in the frontend. No version needs to be entered in Coolify for each release.

The file is maintained on `release`; it is deliberately absent from `main`, where local development continues to display `Development`. A manually configured `APP_VERSION` Docker build argument takes precedence over the file, so remove any old override in Coolify to use the automatic value. A manual merge to `release` alone does not update the version: use Release Creator to record and tag the release. These changes take effect on the next release created with the updated workflow.

Release Creator pushes directly to `release` and does not create a release pull request. The workflow requires permission to push to that branch; branch protection and Coolify's deployment configuration are managed separately.

## Checks

```powershell
dotnet test tests/Lift.Api.Tests.csproj --configuration Release
npm run build --prefix client
npm run lint --prefix client
npm test --prefix client
bash tests/verify-release-version.sh
bash tests/verify-release-workflow.sh
```

The API tests use an in-memory SQLite database for account ownership, routine alternatives, workout logging and feature calculations. Production migrations target PostgreSQL.

The frontend tests use Vitest, React Testing Library and jsdom with mocked API responses. They cover starting a workout, searching and filtering movements, saving routine alternatives, dialog errors and cancellation, selecting an exercise, activity periods, and preserving a rest timer across set saves. These interaction tests do not replace visual checks in a browser.

The release version check requires Docker and builds from a temporary archive of the current commit. It verifies the development default, release file and explicit build argument against the generated frontend bundles.

The release workflow check runs the workflow's merge and tag commands against a temporary local Git repository, including consecutive releases and release-only changes.

Manrope is bundled under the SIL Open Font License in `client/public/fonts/OFL.txt`. The interface uses CSS and SVG animation without an additional runtime animation library.

## Feature branch history

Features were developed on focused branches and merged into local `main` with merge commits. Commit subjects describe each change:

| Branch | Feature commit |
| --- | --- |
| `feature/ui-overhaul` | Redesign the workout dashboard and logging screens |
| `feature/exercise-library` | Add a personal exercise library |
| `feature/routine-exercise-options` | Add alternative exercises to routine slots |
| `feature/bodyweight-tracking` | Track bodyweight entries and show their trend |
| `feature/strength-set-logging` | Support bodyweight sets and calculate workout totals |
| `feature/session-experience` | Add workout ratings tempo and rest timing |
| `feature/percentage-and-e1rm` | Add estimated one rep max and load percentages |
| `feature/cardio-tracking` | Track manual cardio targets and intervals |
| `feature/exercise-groups` | Group routine exercises into training sets |
| `feature/records-and-progress` | Track personal records and exercise progress |
| `feature/session-comparison` | Compare repeated routine sessions |
| `feature/animated-training-interface` | Rebuild the frontend as an animated training studio |

## GitHub Actions
 
`.github/workflows/ci.yml` runs on every push and pull request, and can also be started manually from GitHub Actions. GitHub-hosted Ubuntu runners start a temporary PostgreSQL service, apply the EF Core migrations, run the API and frontend tests, lint and build the frontend, then build the combined Docker image. A push to the repository's default branch also uploads the image as a 7-day workflow artifact. This provides CI and a downloadable build without a deployment environment.
