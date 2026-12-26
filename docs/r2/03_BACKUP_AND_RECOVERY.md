# Release 2 — Backup and Recovery Plan

**Branch:** `release-2-development`  
**R1 Baseline Commit:** `910531e` (`meetnow-r2-baseline`)

---

## 1. Recovery Objectives

| Scenario | Recovery Target | Mechanism |
|---|---|---|
| Roll back R2 code to R1 baseline | < 2 minutes | `git checkout meetnow-r2-baseline` or `git reset --hard meetnow-r2-baseline` on isolated recovery branch |
| Restore R1 MongoDB data before R2 schema additions | < 15 minutes | `mongodump` / `mongorestore` to isolated target DB |
| Recover Redis cache / rate-limit state | < 2 minutes | Ephemeral/rebuildable; flush `rl:*` or `session:*` keys safely |
| Preserve WIP R2 modules (`ai`, `billing`, `games`, `quests`) | Immediate | Committed on `release-2-development` after Phase 0 |

---

## 2. Pre-Migration Backup Procedure (MongoDB)

Before running any Release 2 schema or index migration:

```bash
# 1. Create timestamped backup from target MongoDB
mongodump --uri="$MONGODB_URI" --archive="backup_pre_r2_$(date +%Y%m%d_%H%M%S).gz" --gzip

# 2. Verify archive integrity (dry-run list)
mongorestore --archive="backup_pre_r2_YYYYMMDD_HHMMSS.gz" --gzip --dryRun
```

---

## 3. Isolated Restoration Verification Procedure

Never test restoration against production or shared development databases:

1. **Provision an isolated database** (e.g. `instadate_restore_verify` on local MongoDB or a dedicated Atlas/Docker container).
2. **Restore backup into the isolated DB:**
   ```bash
   mongorestore --uri="mongodb://localhost:27017/instadate_restore_verify" \
     --nsFrom="instadate.*" --nsTo="instadate_restore_verify.*" \
     --archive="backup_pre_r2_YYYYMMDD_HHMMSS.gz" --gzip --drop
   ```
3. **Verify R1 collections & indexes:**
   - Confirm `users`, `matches`, `messages`, `dates`, `sosevents`, `verificationrecords`, `discoverysessions` document counts match source.
   - Confirm zero R2 partial documents (`gamesessions`, `gameinvitations`, `aiinteractions`, `billingtransactions`, `quests`) contaminate R1 collections.
4. **Verify application boot against isolated DB** (with `MONGODB_URI` pointing to `instadate_restore_verify`):
   - `GET /health` returns `200 OK`.
   - R1 auth, profile, and discovery read paths succeed.

---

## 4. Code & Branch Recovery

- **`release-version-1`** is never force-pushed or rebased.
- **`meetnow-r2-baseline`** tag marks commit `910531e` as the immutable R1-to-R2 split point.
- If a Phase 1+ change breaks R1 functionality, create a hotfix or revert commit on `release-2-development` (never rewrite shared history).

---

## 5. Verification Status

- **Isolated Restore Drill Executed (2026-12-26):** Ran an isolated two-database backup/restore drill on `MongoMemoryServer 8.3.16` (`instadate_drill_src` → `instadate_drill_restore`) covering `users`, `matches`, `messages`, `dates`, and `sosevents`.
- **Result:** `DRILL_OK: {"users":1,"matches":1,"messages":1,"dates":1,"sosevents":1}` (exit code `0`, zero production impact).
