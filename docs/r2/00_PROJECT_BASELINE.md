# Release 2 — Project Baseline

**Date:** 2026-12-26  
**Branch:** `release-2-development`  
**Base Commit (Release 1):** `910531e` (`origin/release-version-1`)  
**Baseline Tag:** `meetnow-r2-baseline` → `910531e`  

---

## 1. Baseline Purpose

This document establishes the recoverable Phase 0 baseline for **Release 2 (Entertainment & AI)** before Phase 1 implementation begins. All Release 1 production code, configurations, and branding (`PurpleFlag`) from commit `910531e` are preserved intact on `release-version-1`.

---

## 2. Repository & Branch Snapshot

| Item | Value |
|---|---|
| Repository | `D:\instaDate` (`https://github.com/SenjithP/instaDate.git`) |
| Release 1 Branch (Preserved) | `release-version-1` (`910531e`) |
| Release 2 Branch | `release-2-development` (branched from `910531e`) |
| R2 Baseline Tag | `meetnow-r2-baseline` (pointing to `910531e`) |
| Backend Source Files (Total) | 187 files (`158` R1 + `29` initial R2 module files) |
| Frontend Source Files (Total) | 213 files (all R1) |

---

## 3. Authoritative Requirement Sources

| Document | Location | Scope |
|---|---|---|
| Revised User Stories | `docs/r2/requirements/MeetNow_R2_User_Stories.pdf` | 81 screen stories (51 pages) |
| Revised Master Screen Flowbook | `docs/r2/requirements/MeetNow_R2_Master_Screen_Flowbook.pdf` | 81 screen wireframes, 24 journeys (27 pages) |

---

## 4. Initial Uncommitted R2 Work Present at Audit

At Phase 0 audit start, the working tree on `release-2-development` contained:
- `M backend/src/routes/index.ts` (mounts `/games`, `/ai`, `/billing`, `/quests` at lines 57–60)
- `backend/src/modules/ai/` (7 files)
- `backend/src/modules/billing/` (6 files)
- `backend/src/modules/games/` (10 files)
- `backend/src/modules/quests/` (6 files)

These 29 new files + 1 modified routing file are audited in `02_GAP_ANALYSIS.md` and `04_GIT_STRATEGY.md` and preserved under version control as the Phase 0 starting point.

---

## 5. Non-Negotiable Inherited R1 Invariants

1. **Discovery Radius:** New-person discovery remains strictly within **3 km**.
2. **Adults Only:** 18+ age verification and photo verification remain mandatory.
3. **Free Core Safety:** SOS, trusted contacts, reporting, blocking, and safety reminders remain free.
4. **Optional R2 Layers:** Games, AI twin/coach, and quests are strictly optional; users can always return to standard chat and dating.
5. **No Real Payments in R2:** Membership/billing screens (`2.033–2.035`) are **sandbox-only** in Release 2.
6. **Existing Matches:** Existing connections may communicate and play remotely.
