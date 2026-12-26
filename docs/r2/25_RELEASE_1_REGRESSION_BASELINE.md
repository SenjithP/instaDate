# Release 2 — Release 1 Regression Baseline (`910531e`)

**Baseline Commit:** `910531e` (`meetnow-r2-baseline`)  
**Branch:** `release-2-development`  
**Date:** 2026-12-26

---

## 1. Local Baseline Verification Executed

| Check | Command | Result |
|---|---|---|
| Backend TypeScript Check | `npm run typecheck` (`tsc --noEmit`) | ✅ Passed (exit code `0`) |
| Backend Production Build | `npm run build` (`tsc -p tsconfig.json`) | ✅ Passed (exit code `0`) |
| Frontend TypeScript Check | `npx tsc --noEmit` | ✅ Passed (exit code `0`) |

---

## 2. External Regression Suite (CI)

- On `release-version-1` (and now `release-2-development`), the full backend/frontend/Playwright regression suite is stored in the external verification kit commit `935b62c7d2f3e3b9ae24c73d4f022c045fca4bb0` and executed automatically by `.github/workflows/release-verification.yml`.
- `.github/workflows/release-verification.yml` has been updated to trigger on `push` and `pull_request` for both `release-version-1` and `release-2-development`.
- Full automated external regression suite execution is pending the first CI run on `release-2-development`.
