# Phase 11 Fix Plan

## Critical Issues (Priority 1)

### 1. Issue 11 - Offline Stop Sharing leaves compass active locally
**File**: frontend/src/app/location-share/[matchId].tsx
- Immediately disable local compass on Stop sharing press
- Retain pending revocation and retry when connectivity returns

### 2. Issue 12 - Failed consent refreshes silently ignored
**File**: frontend/src/app/location-share/[matchId].tsx
- Handle errors explicitly in the 5-second refresh interval
- Show error state, reconnection, and expiry explicitly

### 3. Issue 13 - Compass uses outdated GPS coordinates
**File**: backend/src/modules/matches/matches.service.ts, backend/src/modules/radar/radar.repository.ts
- Validate location freshness for both participants before calculating direction
- Already has 60-second threshold - ensure it is properly applied

### 4. Issue 14 - Missing bearing defaults to zero
**File**: frontend/src/app/location-share/[matchId].tsx
- Hide arrow whenever valid direction information is unavailable
- Use isBearingAvailable state correctly

### 5. Issue 15 - Compass displays distance (should be direction-only)
**Files**: backend/src/modules/matches/matches.service.ts, frontend/src/app/location-share/[matchId].tsx
- Remove distance from Compass responses and UI

### 6. Issue 16 - Missing sensor support leaves inaccurate arrow
**File**: frontend/src/app/location-share/[matchId].tsx
- Provide accessible text direction or honest unavailable state

## High Priority Issues (Priority 2)

### 7. Issue 3 - Directions: GPS/offline/maps failure recovery
**File**: frontend/src/app/directions.tsx
- Provide saved address, Copy Address, Retry and Back options

### 8. Issue 8 - Arrival: Offline recovery
**File**: frontend/src/app/arrival-status.tsx
- Preserve selected status and provide Retry without falsely showing success

### 9. Issue 10 - Sharing duration configurable via env
**Files**: backend/src/config/env.ts, backend/src/modules/matches/matches.service.ts, frontend/src/app/location-share/[matchId].tsx
- Make duration configurable through environment settings
- Display remaining time

## Tests (Priority 3)

### 10. Issue 17 - Phase 11 E2E coverage
**Files**: backend/tests/, frontend/__tests__/, frontend/e2e/
- Add backend, frontend and two-user browser tests
