# Release 1 verification for Phases 0–2

**16 December 2026 · Local working tree on codex/r1-backend-consolidation**

**Decision — Hold Phase 3.** The local regression checks passed. P2-LOCK-C still requires provider and native evidence. The results apply to this working tree and do not certify a deployed build.

## Executed checks

| Scope | Check | Result |
|---|---|---|
| Phase 0 | Backup manifest and original PDFs | 305/305 checksums and 2/2 PDFs matched |
| Phase 0 | Traceability | 95 stories, 145 transitions and 148 acceptance rows. No missing documentation anchors or broken explicit test and transition references |
| Phase 1 and 2 | Backend `tsx --test --test-concurrency=2 tests/**/*.test.ts` | 191/191 passed across 60 suites, zero skipped |
| Both applications | TypeScript with no emit | Passed |
| Frontend | `eslint --no-cache .` | Passed |
| Components | `npm run test:components` | 55/55 in five consecutive standard runs, one serial run and a separate cold run with `--no-cache` |
| Browser | `npm run test:e2e:phase2` | 52/52 twice in Chrome with isolated Express, Socket.IO and MongoDB |
| Repository | `git diff --check` | Passed |

## P2-LOCK-B evidence

- The OTP service again checks the last issuance time for SMS, WhatsApp and email. Overlapping sends are serialized within a single worker. Cross-worker concurrency was not tested. The normal resend test waits for the actual 30-second countdown without changing timestamps. A separate artificial expiry case still uses a fixture.
- The component suite exercises a simulated Google popup cancellation, failure and retry. Chrome exercises the rendered sheet with the development provider, a rejected credential, retry, logout and returning account. Live OAuth remains pending.
- A test-runner-only mailbox supplies a real reset link. A temporary MongoDB collection validator rejects the fixture account's password change. Chrome checks the failure, the old password, retry with the same link and replay rejection. The separate simulated HTTP 503 test remains.
- Recovery coverage includes reconnect, restart during expiry, failed login, same-account restoration, cross-account protection, and explicit UI logout clearing stored credentials and a draft. Individual revocation is checked before bulk revocation.
- The first expanded browser run passed 48/52. Unrelated tests shared an authentication quota and a repeated OTP click waited for an animation. The harness now isolates client identities on loopback and uses reduced motion for repeated OTP entry. The next two runs passed. After those runs a fixture callback parameter was renamed for ESLint. TypeScript, lint and Playwright discovery passed after the rename.

See [acceptance evidence](49_PHASE_2_VERIFIED_ACCEPTANCE.csv). PASS is scoped to the local checks in each row.

## P2-LOCK-C outstanding checks

Use an authorized staging system with mock mode disabled and approved test accounts. Keep credentials out of source control, chat and reports.

| Dependency | Required evidence |
|---|---|
| PD-001 and SMS | Confirm the provider decision. The current adapter needs a Twilio account SID, auth token and Messaging Service SID. Verify delivery, resend and verification on a test phone. |
| WhatsApp | Configure the Meta token, phone number ID and approved OTP template. Confirm delivery and verification on the selected channel. |
| SMTP | Configure host, port, user, password, sender and reset URL. Open a delivered link, verify reset, expiry and replay rejection. |
| Google | Configure Firebase Admin and client settings including the Google client ID. Verify picker cancellation, retry, new and returning accounts. |
| Android and iOS | Run development builds on devices or emulators with native Google support. Check navigation including Android Back, secure storage after restart, deep links, draft restoration, logout and device revocation. iOS Simulator requires macOS and Xcode. |

Record the build, OS, scenario, date and redacted outcome for each check. Reassess Phase 3 after all mandatory checks pass.
