# MeetNow Release 1 — Git Branching & Control Strategy (`04_GIT_STRATEGY.md`)

**Document ID:** `04_GIT_STRATEGY`  
**Phase:** Phase 0 — Task 0.5

---

## 1. Baseline & Development Branch State

- **Original Branch:** `feat/core-dating-app`
- **Original Commit:** `0faff3db94c0cae8c5becadaf38bf93852d5053a`
- **Baseline Tag:** `meetnow-r1-pre-development` (points to `0faff3db94c0cae8c5becadaf38bf93852d5053a`, verified not to overwrite any existing tag)
- **Active Release 1 Integration Branch:** `codex/release-1-development` (created from `0faff3db94c0cae8c5becadaf38bf93852d5053a`)
- **Remote Push Policy:** **No remote push performed** during Phase 0. All Phase 0 tags, branches, and docs remain local until explicitly approved.

---

## 2. Branching Model for Release 1

```
meetnow-r1-pre-development (tag @ 0faff3db)
 └── codex/release-1-development (R1 integration branch)
      ├── codex/r1-backend-consolidation   (Phase 1)
      ├── codex/r1-authentication          (Phase 2)
      ├── codex/r1-onboarding              (Phase 3)
      ├── codex/r1-verification            (Phase 4)
      ├── codex/r1-discovery               (Phases 5-7)
      ├── codex/r1-matching                (Phase 8)
      ├── codex/r1-chat                    (Phase 9)
      ├── codex/r1-date-planning           (Phases 10-11)
      ├── codex/r1-safety                  (Phases 12-14)
      ├── codex/r1-profile                 (Phase 15)
      └── codex/r1-settings                (Phases 16-18)
```

*(Note: Feature branches above are **not** created during Phase 0; they will be branched from `codex/release-1-development` as each phase begins.)*

---

## 3. Commit Naming Convention

Use Conventional Commits scoped to the Release 1 phase or workflow:
```
<type>(r1-<scope>): <concise imperative summary> [1.xxx]
```
- **Types:** `feat`, `fix`, `refactor`, `test`, `docs`, `chore`
- **Examples:**
  - `docs(r1-phase0): initialize Release 1 planning and architecture docs`
  - `feat(r1-auth): add email/password sign-in and forgot-password flow [1.002,1.005,1.006]`
  - `fix(r1-discovery): enforce strict 3km radius and 15m pending interest [1.030,1.034]`

---

## 4. Phase Checkpoints, Review & Rollback

1. **Phase Checkpoints:** After each phase passes QA exit criteria, create an annotated local tag `meetnow-r1-phase-<N>-complete` on `codex/release-1-development`.
2. **Review Procedure:** Every feature branch merges into `codex/release-1-development` only after:
   - `npx tsc --noEmit` passes in both `frontend/` and `backend/`
   - `npx eslint --no-cache .` passes with 0 errors in `frontend/`
   - Relevant unit/integration/acceptance tests pass
   - `08_REQUIREMENTS_TRACEABILITY_MATRIX.{md,csv}`, `09_MASTER_DEVELOPMENT_CHECKLIST.md`, and `15_DEVELOPMENT_PROGRESS.md` are updated.
3. **Rollback Procedure:**
   - Single phase regression: `git revert <merge-commit>` on `codex/release-1-development` or reset to the prior `meetnow-r1-phase-<N-1>-complete` tag.
   - Full reset to pre-R1 baseline: `git checkout meetnow-r1-pre-development` or restore from `D:\instaDate_Backups\MeetNow_R1_Preparation_20261212_175200\instaDate_repo.bundle`.
