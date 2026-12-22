const LOCAL_SEED_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);
const SAFE_DEV_DB_NAME_RE =
  /^(?:(?:meetnow|instadate)[_-](?:dev|test|local)(?:[_-][a-z0-9]+)*|(?:dev|test|local)[_-](?:meetnow|instadate)(?:[_-][a-z0-9]+)*)$/i;

export function assertSafeSeedDatabaseTarget(
  scriptName: string,
  rawUri: string | undefined = process.env.MONGODB_URI,
  nodeEnv: string | undefined = process.env.NODE_ENV
): void {
  if (nodeEnv === 'production') {
    throw new Error(`Refusing to run ${scriptName} in NODE_ENV=production`);
  }

  const trimmed = rawUri?.trim() ?? '';
  if (!trimmed) {
    throw new Error(`Refusing to run ${scriptName}: MONGODB_URI is not configured`);
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Refusing to run ${scriptName}: invalid MONGODB_URI`);
  }

  if (parsed.protocol !== 'mongodb:' && parsed.protocol !== 'mongodb+srv:') {
    throw new Error(`Refusing to run ${scriptName}: unsupported MONGODB_URI protocol`);
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const dbName = parsed.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
  const isApprovedDevDbName =
    Boolean(dbName) && SAFE_DEV_DB_NAME_RE.test(dbName) && !/prod/i.test(dbName);

  if (parsed.protocol === 'mongodb+srv:') {
    if (!isApprovedDevDbName || /prod/i.test(host)) {
      throw new Error(
        `Refusing to run ${scriptName} against remote SRV database "${dbName || '<default>'}"`
      );
    }
    return;
  }

  if (!LOCAL_SEED_HOSTS.has(host)) {
    throw new Error(
      `Refusing to run ${scriptName}: host "${host}" is not a local development host`
    );
  }

  if (!isApprovedDevDbName) {
    throw new Error(
      `Refusing to run ${scriptName}: database "${dbName || '<default>'}" is not an explicitly approved dev/test/local database`
    );
  }
}
