# API used by the site and the app
All paths below are prefixed /api/v1. Responses use {success,message,data,errors?}. Nullable DTO fields may be omitted. Cursor pages contain {content,nextCursor,hasMore,pageSize}. Exact response interfaces live in src/types.ts; authentication returns {uid,email,displayName}.

| Method | Path | Request | Response data |
| --- | --- | --- | --- |
| GET | /auth/csrf | none | {token} |
| GET | /auth/session | none | session user |
| POST | /auth/session | {idToken} | session user, session cookie |
| POST | /auth/logout | none | null, cleared cookie |
| GET | /dashboard | none | {totalBikes,totalActiveSchedules,overdue,dueSoon,upcoming} |
| GET | /motorcycles | cursor?, size | cursor page Motorcycle |
| POST | /motorcycles | name, make?, model?, year?, currentMileage, licensePlate?, vin?, notes?, templateIds? | Motorcycle |
| PUT | /motorcycles/{id} | name, make?, model?, year?, currentMileage?, licensePlate?, vin?, notes?, isActive? | Motorcycle |
| DELETE | /motorcycles/{id} | none | null |
| GET | /motorcycles/{id}/detail | none | MotorcycleDetail |
| PATCH | /motorcycles/{id}/mileage | {mileage} | Motorcycle |
| GET | /motorcycles/{id}/schedules | cursor?, size | cursor page Schedule |
| POST | /motorcycles/{id}/schedules | templateId, intervalType, intervalMileage?, intervalDays? | Schedule |
| PUT | /motorcycles/{id}/schedules/{scheduleId} | intervalType?, intervalMileage?, intervalDays?, isActive? | Schedule |
| DELETE | /motorcycles/{id}/schedules/{scheduleId} | none | null |
| GET | /history | none | {removedBikes,serviceLogs,readings,fuel,visits}, of every bike |
| PUT | /motorcycles/{id}/visits/{visitId} | dateOfService, mileage, total?, notes?, services [{id,scheduleId,cost?,notes?}], otherItems [{name,cost?,notes?}] | Visit |
| PUT | /motorcycles/{id}/fuel/{fuelId} | mileage, dateFilled, litres, paid?, fullTank, missedBefore, notes? | FuelFill |
| PUT | /motorcycles/{id}/readings/{readingId} | mileage, dateRead | OdometerReading |
| DELETE | /motorcycles/{id}/visits, fuel or readings/{entryId} | base | null |
| POST | /motorcycles/{id}/logs | scheduleId, dateOfService, mileageAtService, cost?, notes? | ServiceLog, in a visit of its own. Not used by the site any more. |
| GET | /service-logs | motorcycleId?, templateName?, cursor?, size | cursor page ServiceLog |
| GET | /templates | category?, cursor?, size | cursor page MaintenanceTemplate |
| GET | /users/me | none | UserProfile |
| PUT | /users/me/notification-settings | reminderThresholdDays (1–30), reminderThresholdPercent (1–50) | UserProfile |

**Saving entries.** The client chooses the ID, so a repeated PUT changes nothing. When editing, `?base=` is the `updatedAt` the change was made from. If the entry was deleted since (or, for DELETE, changed since) the answer is 409; `&force=true` goes ahead anyway. A visit is replaced whole: services left out of the list are deleted. `total` is returned only when it differs from the sum of the costs.

All requests include credentials. State-changing requests first obtain CSRF and send X-XSRF-TOKEN. No bearer header is used. No device-token endpoint is called.

## Local single-owner mode
GET /auth/session returns the configured existing owner without login. POST /auth/session and POST /auth/logout are denied while local mode is enabled. Product contracts and CSRF requirements are unchanged. See ../LOCAL_MODE.md.
