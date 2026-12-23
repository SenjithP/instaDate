# Production Monitoring & Alerting Runbook

**Service:** MeetNow Release 1 (`meetnow-backend`)  
**Logging:** Structured JSON via Pino (`backend/src/config/logger.ts`) with `requestId` correlation and PII/secret redaction.

## 1. Health & Readiness Endpoints

Production returns only status to unauthenticated probes. For job and dependency
detail, send an Authorization bearer header using MONITORING_TOKEN (a private
random value of at least 32 characters). Store it in the monitoring agent's
secret store. Never expose it in a URL, frontend variable or logs. Rotate by
coordinating agent and API secret updates, then confirm the old token returns
only status and the new token returns the expected job fields. Alert on missing
detail as well as failing HTTP status. Use the minimal endpoint for public probes.

Track the screen_render_failed event by platform and release version. This is
an untrusted client signal. Correlate with native crash reports and verify
delivery to the on-call team before enabling paging.

- **Liveness:** `GET /health/live` — returns HTTP `200` when the Node.js event loop is responsive.
- **Readiness:** `GET /health/ready` — returns HTTP `200` (`status: "ready"`) when MongoDB is connected and Redis (if `REDIS_URL` is configured) reports `redis+l1`; returns HTTP `503` (`status: "degraded"`) when mandatory dependencies fail. Includes per-job health summary in `jobs`.
- **Background Jobs:** `GET /health/jobs` — returns per-job heartbeat, `lastSuccessAt`, `lastDurationMs`, `consecutiveFailures`, `totalTimeouts`, and `isOverdue` status (`200` when healthy, `503` when any job is overdue or has `>= 3` consecutive failures).

## 2. Mandatory Alert Thresholds

| Signal | Threshold | Severity | Action |
|---|---|---|---|
| `/health/ready` returns `503` | >= 2 consecutive checks (60s) | **P0 Page** | Verify MongoDB/Redis connectivity; check outage banner routing on clients. |
| `/health/jobs` returns `503` or `overdueJobs.length > 0` | Any job overdue (`> 2x` expected interval) or `consecutiveFailures >= 3` | **P1 Alert** | Inspect `job` and `timedOut` Pino logs; verify isolated job runner and database/provider latency. |
| HTTP `5xx` rate | > 1% over 5 minutes | **P0 Page** | Inspect `requestId` logs in Pino; check provider dependencies (Didit, Places, SMTP). |
| Background sweep failure (`proximityJobs`) | Any unhandled job sweep error | **P1 Alert** | Check job lock/in-flight recovery logs (`checkins`, `proposals`, `exports`, `account_deletions`). |
| SOS delivery failure (`EMERGENCY SOS RECORDED` with `failedCount > 0`) | Any occurrence | **P1 Alert** | Verify Twilio/SMS gateway health and fallback SMS logs. |
| Support storage unavailable (`503 SUPPORT_STORAGE_UNAVAILABLE`) | Any occurrence | **P0 Page** | Inspect MongoDB connection pool and replica-set primary status. |
