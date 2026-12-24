import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../../../');

const bumpType = (process.argv[2] || 'patch').toLowerCase();
const noteArg = process.argv.slice(3).join(' ').trim();

if (!['major', 'minor', 'patch'].includes(bumpType)) {
  console.error('Gunakan: node src/scripts/bumpVersion.js [major|minor|patch] "Catatan update opsional"');
  process.exit(1);
}

const versionFile = path.join(REPO_ROOT, 'version.json');
const versionData = JSON.parse(fs.readFileSync(versionFile, 'utf8'));
const [maj, min, pat] = String(versionData.version || '4.0.0').split('.').map(Number);

let nextVersion = `${maj}.${min}.${pat + 1}`;
if (bumpType === 'minor') nextVersion = `${maj}.${min + 1}.0`;
if (bumpType === 'major') nextVersion = `${maj + 1}.0.0`;

const today = new Date().toISOString().slice(0, 10);
versionData.version = nextVersion;
versionData.releasedAt = today;
versionData.changelog = Array.isArray(versionData.changelog) ? versionData.changelog : [];
versionData.changelog.unshift({
  version: nextVersion,
  date: today,
  codename: versionData.codename || 'Update',
  highlights: [noteArg || `Pembaruan otomatis BugScoutWeb ke v${nextVersion}.`],
});

fs.writeFileSync(versionFile, `${JSON.stringify(versionData, null, 2)}\n`, 'utf8');

const pkgFiles = [
  path.join(REPO_ROOT, 'backend', 'package.json'),
  path.join(REPO_ROOT, 'frontend', 'package.json'),
  path.join(REPO_ROOT, 'worker', 'package.json'),
];

for (const file of pkgFiles) {
  if (!fs.existsSync(file)) continue;
  const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
  pkg.version = nextVersion;
  fs.writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
}

console.log(`✅ Versi BugScoutWeb berhasil dinaikkan ke v${nextVersion} (${today})`);
