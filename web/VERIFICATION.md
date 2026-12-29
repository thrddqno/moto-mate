# Pass 2 verification

All browser data and writes were synthetic and intercepted. No owner records were read or modified. Screenshots were opened and visually inspected as the light, dark and mobile review sheets, with additional full-size spot inspection of Dashboard, Garage, Settings and both mobile forms during iteration.

## Commands actually run

- `cd web && npm run lint`: passed.
- `cd web && npm test -- --run`: 12 tests passed.
- `cd web && npm run build`: passed, including PWA service-worker generation. Vite reports an entry chunk above 500 kB; this remains a performance follow-up.
- `cd web && npx playwright test tests --reporter=line`: 19 tests passed in Chromium. Includes the screenshot matrix, empty routes, overflow, compact desktop headers, semantic text contrast, BOTH remainders, interval switching, delete and mileage AlertDialogs, command palette, focus restoration and explicit retry after a failed write.
- `docker compose up -d --build --no-deps frontend`: frontend-only deployment using existing public Firebase configuration. Backend/database were left running.

Contrast tests measure text/status tokens on the page, card and raised backgrounds at 4.5:1. This is not a comprehensive automated accessibility audit. Due-soon versus amber was separately inspected in both themes.

## Screenshots inspected

1440 captures are 1440×900. 1280 captures are 1280×800. Mobile captures are 360×800. The following names are exact; all reside in `artifacts/frontend-pass2-review/`.

| Screenshot | Review |
| --- | --- |
| bike-1280-dark.png | Viewed in final review sheet |
| bike-1280-light.png | Viewed in final review sheet |
| bike-1440-dark.png | Viewed in final review sheet |
| bike-1440-light.png | Viewed in final review sheet |
| dashboard-1280-dark.png | Viewed in final review sheet |
| dashboard-1280-light.png | Viewed in final review sheet |
| dashboard-1440-dark.png | Viewed in final review sheet |
| dashboard-1440-light.png | Viewed in final review sheet |
| dashboard-360-dark.png | Viewed in final review sheet |
| dashboard-360-light.png | Viewed in final review sheet |
| garage-1280-dark.png | Viewed in final review sheet |
| garage-1280-light.png | Viewed in final review sheet |
| garage-1440-dark.png | Viewed in final review sheet |
| garage-1440-light.png | Viewed in final review sheet |
| history-1280-dark.png | Viewed in final review sheet |
| history-1280-light.png | Viewed in final review sheet |
| history-1440-dark.png | Viewed in final review sheet |
| history-1440-light.png | Viewed in final review sheet |
| log-service-360-dark.png | Viewed in final review sheet |
| log-service-360-light.png | Viewed in final review sheet |
| settings-1280-dark.png | Viewed in final review sheet |
| settings-1280-light.png | Viewed in final review sheet |
| settings-1440-dark.png | Viewed in final review sheet |
| settings-1440-light.png | Viewed in final review sheet |
| update-mileage-360-dark.png | Viewed in final review sheet |
| update-mileage-360-light.png | Viewed in final review sheet |

## Self-review and limits

The first visual pass was rejected for the sparse single-bike Garage, tall KPI strip and horizontal mobile labels. Those were corrected and recaptured. Final reviewed populated pages show real bars, compact headers, varied surface levels, grouped visits, cost-empty summaries, positive overdue wording, and modal confirmations for destructive actions. The blank-area check was a visual judgment, not a pixel-area algorithm.

No live Google/email sign-in, reminder delivery, owner allowlist, database migration, real-owner writes, Firefox/Safari, physical phone keyboard or exhaustive assistive-technology audit was performed. Browser tests validate the unchanged cookie/CSRF request behavior with mocks; HTTP smoke checks validate the deployed proxy separately.

The reported duplicate Air Filter Replacement records on 13 Nov 2026 at the same odometer were not modified or independently fetched. Fixtures deliberately preserve duplicate tasks to test visit grouping without deduplication.

API limitations remain: status/threshold disagreements, no threshold metadata, no standalone odometer-reading history, no atomic log-plus-odometer update, no digest-time update or server date-range query. Tick marks are labelled reference boundaries; the diamond represents interval fraction used, not a prediction of riding pace. See DESIGN.md for exact semantics and dependency decisions.

Dependency installation still reports 4 moderate and 4 high audit findings. No forced breaking dependency upgrades were applied.

## Deployment smoke result

After the frontend-only Docker rebuild, `curl -s -o /dev/null -w ...` returned 200 for `/dashboard`, 200 for `/api/v1/auth/csrf`, and 401 for `/api/v1/auth/session` without cookies. A read-only bundle check found the Pass 2 “Services this year” KPI in the served JavaScript. `docker ps --filter name=motomate` showed the backend and healthy Postgres still running with their earlier uptime. `git diff --check -- web` passed.

## Subsequent local no-login migration

The current application has moved to local single-owner mode. See ../LOCAL_MODE.md for the updated configuration and verification: 44 backend tests, 12 frontend unit tests, 21 browser tests, frontend lint/build, live no-cookie browser entry, and unchanged stored record counts. The earlier Pass 2 screenshot inventory remains historical evidence of the visual redesign.
