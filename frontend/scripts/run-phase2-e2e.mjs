import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, '..');
const backendRoot = path.resolve(frontendRoot, '../backend');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
};

function createWebServer(webRoot) {
  const server = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    let filePath = path.join(webRoot, urlPath === '/' ? 'index.html' : urlPath);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      const htmlCandidate = `${filePath}.html`;
      filePath = fs.existsSync(htmlCandidate)
        ? htmlCandidate
        : path.join(webRoot, 'index.html');
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port, url: `http://127.0.0.1:${addr.port}` });
    });
    server.on('error', reject);
  });
}

async function startBackendBootstrap(corsOrigins, mailboxDir) {
  return new Promise((resolve, reject) => {
    const proc = spawn(
      process.platform === 'win32' ? 'npx.cmd' : 'npx',
      ['tsx', 'tests/support/e2eServerBootstrap.ts'],
      {
        cwd: backendRoot,
        stdio: ['pipe', 'pipe', 'pipe'],
        shell: process.platform === 'win32',
        env: {
          ...process.env,
          NODE_ENV: 'test',
          E2E_API_PORT: '0',
          E2E_CORS_ORIGINS: corsOrigins,
          E2E_MAILBOX_DIR: mailboxDir,
        },
      }
    );

    let resolved = false;
    let buffer = '';
    const timer = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        try {
          proc.kill();
        } catch {
          // ignore
        }
        reject(new Error('Backend E2E bootstrap timed out after 30s'));
      }
    }, 30_000);

    proc.stdout?.on('data', (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (line.startsWith('E2E_READY:')) {
          clearTimeout(timer);
          if (!resolved) {
            resolved = true;
            try {
              const info = JSON.parse(line.slice('E2E_READY:'.length));
              resolve({ proc, info });
            } catch (err) {
              reject(err);
            }
          }
        } else if (line.trim()) {
          console.log(`[BACKEND] ${line.trim()}`);
        }
      }
    });

    proc.stderr?.on('data', (chunk) => {
      const text = chunk.toString().trim();
      if (text) console.log(`[BACKEND STDERR] ${text}`);
    });

    proc.on('exit', (code) => {
      clearTimeout(timer);
      if (!resolved) {
        resolved = true;
        reject(new Error(`Backend E2E bootstrap exited prematurely with code ${code}`));
      }
    });
  });
}

function buildExpoWeb(webRoot, apiUrl) {
  console.log(`[E2E] Exporting Expo web build to ${webRoot} with API ${apiUrl}...`);
  const result = spawnSync(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['expo', 'export', '--platform', 'web', '--output-dir', webRoot],
    {
      cwd: frontendRoot,
      stdio: 'inherit',
      shell: process.platform === 'win32',
      env: {
        ...process.env,
        // Test the unavailable-provider path independently of developer Firebase credentials.
        EXPO_NO_DOTENV: '1',
        EXPO_PUBLIC_FIREBASE_API_KEY: '',
        EXPO_PUBLIC_FIREBASE_APP_ID: '',
        EXPO_PUBLIC_FIREBASE_PROJECT_ID: '',
        EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: '',
        EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: '',
        EXPO_PUBLIC_ISOLATED_E2E: '1',
        EXPO_PUBLIC_API_URL: apiUrl,
        EXPO_NO_TELEMETRY: '1',
      },
    }
  );
  if (result.status !== 0) {
    throw new Error(`Expo web export failed with status ${result.status}`);
  }
}

async function stopBackendProcess(proc) {
  if (!proc || proc.exitCode !== null) return;
  try {
    proc.stdin?.end();
  } catch {
    // ignore
  }
  await new Promise((resolve) => {
    const force = setTimeout(() => {
      try {
        if (process.platform === 'win32' && proc.pid) {
          spawnSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
        } else {
          proc.kill('SIGKILL');
        }
      } catch {
        // ignore
      }
      resolve();
    }, 5_000);
    proc.once('exit', () => {
      clearTimeout(force);
      resolve();
    });
  });
}

async function main() {
  const tempWebRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'meetnow-e2e-web-'));
  const tempPlaywrightOut = fs.mkdtempSync(path.join(os.tmpdir(), 'meetnow-e2e-out-'));
  const mailboxDir = fs.mkdtempSync(path.join(os.tmpdir(), 'meetnow-e2e-mail-'));
  let webServer = null;
  let backendProc = null;
  let exitCode = 1;

  try {
    // 1. Start temporary SPA server on an ephemeral loopback port so we know the exact CORS origin
    const webInfo = await createWebServer(tempWebRoot);
    webServer = webInfo.server;
    const corsOrigins = `${webInfo.url},http://localhost:${webInfo.port}`;

    // 2. Start isolated backend + MongoMemoryServer + Socket.IO
    console.log('[E2E] Starting isolated backend bootstrap...');
    const backend = await startBackendBootstrap(corsOrigins, mailboxDir);
    backendProc = backend.proc;
    const { apiUrl, mongoUri, localBinary } = backend.info;
    console.log(`[E2E] Backend ready at ${apiUrl} (localBinary=${localBinary})`);

    // 3. Verify /health/ready reports database=connected
    const readyRes = await fetch(`${apiUrl}/health/ready`);
    const readyJson = await readyRes.json();
    if (!readyRes.ok || readyJson?.dependencies?.database !== 'connected') {
      throw new Error(`Backend /health/ready check failed: ${JSON.stringify(readyJson)}`);
    }
    console.log(`[E2E] Verified /health/ready database=${readyJson.dependencies.database}`);

    // 4. Export Expo web pointing to the isolated backend URL
    buildExpoWeb(tempWebRoot, apiUrl);

    // 5. Run Playwright Chrome asynchronously so the in-process static webServer stays responsive!
    const extraArgs = process.argv.slice(2);
    console.log(`[E2E] Running Playwright Chrome tests from ${webInfo.url}...`);
    exitCode = await new Promise((resolve) => {
      const pwProc = spawn(
        process.platform === 'win32' ? 'npx.cmd' : 'npx',
        ['playwright', 'test', '--config', 'playwright.config.ts', '--output', tempPlaywrightOut, ...extraArgs],
        {
          cwd: frontendRoot,
          stdio: 'inherit',
          shell: process.platform === 'win32',
          env: {
            ...process.env,
            E2E_BASE_URL: webInfo.url,
            E2E_API_URL: apiUrl,
            E2E_MONGO_URI: mongoUri,
            E2E_MAILBOX_DIR: mailboxDir,
          },
        }
      );
      pwProc.on('exit', (code) => resolve(code ?? 1));
      pwProc.on('error', () => resolve(1));
    });
  } finally {
    console.log('[E2E] Cleaning up servers and temporary build directories...');
    if (webServer) {
      await new Promise((resolve) => webServer.close(() => resolve()));
    }
    await stopBackendProcess(backendProc);
    fs.rmSync(mailboxDir, { recursive: true, force: true });
    try {
      fs.rmSync(tempWebRoot, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }
    if (exitCode === 0) {
      try {
        fs.rmSync(tempPlaywrightOut, { recursive: true, force: true });
      } catch {
        // ignore cleanup error
      }
    } else {
      console.log(`[E2E] Preserved sanitized failure artifacts in ${tempPlaywrightOut}`);
    }
  }

  process.exit(exitCode);
}

main().catch((err) => {
  console.error(`[E2E_ERROR] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
