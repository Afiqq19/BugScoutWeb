import fs from 'node:fs/promises';
import path from 'node:path';

const OSV_BATCH_URL = 'https://api.osv.dev/v1/querybatch';
const OSV_VULN_URL = 'https://api.osv.dev/v1/vulns';

function cleanSemverVersion(raw) {
  const s = String(raw || '').trim();
  if (!s || /^(?:file:|git|https?:|workspace:|\*|latest|dev-)/i.test(s)) return null;
  const match = s.match(/(\d+\.\d+(?:\.\d+)?(?:-[0-9A-Za-z.-]+)?)/);
  if (!match) return null;
  const parts = match[1].split('.');
  return parts.length === 2 ? `${parts[0]}.${parts[1]}.0` : match[1];
}

function mapOsvSeverity(vuln) {
  const dbSev = String(vuln?.database_specific?.severity || '').toLowerCase();
  if (dbSev === 'critical') return 'critical';
  if (dbSev === 'high') return 'high';
  if (dbSev === 'moderate' || dbSev === 'medium') return 'medium';
  if (dbSev === 'low') return 'low';

  // Fallback dari CVSS score jika tersedia
  const sevArr = Array.isArray(vuln?.severity) ? vuln.severity : [];
  for (const s of sevArr) {
    const scoreNum = parseFloat(String(s?.score || ''));
    if (!Number.isNaN(scoreNum)) {
      if (scoreNum >= 9.0) return 'critical';
      if (scoreNum >= 7.0) return 'high';
      if (scoreNum >= 4.0) return 'medium';
      return 'low';
    }
  }
  return 'medium';
}

function parseSemverTuple(ver) {
  const m = String(ver || '').match(/(\d+)\.(\d+)(?:\.(\d+))?/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3] || 0)];
}

function compareSemverTuples(a, b) {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

/**
 * Ambil versi aman terdekat yang LEBIH TINGGI dari versi terpasang (ANTI-DOWNGRADE!).
 * Prioritaskan branch major yang sama (mis. 13.22.0 -> 13.23.0, bukan turun ke 12.68.0).
 */
function extractFixedVersion(vuln, pkgName, installedVersion = '') {
  const affected = Array.isArray(vuln?.affected) ? vuln.affected : [];
  const candidates = [];

  for (const aff of affected) {
    if (aff?.package?.name && aff.package.name.toLowerCase() !== pkgName.toLowerCase()) continue;
    const ranges = Array.isArray(aff?.ranges) ? aff.ranges : [];
    for (const r of ranges) {
      const events = Array.isArray(r?.events) ? r.events : [];
      for (const ev of events) {
        if (ev?.fixed) {
          const raw = String(ev.fixed);
          const tuple = parseSemverTuple(raw);
          if (tuple) candidates.push({ raw, tuple });
        }
      }
    }
  }

  if (!candidates.length) return null;

  const instTuple = parseSemverTuple(installedVersion);
  if (!instTuple) {
    candidates.sort((a, b) => compareSemverTuples(a.tuple, b.tuple));
    return candidates[candidates.length - 1].raw;
  }

  // Filter hanya versi yang benar-benar LEBIH BARU dari versi yang terpasang (anti-downgrade)
  const upgrades = candidates.filter((c) => compareSemverTuples(c.tuple, instTuple) > 0);
  if (!upgrades.length) return null;

  const sameMajor = upgrades.filter((c) => c.tuple[0] === instTuple[0]);
  const pool = sameMajor.length ? sameMajor : upgrades;
  pool.sort((a, b) => compareSemverTuples(a.tuple, b.tuple));
  return pool[0].raw;
}

/**
 * Mengumpulkan daftar paket npm & Composer/Packagist dari root proyek & subfolder level-1
 * (misal backend/, frontend/, worker/, mss-backend/).
 */
export async function extractDependenciesFromDirectory(rootDir) {
  const packagesMap = new Map();

  const addPkg = (ecosystem, name, rawVersion, manifestRel) => {
    if (!name || name === 'php' || name.startsWith('ext-') || name.startsWith('lib-')) return;
    const version = cleanSemverVersion(rawVersion);
    if (!version) return;
    const key = `${ecosystem}::${name.toLowerCase()}`;
    if (!packagesMap.has(key)) {
      packagesMap.set(key, { ecosystem, name, version, manifest: manifestRel });
    }
  };

  const inspectDir = async (dirPath, relPrefix = '') => {
    // 1. Composer (prioritaskan composer.lock untuk versi terpasang persis)
    const composerLockPath = path.join(dirPath, 'composer.lock');
    const composerJsonPath = path.join(dirPath, 'composer.json');
    let readComposerLock = false;
    try {
      const raw = await fs.readFile(composerLockPath, 'utf8');
      const lock = JSON.parse(raw);
      const pkgs = [...(lock.packages || []), ...(lock['packages-dev'] || [])];
      for (const p of pkgs) {
        addPkg('Packagist', p.name, p.version, `${relPrefix}composer.lock`);
      }
      readComposerLock = pkgs.length > 0;
    } catch {
      // fallback ke composer.json
    }
    if (!readComposerLock) {
      try {
        const raw = await fs.readFile(composerJsonPath, 'utf8');
        const cj = JSON.parse(raw);
        for (const [name, ver] of Object.entries(cj.require || {})) {
          addPkg('Packagist', name, ver, `${relPrefix}composer.json`);
        }
      } catch {
        // tidak ada composer.json
      }
    }

    // 2. npm (prioritaskan package.json direct deps; cocokan exact version dari package-lock.json jika ada)
    const pkgJsonPath = path.join(dirPath, 'package.json');
    const pkgLockPath = path.join(dirPath, 'package-lock.json');
    try {
      const rawPkg = await fs.readFile(pkgJsonPath, 'utf8');
      const pj = JSON.parse(rawPkg);
      let lockPkgs = null;
      try {
        const rawLock = await fs.readFile(pkgLockPath, 'utf8');
        lockPkgs = JSON.parse(rawLock)?.packages || null;
      } catch {
        lockPkgs = null;
      }

      const allDeps = { ...(pj.dependencies || {}), ...(pj.devDependencies || {}) };
      for (const [name, ver] of Object.entries(allDeps)) {
        const exactLocked = lockPkgs?.[`node_modules/${name}`]?.version;
        addPkg('npm', name, exactLocked || ver, `${relPrefix}package.json`);
      }
    } catch {
      // tidak ada package.json
    }
  };

  await inspectDir(rootDir, '');

  // Cek subfolder tingkat 1 (contoh: backend/, frontend/, worker/, mss-backend/)
  try {
    const entries = await fs.readdir(rootDir, { withFileTypes: true });
    for (const entry of entries) {
      if (
        !entry.isDirectory() ||
        ['node_modules', '.git', 'vendor', 'dist', 'build', 'storage'].includes(entry.name)
      ) {
        continue;
      }
      await inspectDir(path.join(rootDir, entry.name), `${entry.name}/`);
    }
  } catch {
    // ignore
  }

  return Array.from(packagesMap.values()).slice(0, 120);
}

/**
 * Memeriksa daftar paket ke database CVE resmi Google OSV.dev (100% gratis tanpa API key).
 */
export async function checkDependenciesWithOsv(dependencies = []) {
  const cleanDeps = dependencies
    .filter((d) => d?.name && d?.ecosystem && d?.version)
    .map((d) => ({
      ecosystem: d.ecosystem === 'Packagist' ? 'Packagist' : 'npm',
      name: String(d.name).trim(),
      version: cleanSemverVersion(d.version) || String(d.version).trim(),
      manifest: String(d.manifest || (d.ecosystem === 'Packagist' ? 'composer.json' : 'package.json')),
    }))
    .slice(0, 120);

  if (!cleanDeps.length) {
    return { checkedCount: 0, vulnerabilities: [], source: 'osv.dev' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);

  try {
    const batchRes = await fetch(OSV_BATCH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        queries: cleanDeps.map((d) => ({
          package: { name: d.name, ecosystem: d.ecosystem },
          version: d.version,
        })),
      }),
      signal: controller.signal,
    });

    if (!batchRes.ok) {
      return {
        checkedCount: cleanDeps.length,
        vulnerabilities: [],
        source: 'osv.dev',
        warning: `OSV.dev merespons HTTP ${batchRes.status}`,
      };
    }

    const batchJson = await batchRes.json();
    const results = Array.isArray(batchJson?.results) ? batchJson.results : [];

    // Kumpulkan maksimal 18 temuan CVE unik agar detail fetch tetap cepat (< 2 detik)
    const rawHits = [];
    const seenIds = new Set();

    for (let i = 0; i < results.length; i += 1) {
      const vulns = results[i]?.vulns;
      if (!Array.isArray(vulns) || !vulns.length) continue;
      const dep = cleanDeps[i];
      for (const v of vulns.slice(0, 2)) {
        if (!v?.id || seenIds.has(`${dep.name}::${v.id}`)) continue;
        seenIds.add(`${dep.name}::${v.id}`);
        rawHits.push({ dep, vulnId: v.id });
        if (rawHits.length >= 18) break;
      }
      if (rawHits.length >= 18) break;
    }

    if (!rawHits.length) {
      return { checkedCount: cleanDeps.length, vulnerabilities: [], source: 'osv.dev' };
    }

    // Ambil detail CVE secara paralel
    const detailed = await Promise.all(
      rawHits.map(async ({ dep, vulnId }) => {
        try {
          const detailRes = await fetch(`${OSV_VULN_URL}/${encodeURIComponent(vulnId)}`, {
            signal: controller.signal,
          });
          if (!detailRes.ok) return null;
          const v = await detailRes.json();
          const cveAlias = (v.aliases || []).find((a) => /^CVE-/i.test(a)) || vulnId;
          const severity = mapOsvSeverity(v);
          const fixedVersion = extractFixedVersion(v, dep.name, dep.version);
          const refUrl =
            (v.references || []).find((r) => r.type === 'ADVISORY')?.url ||
            `https://osv.dev/vulnerability/${vulnId}`;

          const updateCommand =
            dep.ecosystem === 'Packagist'
              ? fixedVersion
                ? `composer require ${dep.name}:^${fixedVersion}`
                : `composer update ${dep.name}`
              : fixedVersion
              ? `npm install ${dep.name}@^${fixedVersion}`
              : `npm update ${dep.name}`;

          return {
            id: vulnId,
            cve_id: cveAlias,
            ecosystem: dep.ecosystem,
            package_name: dep.name,
            installed_version: dep.version,
            fixed_version: fixedVersion,
            manifest: dep.manifest,
            severity,
            summary: String(v.summary || v.details || `Kerentanan keamanan pada ${dep.name}`).slice(
              0,
              260
            ),
            reference_url: refUrl,
            update_command: updateCommand,
          };
        } catch {
          return null;
        }
      })
    );

    const sevOrder = { critical: 0, high: 1, medium: 2, low: 3 };
    const vulnerabilities = detailed
      .filter(Boolean)
      .sort((a, b) => (sevOrder[a.severity] ?? 3) - (sevOrder[b.severity] ?? 3));

    return {
      checkedCount: cleanDeps.length,
      vulnerabilities,
      source: 'osv.dev',
    };
  } catch (err) {
    return {
      checkedCount: cleanDeps.length,
      vulnerabilities: [],
      source: 'osv.dev',
      warning: `Pemeriksaan CVE online dilewati (${err.message}).`,
    };
  } finally {
    clearTimeout(timer);
  }
}
