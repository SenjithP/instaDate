# Phase 2 — Authentication, Secure Recovery & Session Management

**Project:** MeetNow (Release 1)  
**Repository:** `D:\instaDate`  
**Branch:** `codex/r1-backend-consolidation`  
**Initial HEAD:** `57e17f1`  
**Updated:** 2026-12-14  
**Scope:** Phase 2 (`2.1`–`2.6`), User Stories `1.001`–`1.008`, Audit Findings `P2-F01`–`P2-F08`

---

## 1. Audit Finding Closure Matrix

| Finding | Summary | Status | Resolution |
| :--- | :--- | :--- | :--- |
| `P2-F01` | Recovery used OTP instead of secure reset links | Fixed (automated backend verified) | Replaced 6-digit recovery OTP flow with high-entropy opaque token (`generateOpaqueToken()`), SHA-256 digest stored in `AuthChallenge(channel='password_reset')`, atomic single-use consumption (`consumePasswordResetByHashAtomically`), supersession of prior tokens (`supersedeActiveChallenges`), isolated non-production local test mailbox sink (`getLocalTestMailbox()`), and Expo Router route [reset-password.tsx](file:///D:/instaDate/frontend/src/app/reset-password.tsx). |
| `P2-F02` | Password reset automatically authenticated users | Fixed (automated backend verified) | Removed `issueAuthSession()` from `authService.resetPassword()` (returns `{ reset: true, requiresSignIn: true }`), removed `persistSession()` from `authApi.resetPassword()`, and removed `hydrateUserAndProfile()` from `AuthContext.resetPassword()`. |
| `P2-F03` | Account existence disclosed via cooldown differences | Fixed (automated backend verified) | Added uniform per-email `passwordResetCooldowns` map in `auth.service.ts` enforcing identical `200` initial response and identical `429` immediate-repeat cooldown for both registered and unknown emails without creating reset tokens for unknown accounts. |
| `P2-F04` | Session expiry & unsent chat draft recovery incomplete | Fixed (code + typecheck/lint verified; rendered E2E pending) | Replaced `tryRefreshAccessToken()` null return with explicit `RefreshOutcome` union (`REFRESHED` / `TERMINAL_EXPIRED` / `TRANSIENT_ERROR`) in [apiClient.ts](file:///D:/instaDate/frontend/src/services/apiClient.ts) so offline/timeout/`5xx` errors never clear tokens or trigger false expiry. Added safe `RecoveryContext` storage (`draftStorage.ts`) restricted to allowlisted routes, wired unsent chat draft save/restore in [chat/[matchId].tsx](file:///D:/instaDate/frontend/src/app/chat/[matchId].tsx) (never auto-sends), and restored authorized original routes only for the same account in [session-expiry.tsx](file:///D:/instaDate/frontend/src/app/session-expiry.tsx). |
| `P2-F05` | Welcome & Email navigation drifted from spec | Fixed (code + typecheck/lint verified; rendered E2E pending) | Created [help-center.tsx](file:///D:/instaDate/frontend/src/app/help-center.tsx) (`1.086` entry route) and updated Welcome/Auth Help navigation away from `/safety-center`. Added selectable provider state + `Choose sign-in` primary CTA with inline prompt when none selected in [WelcomeScreen.tsx](file:///D:/instaDate/frontend/src/screens/WelcomeScreen.tsx). Aligned email login CTA to `Continue`, added `Forgot password?` in password mode, and fixed `"Back to Sign In"` to return to `'password'` mode in [AuthSheetModal.tsx](file:///D:/instaDate/frontend/src/components/AuthSheetModal.tsx). |
| `P2-F06` | Duplicate SMS & WhatsApp forms instead of unified flow | Fixed (code + typecheck/lint verified; rendered E2E pending) | Unified `phone` and `whatsapp` in [AuthSheetModal.tsx](file:///D:/instaDate/frontend/src/components/AuthSheetModal.tsx) into one Phone sign-in experience with country code, national number, explicit `SMS`/`WhatsApp` channel radio selector initialized from entry method, and `Send code` -> `1.004` OTP verification. |
| `P2-F07` | Device session management UI & self-revoke guard incomplete | Fixed (automated backend verified; rendered E2E pending) | Added server-side self-revocation rejection (`CANNOT_REVOKE_CURRENT_SESSION`) in `authService.revokeSession(userId, sessionId, currentSessionId)` and `authController.revokeSession`. Fixed `onBack` handler, added load-error `Retry`, and added `"Sign out all other devices"` (`authApi.revokeOtherSessions()`) in [DeviceSessionsScreen.tsx](file:///D:/instaDate/frontend/src/screens/DeviceSessionsScreen.tsx). |
| `P2-F08` | Rendered E2E & frontend component tests missing | Pending | Backend security/integration suite expanded and passing (`178/178` across `58` suites). Frontend component test runner and Playwright/device E2E harness for `E2E-01`–`E2E-15` are not yet installed/executed in this workspace. |

---

## 2. Provisional Assumptions & Unresolved Dependencies

- **Reset Link TTL:** Configurable via `PASSWORD_RESET_TTL_MINUTES` (defaulting to `15` minutes) as a provisional security assumption pending explicit product sign-off.
- **Product Decision `PD-001`:** Remains pending and was **not** approved in this execution.
- **Local Test Mailbox:** Strictly in-memory and disabled when `NODE_ENV === 'production'`; no public HTTP token-retrieval route exists and raw tokens/links are never logged.
