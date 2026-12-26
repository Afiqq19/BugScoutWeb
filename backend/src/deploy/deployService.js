import fs from 'node:fs';
import { exec, execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const REPO_ROOT = path.resolve(__dirname, '../../../');

function safeGitExec(args) {
  try {
    return execSync(`git -C "${REPO_ROOT}" ${args}`, {
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 3000,
    })
      .toString()
      .trim();
  } catch {
    return '';
  }
}

export function getDeployGitMetadata() {
  const branch = safeGitExec('rev-parse --abbrev-ref HEAD') || 'main';
  const commit = safeGitExec('rev-parse --short HEAD') || 'live';
  const lastCommitMessage = safeGitExec('log -1 --pretty=%s') || 'Build produksi aktif';
  const lastCommitDate = safeGitExec('log -1 --pretty=%ci') || '';

  return {
    branch,
    commit,
    lastCommitMessage,
    lastCommitDate,
    nodeVersion: process.version,
    uptimeSeconds: Math.floor(process.uptime()),
    platform: process.platform,
    repoRoot: REPO_ROOT,
  };
}

function runShellStep(command, cwd = REPO_ROOT, timeout = 120000) {
  return new Promise((resolve) => {
    exec(command, { cwd, timeout }, (err, stdout, stderr) => {
      const output = [stdout, stderr].filter(Boolean).join('\n').trim();
      resolve({
        ok: !err,
        error: err ? err.message : null,
        output: output || (err ? err.message : 'OK'),
      });
    });
  });
}

export function getJakartaTimestamp() {
  return (
    new Date().toLocaleString('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }) + ' WIB'
  );
}

/**
 * Menjalankan pipeline Auto-Deploy MSS untuk BugScoutWeb:
 * [1/3] Git Fetch & Reset Hard origin/main
 * [2/3] Rebuild React SPA Frontend (Vite)
 * [3/3] Restart Container (Docker restart: always)
 */
export async function executeMssDeployPipeline() {
  const timeWib = getJakartaTimestamp();

  // Langkah 1: Git Pull Terbaru
  const gitCmd = `git config --global --add safe.directory "${REPO_ROOT}" && git -C "${REPO_ROOT}" fetch origin && git -C "${REPO_ROOT}" reset --hard origin/main`;
  const gitStep = await runShellStep(gitCmd, REPO_ROOT, 60000);

  if (!gitStep.ok) {
    return {
      success: false,
      time: timeWib,
      failedStep: 'GIT PULL',
      logs: {
        git: gitStep.output,
        build: 'Dilewati karena Git Pull gagal.',
        restart: 'Dibatalkan.',
      },
      error: gitStep.error,
    };
  }

  // Langkah 1B: Sinkronkan dependensi backend jika ada paket baru (qrcode / socket.io)
  const backendDir = path.join(REPO_ROOT, 'backend');
  const qrcodeModPath = path.join(backendDir, 'node_modules', 'qrcode', 'package.json');
  const socketIoModPath = path.join(backendDir, 'node_modules', 'socket.io', 'package.json');
  if (!fs.existsSync(qrcodeModPath) || !fs.existsSync(socketIoModPath)) {
    await runShellStep('npm ci --omit=dev', backendDir, 180000);
  }

  // Langkah 2: Rebuild React Frontend (auto-install devDependencies jika vite / socket.io-client belum ada)
  const frontendDir = path.join(REPO_ROOT, 'frontend');
  const viteBinPath = path.join(frontendDir, 'node_modules', '.bin', 'vite');
  const socketClientPath = path.join(frontendDir, 'node_modules', 'socket.io-client', 'package.json');
  const buildCmd =
    fs.existsSync(viteBinPath) && fs.existsSync(socketClientPath)
      ? 'VITE_API_BASE_URL=/api npm run build'
      : 'npm ci --include=dev && VITE_API_BASE_URL=/api npm run build';
  const buildStep = await runShellStep(buildCmd, frontendDir, 240000);

  if (!buildStep.ok) {
    return {
      success: false,
      time: timeWib,
      failedStep: 'FRONTEND BUILD',
      logs: {
        git: gitStep.output,
        build: buildStep.output,
        restart: 'Dibatalkan karena build frontend gagal.',
      },
      error: buildStep.error,
    };
  }

  return {
    success: true,
    time: timeWib,
    logs: {
      git: gitStep.output,
      build: buildStep.output,
      restart: 'Docker (restart: always) otomatis menghidupkan ulang BugScoutWeb dalam 1–2 detik...',
    },
  };
}
