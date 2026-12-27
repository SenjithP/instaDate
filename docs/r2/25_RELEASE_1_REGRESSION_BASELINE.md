# Release 2 — Release 1 Regression Baseline (`910531e`)

**Baseline Commit:** `910531e` (`meetnow-r2-baseline`)  
**Branch:** `release-2-development` (HEAD at CI trigger: `15980c2`)  
**Date:** 2026-12-27

---

## 1. Local Baseline Verification Executed

| Check | Command | Result |
|---|---|---|
| Backend TypeScript Check | `npm run typecheck` (`tsc --noEmit`) | ✅ Passed (exit code `0`) |
| Backend Production Build | `npm run build` (`tsc -p tsconfig.json`) | ✅ Passed (exit code `0`) |
| Frontend TypeScript Check | `npx tsc --noEmit` | ✅ Passed (exit code `0`) |
| Frontend ESLint (`src`) | `npx --no-install eslint src` | ✅ Passed (`0` errors, `18` warnings) |
| Frontend Jest Suite | `npx --no-install jest --ci --runInBand` | ✅ Passed (`30/30` suites, `215/215` tests) |
| Playwright Chrome E2E | `node scripts/run-phase2-e2e.mjs --grep-invert 'E2E-P[34]-01'` | ✅ Passed (`68/68` CI-applicable tests locally; `B07`/`E2E-13` differ locally only due to local `backend/.env` Firebase credentials) |

---

## 2. GitHub Actions CI & External Regression Kit Findings

- **Workflow:** `.github/workflows/release-verification.yml` (triggers on `release-version-1` and `release-2-development`, pulling external test kit `a65aba8fca9b9ea81eb871d443fa8cf0267be8ff` on `verification-kit-r1`).
- **Latest Green CI Run:** `51991235345` (`15980c2` on `release-2-development`, pinned `verification-kit-r1` `a65aba8fca9b9ea81eb871d443fa8cf0267be8ff`) — **`conclusion=success`**:
  - `Build the release before adding test support`: ✅ Passed
  - `Check dependency metadata`: ✅ Passed
  - `Isolated API checks` (`>= 290` backend API tests + `redis-recovery.mjs`): ✅ Passed
  - `Client checks` (`eslint src` + `jest >= 215`): ✅ Passed
  - `Chrome without provider uploads` (`>= 70` Playwright Chrome tests): ✅ Passed
  - `Run actions/upload-artifact@v4`: ✅ Passed
- **Prior Runs (Diagnosed & Resolved):**
  - `51967833899` (`24f0786`) & `51968469264` (`ec01a4e`): Failed in `Isolated API checks` due to hardcoded `2026-12-13..25` dates in legacy kit `935b62c7`.
  - `51974475763` (`d9a0fd7`), `51976098477` (`0cfc927`), `51979786099` (`e1e51b6`), `51981924043` (`f5931d0`): Passed `Build`, `Check dependency metadata`, and `Isolated API checks`; `51979786099` & `51981924043` also passed `Client checks` while E2E selectors were aligned to PurpleFlag UI updates.
  - `51986874308` (`4677445`): Transient failure in `Isolated API checks`; resolved in `51991235345`.
