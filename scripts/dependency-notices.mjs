// Run after npm ci in both packages. Preserve the installed license text separately
// from the complete, cross-platform lockfile inventory.
import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = resolve(root, 'dist', 'compliance');
mkdirSync(out, { recursive: true });
const inventory = [];
const notices = [];
for (const pkg of ['backend', 'frontend']) {
  const dir = join(root, pkg);
  const { packages } = JSON.parse(readFileSync(join(dir, 'package-lock.json'), 'utf8'));
  if (!existsSync(join(dir, 'node_modules'))) throw new Error('Install ' + pkg + ' first');
  for (const [path, entry] of Object.entries(packages)) {
    if (!path) continue;
    const folder = join(dir, path);
    const manifest = join(folder, 'package.json');
    const installed = existsSync(manifest);
    const metadata = installed ? JSON.parse(readFileSync(manifest, 'utf8')) : {};
    const name = metadata.name || path.split('node_modules/').at(-1);
    const license = entry.license || metadata.license ||
      metadata.licenses?.map(l => l.type).join(' OR ') || 'REVIEW';
    const files = installed ? readdirSync(folder, { withFileTypes: true })
      .filter(f => f.isFile() && /^(licen[cs]e|notice|copying)([._-]|$)/i.test(f.name))
      .map(f => f.name).sort() : [];
    inventory.push({ pkg, path, name, version: entry.version, dev: Boolean(entry.dev),
      installed, license, files });
    if (!entry.dev && installed) {
      if (metadata.version !== entry.version) throw new Error('Install locked version of ' + name);
      if (license === 'REVIEW') process.exitCode = 1;
      notices.push([pkg + ' / ' + name + '@' + entry.version + ' / ' + license,
        ...files.map(file => readFileSync(join(folder, file), 'utf8'))].join('\n'));
    }
  }
}
writeFileSync(join(out, 'inventory.json'), JSON.stringify(inventory, null, 2));
writeFileSync(join(out, 'THIRD_PARTY_NOTICES.txt'), notices.join('\n\n'));
console.log('Lock entries', inventory.length, 'unresolved', inventory.filter(x => x.license === 'REVIEW').length,
  'installed production entries without standalone notices',
  inventory.filter(x => x.installed && !x.dev && !x.files.length).length);
