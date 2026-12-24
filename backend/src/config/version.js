import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const VERSION_FILE = path.resolve(__dirname, '../../../version.json');
const REPO_ROOT = path.resolve(__dirname, '../../../');

let cachedCommit = null;

function readShortGitCommit() {
  if (cachedCommit !== null) return cachedCommit;
  try {
    cachedCommit = execSync('git rev-parse --short HEAD', {
      cwd: REPO_ROOT,
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 2000,
    })
      .toString()
      .trim();
  } catch {
    cachedCommit = '';
  }
  return cachedCommit;
}

/**
 * Membaca informasi versi terbaru BugScoutWeb dari version.json secara dinamis
 * agar setiap update otomatis mencerminkan versi & changelog terbaru.
 */
export function getAppVersionInfo({ fresh = false } = {}) {
  if (fresh) cachedCommit = null;

  let data = {
    version: '4.0.0',
    codename: 'Sentinel Vision',
    engine: 'BugScout Engine v4.0 + Playwright Bug Hunter v4',
    releasedAt: new Date().toISOString().slice(0, 10),
    changelog: [],
  };

  try {
    if (fs.existsSync(VERSION_FILE)) {
      const raw = fs.readFileSync(VERSION_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      data = { ...data, ...parsed };
    }
  } catch {
    // fallback ke default jika file tidak terbaca
  }

  return {
    version: data.version,
    tag: `v${data.version}`,
    codename: data.codename,
    engine: data.engine,
    releasedAt: data.releasedAt,
    commit: readShortGitCommit() || 'live',
    changelog: Array.isArray(data.changelog) ? data.changelog : [],
  };
}
