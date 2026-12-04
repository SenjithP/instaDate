# MeetNow Backend

Production-grade Node.js + Express 5 + TypeScript + MongoDB backend for **MeetNow** (`WhatsApp`, `Google`, and `Email` authentication).

## Quick Start (Local Mock Mode)

`.env` is pre-configured with `AUTH_MOCK_MODE=true` and `PORT=4000`, so you can boot and test all three auth flows immediately even before filling in `MONGODB_URI`, `REDIS_URL`, `GOOGLE_CLIENT_ID`, or WhatsApp Cloud API credentials:

```powershell
npm run dev
```

## Scripts

- `npm run dev` — Start development server with `tsx watch`
- `npm run typecheck` — Strict TypeScript check (`tsc --noEmit`)
- `npm run build` — Compile to `dist/`
- `npm start` — Run compiled production build (`node dist/server.js`)
- `npm run sync-indexes` — Explicitly synchronize MongoDB indexes in production

## Endpoints (`/api/v1/auth` & `/health`)

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health/live` | Liveness probe |
| `GET` | `/health/ready` | Readiness probe (DB + L1/L2 cache status) |
| `POST` | `/api/v1/auth/email/register` | Register with `{ email, password, displayName? }` |
| `POST` | `/api/v1/auth/email/login` | Login with `{ email, password }` |
| `POST` | `/api/v1/auth/google` | Sign in with `{ idToken }` (`mock-google-<name>` in mock mode) |
| `POST` | `/api/v1/auth/whatsapp/request-otp` | Request 6-digit OTP for `{ phone }` (E.164) |
| `POST` | `/api/v1/auth/whatsapp/verify-otp` | Verify `{ phone, code }` (`123456` in mock mode) |
| `POST` | `/api/v1/auth/refresh` | Rotate refresh token (`{ refreshToken }`) |
| `POST` | `/api/v1/auth/logout` | Revoke current or all sessions (`Bearer` token) |
| `GET` | `/api/v1/auth/me` | Fetch cached authenticated user profile (`Bearer` token) |
