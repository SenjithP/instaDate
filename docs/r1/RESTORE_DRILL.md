# Release 1 backup and restore

## Repeat the isolated drill

Run `node --import tsx restore-drill.mjs` from the backend folder with development dependencies installed and MongoDB Database Tools on PATH or in MONGO_TOOLS_BIN. The script uses two temporary local databases. It writes no application database, never reads MONGODB_URI, and removes the archive after the run. It checks BSON documents and index definitions, including revocation, pending work, uniqueness and TTL metadata. A nonzero exit means the drill failed.

## Production release gate

The isolated drill imports Release 1 model definitions. It compares typed records
for date plans, shared links and challenges, and BSON markers and index definitions
for the other registered collections. It does not copy real customer records,
prove consistency across services or restore media. Check the printed collection
list against the deployment before relying on it.

1. Record the deployment, database version, recovery owner, approved maximum data loss and recovery time. Verify encrypted snapshots, point-in-time recovery, retention, off-site access controls and failure alerts in the hosting console. Keep credentials in a secret manager.
2. Restore a recent snapshot to an isolated cluster with matching compatibility settings. Disable all app workers, provider deliveries and outgoing network access there. Never restore over the source. Check the snapshot time, restore logs and elapsed time against the approved objectives.
3. Compare source-at-snapshot collection counts and indexes, accounting for TTL expiry. Check uniqueness constraints, plan versions, revocations, pending operations, block relationships, deleted accounts and references to externally stored media. Run read-only health and consistency checks. Do not export personal records into the evidence report.
4. Before any cutover, freeze writes and reconcile changes since the restore point. Invalidate restored sessions and outstanding codes, reapply privacy deletions, blocks and link revocations, clear stale caches and check pending deliveries for duplicates. Rehearse rollback to the previous cluster. Require operator authorization before switching traffic.
5. Record the timestamp, restore point, recovery duration, discrepancies, corrective actions and sign-off. Destroy the isolated production-data copy under the retention policy. Repeat after schema or storage changes.

The local exercise cannot validate the production snapshot policy, actual recovery time, external media or provider configuration.
