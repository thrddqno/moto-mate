# Moto Mate web
Run npm install, then npm run dev. Copy .env.example to .env and set the local API URL if running outside Docker. This frontend opens directly for the configured single owner. No browser Firebase configuration or login is required. See ../LOCAL_MODE.md for the Docker owner configuration and loopback-only access.

Checks: npm test -- --run; npm run lint; npm run build.
Browser tests: start Vite on 127.0.0.1:5174, then npx playwright test tests/routes.spec.ts. Tests intercept API requests and use synthetic identities only.

See DESIGN.md and API.md. App data requires a network connection. PWA caching applies to assets only.

Pass 2 uses checked-in shadcn/Radix components and Tailwind semantic tokens. See DESIGN.md for the component/dependency decisions and VERIFICATION.md for exact commands, screenshot inventory and verification limits. Playwright now starts its own isolated Vite server on port 5174.
