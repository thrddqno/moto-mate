# Moto Mate

Moto Mate is a motorcycle maintenance tracker for odometer, mileage interval, and date-based service schedules. It includes a Spring Boot API, PostgreSQL database, Firebase authentication, and a React/Vite Progressive Web App.

This project was generated and iterated with OpenCode, an AI coding agent platform, together with human review and local verification.

## Stack

- Backend: Spring Boot, Java 21, Flyway, PostgreSQL, Firebase Admin Auth
- Frontend: React, TypeScript, Vite, PWA manifest
- Android: Capacitor, SQLite
- Local infrastructure: Docker Compose with PostgreSQL, backend, and frontend services

## Run The Full Local Stack

The main `docker-compose.yml` runs the whole local system: PostgreSQL, backend, and the built React PWA served by nginx.

From the repo root, export the required backend secrets before starting the backend service:

```bash
export FIREBASE_SERVICE_ACCOUNT_BASE64="$(base64 -w 0 backend/src/main/resources/firebase-service-account.json)"
export DEVICE_TOKEN_ENCRYPTION_KEY_BASE64="$(openssl rand -base64 32)"
export DEVICE_TOKEN_HASH_KEY_BASE64="$(openssl rand -base64 32)"
export DEVICE_TOKEN_KEY_VERSION=v1
```

Export the frontend Firebase Web SDK config before building the frontend image:

```bash
export VITE_API_URL=/api/v1
export VITE_FIREBASE_API_KEY=your_firebase_web_api_key
export VITE_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
export VITE_FIREBASE_PROJECT_ID=your_project_id
export VITE_FIREBASE_STORAGE_BUCKET=your_project.firebasestorage.app
export VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
export VITE_FIREBASE_APP_ID=your_firebase_web_app_id
```

Start everything:

```bash
docker compose up --build
```

Compose still parses these files for commands like `docker compose down` and `docker compose config`, so missing backend secrets no longer block those non-start commands. The backend will still fail fast at startup if the device-token keys are missing or invalid.

For local Docker runs, Firebase Admin credentials may be supplied with `FIREBASE_SERVICE_ACCOUNT_BASE64`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `FIREBASE_SERVICE_ACCOUNT_PATH`, or the classpath `firebase-service-account.json` file.

Local URLs:

- Frontend: `http://localhost:4173`
- Backend health: `http://localhost:8081/api/health`
- PostgreSQL: `localhost:5432`
- Phone sync: port `4174`, this computer only unless `SYNC_BIND` is changed

## Android App

The phone app is the same web UI packaged with Capacitor. It keeps its own SQLite records, works with the server off, and syncs over the home network without port forwarding.

### Connect it to the server

1. In the root `.env`, set `SYNC_TOKEN` to the output of `openssl rand -hex 10`, and `SYNC_BIND=0.0.0.0`.
2. Run `docker compose up -d --build`. Port 4174 now accepts token-protected sync requests from the network and nothing else.
3. In the app, open Settings, enter this computer's IP address and the token, and save.

Connect before adding a bike on the phone. A bike added on both sides becomes two bikes.

If the phone cannot connect, check the computer's firewall for port 4174. Reserve the computer's IP address in the router so it does not change.

The app syncs when opened, after each change and when the network returns. While closed, it sends waiting changes about every 15 minutes on Wi-Fi; Android may delay this. Changes made on the PC arrive when the app is next opened.

The home screen widget shows what a bike needs next and opens the app to log fuel, a service or the odometer. Choose its bike, or have it ask, when adding it; long-press it and open its settings to change that.

New entries from both sides are always kept. When the same thing was edited on both, the newer edit wins. An entry deleted on one side and changed on the other is asked about. Changes the server refuses are listed in Settings, Sync, where they can be copied into a new entry.

The app checks that the server is the one it knows and lacks none of its records. If not, it changes nothing and asks what to do. A restored backup counts as a different server.

Sync uses plain HTTP, so use it only on a network you trust.

### Release a version

Releases need a signing key, created once:

```bash
keytool -genkeypair -keystore motomate-release.jks -alias motomate -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Moto Mate"
```

Keep that file and its password somewhere safe. Android only installs updates signed with the same key, and losing it means uninstalling the app along with any unsynced records. Add both as repository secrets:

```bash
base64 -w 0 motomate-release.jks | gh secret set ANDROID_KEYSTORE_BASE64
```

```bash
gh secret set ANDROID_KEYSTORE_PASSWORD
```

Pushing a tag such as `v0.1.0` then builds the APK and publishes it as a GitHub release. In Obtainium, add this repository's URL to install it and receive updates.

### Build locally

Requires JDK 21 and the Android SDK:

```bash
cd web && npm run build:app && cd android && ./gradlew assembleDebug
```

## Dev Mode

For faster frontend/backend iteration, run only PostgreSQL in Docker and start the apps directly.

Start PostgreSQL:

```bash
docker compose up -d postgres
```

Run the backend:

```bash
cd backend
./mvnw spring-boot:run
```

Run the frontend:

```bash
cd web
npm install
npm run dev
```

Dev URLs:

- Frontend: `http://localhost:5173`
- Backend health: `http://localhost:8081/api/health`

## Backend Security Environment

Device push tokens are encrypted before storage. Generate two different 32-byte Base64 keys and provide them to the backend:

```bash
export DEVICE_TOKEN_ENCRYPTION_KEY_BASE64="$(openssl rand -base64 32)"
export DEVICE_TOKEN_HASH_KEY_BASE64="$(openssl rand -base64 32)"
export DEVICE_TOKEN_KEY_VERSION=v1
```

For local web development, allow frontend origins explicitly when running the backend outside Compose:

```bash
export CORS_ALLOWED_ORIGINS=http://localhost:5173,http://localhost:4173
```

The checked-in Compose defaults use non-secure session cookies for local HTTP testing. For HTTPS deployments, set `SESSION_COOKIE_SECURE=true`; for cross-site frontend/backend deployments, also review `SESSION_COOKIE_SAME_SITE` for the target browser behavior.

### Local Docker runtime budgets

The local Compose stack bounds resource usage without reserving RAM:

| Service | CPUs | RAM limit | RAM + swap limit | PID limit |
| --- | --- | --- | --- | --- |
| Frontend | 1 | 64 MiB | 128 MiB | 64 |
| Backend | 2 | 1 GiB | 2 GiB | 256 |
| PostgreSQL | 1 | 512 MiB | 1 GiB | 128 |

Nginx uses CPU-quota-aware tuning to run one worker. The backend defaults to `-Xms64m -Xmx512m -XX:ActiveProcessorCount=2 -XX:+ExitOnOutOfMemoryError` through `JAVA_TOOL_OPTIONS`; a configured override takes precedence. Existing log rotation is retained. Database resource limits can be applied live using `docker update`. Recreate frontend/backend with `docker compose up -d --no-build --no-deps frontend backend` when applying these runtime environment changes, so unrelated source changes are not rebuilt. No caches, images, or volumes need to be deleted.
