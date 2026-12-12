# MeetNow Release 1 — Backup & Recovery (`03_BACKUP_AND_RECOVERY.md`)

**Document ID:** `03_BACKUP_AND_RECOVERY`  
**Phase:** Phase 0 — Task 0.4  
**Backup Timestamp:** `2026-12-12 17:52:00 +05:30`  
**Backup Location:** `D:\instaDate_Backups\MeetNow_R1_Preparation_20261212_175200\`

---

## 1. Pre-Backup Git State

- **Original Branch:** `feat/core-dating-app`
- **Original Commit Hash:** `0faff3db94c0cae8c5becadaf38bf93852d5053a`
- **Working Tree Status:** Clean (`nothing to commit, working tree clean`; 0 uncommitted changes, 0 untracked files)
- **Destructive Git Commands Used:** None

---

## 2. Backup Contents

| Artifact | Path (relative to backup root) | Size / Count | Purpose |
|---|---|---|---|
| Full Git History Bundle | `instaDate_repo.bundle` | 22,289,039 bytes (22 refs) | Complete lossless Git history of all branches, tags, and refs |
| Working-Tree Source Snapshot | `working_tree_snapshot\` | 302 files | Clean snapshot of `frontend/`, `backend/`, and root config excluding generated artifacts & secrets |
| Authoritative R1 Specs | `user_stories\MeetNow_R1_Master_Screen_Flowbook.pdf`, `user_stories\MeetNow_R1_User_Stories.pdf` | 2 files | Exact copies of the Release 1 specification PDFs |
| SHA-256 Integrity Manifest | `backup_checksums.csv` | 305 file hashes | Cryptographic checksums for every file in the backup directory |

---

## 3. Exclusions

### 3.1 Excluded Generated / Dependency Directories
- `node_modules/`
- `.expo/`
- `dist/`
- `build/`
- `.git/` (preserved in `instaDate_repo.bundle` instead)
- `coverage/`
- `.gradle/`

### 3.2 Excluded Sensitive Files (Filename Only — Separate Secure Preservation Required)
The following sensitive files were **intentionally excluded** from the unencrypted working-tree snapshot and from version-controlled documentation:
- `frontend/.env`
- `backend/.env`
- `frontend/google-services.json`
- `frontend/android/app/google-services.json`
- `frontend/GoogleService-Info.plist`
- `frontend/android/app/debug.keystore`

> **Git History Tracking Note (Verified in Phase 0.1):**
> - **Tracked in Git:** `frontend/google-services.json` and `frontend/GoogleService-Info.plist` ARE tracked in Git history (`git ls-files` confirmed). Therefore, excluding them from `working_tree_snapshot\` does **NOT** exclude them from `instaDate_repo.bundle` (which preserves the full Git history). Do not treat `instaDate_repo.bundle` as secret-free.
> - **Untracked / Ignored:** `frontend/.env`, `backend/.env`, `frontend/android/app/google-services.json`, and `frontend/android/app/debug.keystore` are not tracked in Git and are not present in either `working_tree_snapshot\` or `instaDate_repo.bundle`.
> - **Action Required:** Store `instaDate_repo.bundle` in a secure local location, and back up untracked `.env`/keystore files separately in an encrypted secrets vault.

---

## 4. Integrity Verification Results

1. **Git Bundle Verification:**
   - Command: `git bundle verify "D:\instaDate_Backups\MeetNow_R1_Preparation_20261212_175200\instaDate_repo.bundle"`
   - Result: `instaDate_repo.bundle is okay` — `The bundle records a complete history.` (22 refs verified).
2. **Isolated Restoration Test:**
   - Command: `git clone "D:\instaDate_Backups\MeetNow_R1_Preparation_20261212_175200\instaDate_repo.bundle" "D:\instaDate_Backups\verify_restore_temp"`
   - Result: Cloned cleanly; `git rev-parse HEAD` returned `0faff3db94c0cae8c5becadaf38bf93852d5053a` (exact match). Temporary clone directory was removed after verification.
3. **Checksum Manifest:**
   - `backup_checksums.csv` generated with SHA-256 hashes for all 305 backed-up files.

---

## 5. Restoration Instructions

### Restore Full Git Repository from Bundle
```powershell
git clone "D:\instaDate_Backups\MeetNow_R1_Preparation_20261212_175200\instaDate_repo.bundle" "D:\instaDate_Restored"
Set-Location "D:\instaDate_Restored"
git checkout feat/core-dating-app
```

### Re-install Dependencies & Restore Secrets
1. Restore `frontend/.env`, `backend/.env`, `google-services.json`, `GoogleService-Info.plist`, and `debug.keystore` from your secure secrets vault.
2. Run `npm ci` in `frontend/` and `backend/`.

---

## 6. Limitations

- `node_modules` and `dist` must be rebuilt via `npm ci` / `npm run build` upon restoration.
- Sensitive `.env` and Firebase/Android signing files are excluded from this backup by security policy and must be preserved separately.
