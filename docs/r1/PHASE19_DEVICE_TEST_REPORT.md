# Phase 19 — Physical Android & iOS Device Certification Report

**Release:** MeetNow Release 1 (`codex/r1-backend-consolidation`)  
**Execution Status:** **PENDING_PHYSICAL_DEVICES** (No physical iOS or Android hardware attached to this headless Windows workspace)

> [!IMPORTANT]
> Physical-device hardware capabilities cannot be substituted by headless web or Jest runs. Every row below must be executed and signed off on real Android and iOS devices prior to production release tag `meetnow-r1-release`.

## Device Test Matrix

| Area | Story IDs | Hardware Scenario | Android (Physical) | iOS (Physical) | Notes |
|---|---|---|---|---|---|
| Precise GPS & 3 km Radar Gate | `1.021`, `1.022`, `1.023`, `1.028` | Grant/deny/revoke precise vs approximate location; verify 3 km radius & stale-GPS block | `PENDING` | `PENDING` | Web E2E mocked/emulated geolocation verified; native OS settings deep-link requires physical device |
| Camera Permission & Live Selfie | `1.013`, `1.014`, `1.017` | Camera OS permission prompt, denial -> Open Settings recovery, live liveness capture | `PENDING` | `PENDING` | Requires physical camera + live Didit workflow credentials |
| Push Notifications & Quiet Hours | `1.053`, `1.078` | Foreground/background push delivery, 20-minute Date Mode check-in reminder, Quiet Hours suppression | `PENDING` | `PENDING` | Requires APNs/FCM + Expo push token on physical device |
| Offline SOS SMS & Emergency Dialler | `1.059`, `1.060` | Hold SOS 2.5s while offline, native SMS composer prefill to confirmed contacts, `tel:` regional emergency dialler | `PENDING` | `PENDING` | Native `expo-sms` & `Linking.openURL('tel:...')` require physical telephony/SMS |
| Background Operations & App Restart | `1.007`, `1.051`, `1.052`, `1.088` | Background -> foreground resume during Date Mode, Compass revocation retry, SecureStore draft isolation & logout cleanup | `PENDING` | `PENDING` | Native `SecureStore` durability verified in `localCacheCleanup.test.ts`; physical app kill/relaunch pending |
| Mandatory Update & Store Links | `1.090` | Outdated native app version prompt and Play Store / App Store deep-link launch | `PENDING` | `PENDING` | API policy verified in `phase17HelpRecovery.test.ts`; store deep-link requires device |
