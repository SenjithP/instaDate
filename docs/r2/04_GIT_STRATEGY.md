# Release 2 — Git Development Strategy

**Repository:** `D:\instaDate`  
**Primary R2 Branch:** `release-2-development`  
**Preserved R1 Branch:** `release-version-1` (`910531e`)  
**R2 Baseline Tag:** `meetnow-r2-baseline` (`910531e`)

---

## 1. Branch Topology

```text
release-version-1 (910531e)  <-- Immutable Release 1 production baseline (PurpleFlag)
   └── tag: meetnow-r2-baseline
   └── release-2-development <-- Active Release 2 integration branch
         ├── feat/r2-phase1-games-core
         ├── feat/r2-phase2-ai-controls
         └── ...
```

- **`release-version-1`**: Production R1 branch. Only R1 bugfixes/releases land here.
- **`release-2-development`**: Main integration branch for Release 2. Set upstream to `origin/release-2-development` on first push.
- **Feature branches**: Branch from `release-2-development` for each phase/module and merge back via PR after CI (`release-verification.yml`) passes.

---

## 2. Preserving Initial R2 Work

At Phase 0, the following 29 untracked files + 1 modified file existed in `D:\instaDate`:
- `backend/src/routes/index.ts` (modified: mounts `/games`, `/ai`, `/billing`, `/quests`)
- `backend/src/modules/ai/*` (7 files)
- `backend/src/modules/billing/*` (6 files)
- `backend/src/modules/games/*` (10 files)
- `backend/src/modules/quests/*` (6 files)

**Rule:** All 29 files, `backend/src/routes/index.ts`, `docs/r2/*`, and `.github/workflows/release-verification.yml` must be committed to `release-2-development` at Phase 0 closure so any developer gets a reproducible checkout.

**Exclusions (Never Commit):**
- `backend/.env`, `frontend/.env`, `*.pem`, `*.key`
- `backend/eng.traineddata` (runtime-generated Tesseract traineddata)
- `node_modules/`, `backend/dist/`, `.expo/`

---

## 3. Commit & PR Rules

1. **Conventional scope prefixes**: `docs(r2): ...`, `feat(r2-games): ...`, `feat(r2-ai): ...`, `fix(r2): ...`, `ci(r2): ...`.
2. **Pre-commit checks**:
   - `npm run typecheck --prefix backend`
   - `npm run build --prefix backend`
   - `npm run typecheck --prefix frontend`
3. **CI Enforcement**: `.github/workflows/release-verification.yml` triggers on `push` and `pull_request` for both `release-version-1` and `release-2-development`.
