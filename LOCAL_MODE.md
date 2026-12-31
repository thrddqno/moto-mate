# Local single-owner deployment

The browser now opens straight to Dashboard. There is no sign-in, Google button, registration or logout flow. Existing `/sign-in`, `/sign-up`, `/welcome` and `/profile-setup` bookmarks redirect to Dashboard. A missing owner/backend shows an error and Retry instead of a login form.

Docker enables `SINGLE_OWNER_ENABLED=true`. Set `SINGLE_OWNER_USER_ID` in the ignored root `.env` to the UUID of the existing owner whose records should be used. The local installation is configured with its existing populated owner. No owner UUID or credentials are included in this document or committed fixtures.

The backend validates that owner on startup and refuses to start for a missing/deleted owner. Requests use that fixed database UUID. Incoming cookies and identity headers cannot select another user, and this mode never creates a user. Existing users, motorcycles, schedules, templates, logs, costs and preferences are retained without a schema/data migration.

Product endpoint methods, bodies and response shapes are unchanged. `GET /api/v1/auth/session` is retained as a compatibility owner-bootstrap endpoint; it succeeds without a session cookie in local mode. Login/logout POST endpoints are denied in this mode. CSRF remains enabled: writes require the cookie plus `X-XSRF-TOKEN` obtained through `/api/v1/auth/csrf`. CORS defaults are restricted to local browser origins.

All published Docker ports are bound to `127.0.0.1`: frontend 4173, backend 8081, PostgreSQL 5432. Open http://localhost:4173 on this computer. Other computers and phones cannot connect through these bindings. The exception is port 4174, which serves only `/api/v1/sync` to the Android app, requires `SYNC_TOKEN`, and reaches the network only when `SYNC_BIND` is set (see README). Do not expose this no-login configuration through port forwarding, a tunnel or a public reverse proxy.

Browser Firebase code and its build-time configuration were removed. Server-side Firebase and device-token keys are retained for existing reminder capability. The ignored `.env` preserves existing server credentials, without rotating them. The prior Firebase backend implementation remains available with single-owner mode disabled, but this frontend intentionally has no interactive login UI.

## Rebuild

With the configured local `.env`, run `docker compose up -d --build`. Do not delete the named PostgreSQL volume. For a new installation, copy `.env.example`, supply an existing owner UUID and server reminder credentials. Bare Spring Boot starts keep single-owner mode disabled unless explicitly enabled through environment variables.

## Verification

- 44 backend tests passed in a Java 21 Maven container, including fixed-owner selection, missing-owner failure, no provisioning, cookie/header identity override rejection, CSRF enforcement, and CORS rejection. The existing database-connected `MotomateApplicationTests` smoke test was excluded.
- Frontend lint, 12 unit tests and production/PWA build passed.
- 21 Chromium tests passed, including direct no-login entry, legacy URL redirect, no logout button and retry after failed owner bootstrap, plus the existing form and screenshot checks.
- Before deployment, a protected PostgreSQL backup was saved at `/tmp/motomate-before-local-owner.dump`. The configured owner remains the same database record; no schema migration was added.

Previously uncommitted backend/session work was preserved and extended, not reset. No commit or push was performed for this migration.

Deployment verification also passed: the local health, owner bootstrap, dashboard and profile endpoints return 200 without login cookies; a real write attempt with an empty body and no CSRF token was rejected with 403 before reaching business logic. User, motorcycle, schedule and service-log row counts matched the pre-deployment counts. A fresh Chromium browser opened Dashboard and Settings without an auth session cookie, with no Google button or Sign out action. This live check was read-only; no owner screenshots or fixtures were saved.

## Backups

The `backup` service writes one backup a day to `BACKUP_DIR` (default `~/moto-mate-backups`) and keeps 14 daily and 8 weekly copies. Settings, Data shows the last one. Create the folder once, before starting the stack:

```bash
mkdir -m 700 ~/moto-mate-backups
```

Back up now, for example before an update:

```bash
docker exec motomate_backup sh /backup.sh --now
```

Check that the newest backup restores, in a temporary container. This only reads the live database:

```bash
scripts/test-restore.sh
```

These copies are on the same disk as the database. Keep another one elsewhere.
