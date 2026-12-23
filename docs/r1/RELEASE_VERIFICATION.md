# Release 1 verification

Record the exact commit, OS, Node version, environment, date and reviewer for each run.
Use a clean checkout and isolated test configuration. Do not reuse production credentials.
Keep tokens, location data, contact details and raw provider responses out of evidence.

## Local checks

Install both lockfiles with `npm ci` in their respective directories.
Run `npm audit`, `npm audit --omit=dev` and `npx tsc --noEmit` in each package.

* Backend — in test mode with test-only auth fixtures and no shared database or Redis,
  run `node --import tsx --test --test-concurrency=4 --test-force-exit tests/**/*.test.ts`.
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
