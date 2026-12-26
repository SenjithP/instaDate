# Release 2 — Release 1 Regression Baseline (`910531e`)

**Baseline Commit:** `910531e` (`meetnow-r2-baseline`)  
**Branch:** `release-2-development` (HEAD at documentation update: `8b58c73`)  
**Date:** 2026-12-26

---

## 1. Local Baseline Verification Executed

| Check | Command | Result |
|---|---|---|
| Backend TypeScript Check | `npm run typecheck` (`tsc --noEmit`) | ✅ Passed (exit code `0`) |
| Backend Production Build | `npm run build` (`tsc -p tsconfig.json`) | ✅ Passed (exit code `0`) |
| Frontend TypeScript Check | `npx tsc --noEmit` | ✅ Passed (exit code `0`) |

---

## 2. GitHub Actions CI & External Regression Kit Findings

- **Workflow:** `.github/workflows/release-verification.yml` (triggers on `release-version-1` and `release-2-development`, pulling external test kit `935b62c7d2f3e3b9ae24c73d4f022c045fca4bb0`).
- **Completed CI Runs:**
  - `51967833899` (`24f0786`) & `51968469264` (`ec01a4e`): Passed `Build the release before adding test support` and `Check dependency metadata`; failed in `Isolated API checks` (downstream `Client checks` and `Chrome without provider uploads` were skipped).
  - Baseline R1 run `51924813157` (`910531e` on `release-version-1`) also failed in `Isolated API checks`.
- **In-Progress CI Run:** `51970796606` (`8b58c73`) is currently running.
- **Confirmed Local Root Cause:**
  - Running `tests/p1FinalDatabaseIntegrity.integration.test.ts` and `tests/p1FinalSevenCorrections.integration.test.ts` from `935b62c7` locally reproduced `BadRequestError: Scheduled date and time must be in the future. (INVALID_SCHEDULED_TIME)` because the pinned `935b62c7` test kit contains hardcoded `2026-12-13..25` dates that are now in the past.
- **Required Action:** Update the external verification kit ref beyond `935b62c7` to use dynamic future dates (`Date.now() + ...`) and re-run CI to record green `290+` backend, `215+` frontend, and `70+` browser results.
