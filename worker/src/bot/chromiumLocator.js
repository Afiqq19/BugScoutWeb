import fs from 'node:fs';
import path from 'node:path';

/**
 * Mencari path binary Chromium Playwright secara otomatis:
 * 1. Memakai path bawaan Playwright (chromium.executablePath()) jika ada.
 * 2. Fallback memindai /ms-playwright (Docker image Playwright resmi) atau binary Chromium sistem
 *    agar tetap 100% jalan meski versi minor Playwright npm berbeda dengan tag image Docker.
 */
export function resolveChromiumExecutablePath(playwrightChromium) {
  try {
    const defaultPath = playwrightChromium?.executablePath?.();
    if (defaultPath && fs.existsSync(defaultPath)) {
      return defaultPath;
    }
  } catch {
    // lanjut ke fallback scan
  }

  const browserRoots = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    '/ms-playwright',
    '/root/.cache/ms-playwright',
  ].filter(Boolean);

  for (const rootDir of browserRoots) {
    try {
      if (!fs.existsSync(rootDir)) continue;
      const entries = fs.readdirSync(rootDir).sort().reverse();

      // Prioritas 1: chromium-* (full Chromium)
      for (const entry of entries) {
        if (!/^chromium-\d+/i.test(entry)) continue;
        const candidates = [
          path.join(rootDir, entry, 'chrome-linux', 'chrome'),
          path.join(rootDir, entry, 'chrome-linux64', 'chrome'),
          path.join(rootDir, entry, 'chrome-win', 'chrome.exe'),
          path.join(rootDir, entry, 'chrome-win64', 'chrome.exe'),
        ];
        for (const bin of candidates) {
          if (fs.existsSync(bin)) return bin;
        }
      }

      // Prioritas 2: chromium_headless_shell-*
      for (const entry of entries) {
        if (!/^chromium_headless_shell-\d+/i.test(entry)) continue;
        const candidates = [
          path.join(rootDir, entry, 'chrome-linux', 'headless_shell'),
          path.join(rootDir, entry, 'chrome-linux64', 'headless_shell'),
          path.join(rootDir, entry, 'chrome-win', 'headless_shell.exe'),
        ];
        for (const bin of candidates) {
          if (fs.existsSync(bin)) return bin;
        }
      }
    } catch {
      // lanjut ke root berikutnya
    }
  }

  const systemBins = [
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
  ];
  for (const bin of systemBins) {
    if (fs.existsSync(bin)) return bin;
  }

  return null;
}
