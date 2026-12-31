# AGENTS.md

## Scope Order

- Follow direct user instructions first.
- Use `PLAN.md` for product scope and ticket order.
- Trust executable sources over prose when they conflict. In this repo, `PLAN.md` and the codebase do conflict in a few places.

## Repo Shape

- `backend/` is the real app today: Spring Boot API, Flyway migrations, Firebase auth, and unit tests all live here.
- Backend Java package names are under `com.thrddqno.motomate`, not `com.motomate` from stale planning docs.
- `web/` is the React frontend. The same code ships as the Android app: `vite build --mode app` makes `request()` in `src/api.ts` answer from on-device SQLite (`src/local/`) instead of the API.
- `web/android/` is the Capacitor project. `SyncWorker` sends waiting changes while the app is closed.
- There is no root workspace runner. Run commands inside `backend/` or `web/` directly.

## Commands

- Backend setup from repo root: `docker compose up -d postgres`
- Backend run from `backend/`: `./mvnw spring-boot:run`
- Backend tests from `backend/`: `./mvnw test`
- Single backend test from `backend/`: `./mvnw -Dtest=ScheduleServiceTest test`
- Full local backend stack in Docker: `docker compose -f docker-compose.local.yml up --build`
- Web install from `web/`: `npm install`
- Web dev from `web/`: `npm run dev`
- Web build from `web/`: `npm run build`
- Web lint from `web/`: `npm run lint`
- Android build from `web/`: `npm run build:app`, then `./gradlew assembleDebug` in `web/android/`

## Backend Facts That Matter

- Backend default port is `8081`, not `8080`.
- Health endpoint is `GET /api/health`.
- Product API endpoints are under `/api/v1/**`.
- Swagger is enabled at `/swagger-ui.html`.
- All non-health, non-Swagger routes require a Firebase bearer token via `FirebaseTokenFilter`.
- Controllers use `@CurrentUser UUID userId`; keep user scoping at the service/repository boundary.
- Responses use the shared `ApiResponse<T>` envelope with `success`, `message`, `data`, and optional `errors`.

## Database And Migrations

- PostgreSQL schema is `moto_mate`.
- JPA runs with `ddl-auto: validate`; schema changes belong in Flyway migrations under `backend/src/main/resources/db/migration/`.
- Entities for `User`, `Motorcycle`, `MaintenanceSchedule`, `ServiceLog`, `OdometerReading`, `FuelFill` and `ServiceVisit` use `@SQLRestriction("deleted_at IS NULL")`. Preserve soft-delete behavior instead of hard-deleting unless the task says otherwise.

## Firebase Quirks

- The code actually loads Firebase Admin credentials from `FIREBASE_SERVICE_ACCOUNT_BASE64`, then `FIREBASE_SERVICE_ACCOUNT_JSON`, then the classpath file `backend/src/main/resources/firebase-service-account.json`.
- `application.yaml` still mentions `FIREBASE_SERVICE_ACCOUNT_PATH`, and `docker-compose.local.yml` still mounts a JSON file. Do not assume the property names in prose/config comments are the ones the app reads; check `FirebaseConfig`.
- Be careful not to overwrite or commit credential changes unless the user explicitly asks.

## Current Product Behavior To Preserve

- `IntervalType.BOTH` means mileage and date are both tracked; due status is whichever threshold is reached first.
- A service belongs to a visit (`VisitService`), which also holds other work and the total. The UI saves whole visits. Single-service requests from older phones must keep working: `VisitService.place` finds them a visit.
- Logging service updates `lastServiceMileage`, `lastServiceDate`, and recalculates next due values from the logged event.
- Reminders come from the phone (`src/local/reminders.ts`). The server's old daily job reached nobody and was removed.
- Due status, the current odometer and last done are defined once per side, in `MaintenanceRules`/`RecalculationService` and `src/local/rules.ts`. Both run `backend/src/test/resources/rules-cases.json`.
- Fuel economy is worked out once, in `web/src/fuel.ts`, for site and phone. Its cases are in the same `rules-cases.json`.
- The phone refuses a server that lacks its records (`SyncStateService`, `src/local/sync.ts`). Never weaken those checks.
- The current backend includes optional service-log `cost` and user notification threshold fields even though `PLAN.md` contains stale discussion around those areas. Do not remove them as "cleanup" unless asked.

## Phone Sync

- The phone replays its changes through `POST /api/v1/sync` (`SyncService`), then replaces its records with the returned snapshot.
- `src/local/rules.ts` mirrors due-date and status rules from the backend services. Change both together.
- A new write endpoint used by the UI also needs a route in `src/local/store.ts` and a `SyncOpType`.
- `SyncIntegrationTest` runs only when `SYNC_TEST_DB_URL` points to an empty, disposable Postgres database.

## Testing Guidance

- Existing backend coverage is mostly service-level Mockito tests plus one `@SpringBootTest` smoke test.
- For backend business logic changes, add or update focused service tests first; that matches the existing suite and is the fastest verification path.
- Web tests run with Vitest: `npx vitest run` from `web/`. Browser tests with a pretend server: `npx playwright test`.
- Read `web/DESIGN.md` before changing pages, and `docs/ux-plan.md` for why they are as they are.

## Practical Workflow

- Read `PLAN.md` before implementing product changes, but confirm routes, env vars, and behavior from code first.
- Prefer small diffs in the active package instead of cross-cutting cleanup across `backend/` and `web/`.
- If you touch API contracts, migrations, or auth flow, verify against the live backend codepaths, not the aspirational root README.
