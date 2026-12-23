# Release 1 verification

Record the exact commit, OS, Node version, environment, date and reviewer for each run.
Use a clean checkout and isolated test configuration. Do not reuse production credentials.
Keep tokens, location data, contact details and raw provider responses out of evidence.

## Local checks

Install both lockfiles with `npm ci` in their respective directories.
Run `npm audit`, `npm audit --omit=dev` and `npx tsc --noEmit` in each package.

* Backend — in test mode with test-only auth fixtures and no shared database or Redis,
  run `npm test`. The default runs suites serially to avoid database startup contention.
  Forced exit cannot establish clean server shutdown. Run the two standalone checks
  below without forced exit.
* Frontend — run `npx jest --runInBand` and `npx eslint src`.
* Load — run `node --import tsx tests/load/release1.mjs` from backend with both
  packages installed. It starts a disposable local MongoDB and loopback HTTP server.
  Expect 400 live requests, 20 sockets held through 200 authenticated reads,
  40 further successes and 10 rate limits, 200 pings and 240 paced reads.
  Compare p95 and p99 on the same hardware without concurrent build or test jobs.
* Distributed checks — set TEST_REDIS_URL to a dedicated empty Redis instance
  such as `redis://127.0.0.1:6379`. Run
  `node --import tsx tests/load/redis-recovery.mjs` from backend. Two workers
  share a single 240-request quota, reconnect one cache client midway, verify
  the next two requests are limited and confirm Socket.IO messages both ways.
  A missing instance is a blocker. Never point this at a shared Redis.

## Deployment evidence required before approval

| Gate | Required evidence |
| --- | --- |
| Artifact | Clean checkout, matching commit on the release branch, immutable package locks, CI pass and signed builds |
| Operations | Verify unauthenticated production ready/jobs responses contain status only. For detailed monitoring use a separate random MONITORING_TOKEN of at least 32 characters. Verify alerts and a restore drill per 03_BACKUP_AND_RECOVERY.md |
| Browser | Verify web sign-in after migration, tab-scoped storage, sign-out and recovery. Avoid persistent copies of credentials. Review origin isolation and content security policy |
| Capacity | Agree latency, throughput and error budgets. Measure representative writes, reads, socket fan-out and recovery across replicas with realistic data volumes. Capture database and Redis resource metrics and reconnect results |
| Dynamic review | Independent staging assessment report covering session controls, response headers, CORS, input handling, uploads, public links and signed callbacks. Track findings through retest |
| Access controls | Independent authorization review of account boundaries, reauthentication, payment entitlements, matches, chat, appeals and emergency actions. Record assessor and disposition |
| Devices and providers | Verify approved test accounts on signed iOS and Android builds, messaging delivery, Didit, Firebase, Cloudinary, venue lookup and payment sandbox reconciliation. Record failures, retries and duplicate prevention |

Local tests alone do not establish production capacity, external delivery, or independent security approval.

## Release changes and owner checks

1. Run the backend build, validate production secrets and run the documented
   migration and additive index procedure before enabling Apple login. Check the
   unique sparse appleId index. Older session records without a rotation marker
   require sign-in again if they were already consumed. Explicit revocations
   remain terminal. Do not roll back to a version that ignores this distinction.
2. Review the retention rules before enabling the upgraded deletion worker.
   It revisits PURGED profiles without personalDataClearedAt, clears dating
   preferences and removes both contact stores. Pending media and session work
   must finish before purge. Safety reports and block evidence remain separate.
   Verify a staging restore and legal holds before deploying this irreversible cleanup.
3. Publish public HTTPS terms, privacy policy, deletion request mechanism and
   child safety standards. Set EXPO_PUBLIC_TERMS_URL, EXPO_PUBLIC_PRIVACY_URL,
   EXPO_PUBLIC_ACCOUNT_DELETION_URL and EXPO_PUBLIC_CHILD_SAFETY_URL. Run
   `npm run validate:release` in the frontend with your build environment.
   The check validates configuration only. Test the links signed out and on
   a device, including completing an actual test-account deletion request.
4. Configure the Apple capability on com.instaDate.app, enable Apple in Firebase,
   configure private email relay for your sender and rebuild the provisioning
   profile. Use a signed iPhone to check new and returning Apple users, hidden
   email, cancellation, sign-out, OTP reauthentication, deletion and provider
   grant revocation. No Apple credentials belong in public Expo configuration.
5. Confirm the iOS App Store ID, Android package and actual store URLs. Verify
   signed builds, device permission flows, native crash reports and symbols.
   The client-error endpoint covers React rendering failures only. Confirm
   MONITORING_TOKEN integration in the monitoring runbook.
6. The GitHub verification job uses an isolated Redis service, no live provider
   secrets and no deployment. Enable required checks and run it on the candidate.
   Generate the inventory with `node scripts/dependency-notices.mjs` from the
   repository root after installing both lockfiles. Review dist/compliance
   including dependencies lacking standalone notices and platform-specific
   packages. Bundle the approved notices with the distribution.
7. Record a capacity target, staging load and failover results, independent
   security review, supported markets, approved UAT and both store review packs.
   Do not use live emergency numbers in tests.
