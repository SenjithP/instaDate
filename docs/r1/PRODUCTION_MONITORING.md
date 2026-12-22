# Production Monitoring & Alerting Runbook

**Service:** MeetNow Release 1 (`meetnow-backend`)  
**Logging:** Structured JSON via Pino (`backend/src/config/logger.ts`) with `requestId` correlation and PII/secret redaction.

## 1. Health & Readiness Endpoints

- **Liveness:** `GET /health/live` — returns HTTP `200` when the Node.js event loop is responsive.
- **Readiness:** `GET /health/ready` — returns HTTP `200` (`status: "ready"`) when MongoDB is connected and Redis (if `REDIS_URL` is configured) reports `redis+l1`; returns HTTP `503` (`status: "degraded"`) when mandatory dependencies fail.

## 2. Mandatory Alert Thresholds

| Signal | Threshold | Severity | Action |
|---|---|---|---|
| `/health/ready` returns `503` | >= 2 consecutive checks (60s) | **P0 Page** | Verify MongoDB/Redis connectivity; check outage banner routing on clients. |
| HTTP `5xx` rate | > 1% over 5 minutes | **P0 Page** | Inspect `requestId` logs in Pino; check provider dependencies (Didit, Places, SMTP). |
| Background sweep failure (`proximityJobs`) | Any unhandled job sweep error | **P1 Alert** | Check job lock/in-flight recovery logs (`checkins`, `proposals`, `exports`, `account_deletions`). |
| SOS delivery failure (`EMERGENCY SOS RECORDED` with `failedCount > 0`) | Any occurrence | **P1 Alert** | Verify Twilio/SMS gateway health and fallback SMS logs. |
| Support storage unavailable (`503 SUPPORT_STORAGE_UNAVAILABLE`) | Any occurrence | **P0 Page** | Inspect MongoDB connection pool and replica-set primary status. |
