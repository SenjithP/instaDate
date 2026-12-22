# Production Deployment & Rollback Runbook — Release 1

## 1. Pre-Deployment Gate

1. **Verify MongoDB backup snapshot and restore drill readiness BEFORE any database modification** (`docs/r1/RESTORE_DRILL.md`).
2. Build compiled production scripts (`npm run build`) and verify production environment configuration (without printing secrets or requiring `tsx` in production):
   ```bash
   cd backend
   npm run build
   node dist/scripts/verifyProductionConfig.js
   ```
   Confirm `NODE_ENV=production`, `AUTH_MOCK_MODE=false`, and all mandatory credentials (`MONGODB_URI`, `REDIS_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CLOUDINARY_*`, `SMTP_*`, `GOOGLE_PLACES_API_KEY`, `GOOGLE_MAPS_ROUTES_API_KEY`, `DIDIT_*` including two distinct workflow IDs and HTTPS `DIDIT_CALLBACK_URL`, `SOS_TRACKING_BASE_URL` public HTTPS origin, `TWILIO_*`, `WHATSAPP_API_TOKEN` + `WHATSAPP_PHONE_NUMBER_ID`, `FIREBASE_*`, `MODERATOR_API_SECRET`) pass.
3. Run read-only database preflight (checks duplicate active meetups, duplicate pending operation keys, and dry-run historical interest migration without creating collections):
   ```bash
   node dist/scripts/syncIndexes.js --preflight-only
   ```
4. Run additive index synchronization and historical interest migration across all Release 1 models:
   ```bash
   node dist/scripts/syncIndexes.js
   ```

## 2. Deployment Order

1. Deploy `meetnow-backend` new revision (rolling or blue/green).
2. Poll `GET /health/ready` until HTTP `200` (`status: "ready"`, `dependencies.database: "connected"`).
3. Verify `GET /api/v1/app-version?platform=ios&version=1.0.0` and `GET /api/v1/app-version?platform=android&version=1.0.0` return expected minimum version policies.
4. Release mobile/web client builds (Expo EAS / Web bundle) pointing to the production API URL.

## 3. Rollback Procedure

1. Re-route traffic to the previous verified `meetnow-backend` revision.
2. Confirm `GET /health/ready` returns `200`.
3. Because `syncIndexes.ts` only performs strictly additive index creation and never drops existing indexes, the previous backend revision remains backward-compatible with the database.
4. If data corruption occurred, follow `docs/r1/RESTORE_DRILL.md` to restore from the pre-deployment MongoDB snapshot into an isolated staging cluster first before cutover.
