function escapeHtml(str) {
  return String(str || '').replace(/[&<>"]/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
  }[c]));
}

/**
 * Merender halaman HTML Dark-Neon resmi MSS Auto-Deploy saat link dibuka dari browser
 */
export function renderDeployHtml({
  success,
  time,
  logs,
  failedStep = null,
  appName = 'BUGSCOUTWEB',
  versionInfo = null,
}) {
  const accent = success ? '#34d399' : '#fb7185';
  const border = success ? '#10b98155' : '#f43f5e55';
  const iconBg = success ? '#10b98122' : '#f43f5e22';
  const icon = success ? '✅' : '❌';
  const versionBadge = versionInfo?.tag
    ? ` ${escapeHtml(versionInfo.tag)} (${escapeHtml(versionInfo.codename || 'Latest')})`
    : '';
  const heading = success
    ? `UPDATE ${escapeHtml(appName)}${versionBadge} SELESAI &amp; SUKSES!`
    : `DEPLOY ${escapeHtml(appName)} GAGAL (${escapeHtml(failedStep || 'ERROR')})`;
  const statusText = success
    ? `Status: Siap Melayani 🟢 ${versionInfo?.tag ? `• ${escapeHtml(versionInfo.tag)}` : ''}`
    : 'Status: Perlu Cek Log 🔴';

  const combinedLog = [
    `[1/3] GIT PULL TERBARU (origin/main):\n${logs?.git || 'OK'}`,
    `\n[2/3] REBUILD REACT FRONTEND (Vite):\n${logs?.build || 'OK'}`,
    `\n[3/3] RESTART CONTAINER DOCKER:\n${logs?.restart || 'OK'}`,
  ].join('\n');

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <link rel="icon" type="image/svg+xml" href="/assets/branding/bugscout-icon.svg" />
  <title>Auto-Deploy ${escapeHtml(appName)} — Server MSS</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background:
        radial-gradient(ellipse 70% 50% at 15% -10%, rgba(34, 211, 238, 0.14), transparent 60%),
        radial-gradient(ellipse 60% 45% at 85% 0%, rgba(16, 185, 129, 0.12), transparent 55%),
        #070b14;
      color: #e2e8f0;
      font-family: Inter, system-ui, -apple-system, sans-serif;
      padding: 20px;
    }
    .card {
      max-width: 760px;
      width: 100%;
      background: #0c1322;
      border: 1px solid ${border};
      border-radius: 20px;
      padding: 28px;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
    }
    .hdr {
      display: flex;
      align-items: center;
      gap: 14px;
      margin-bottom: 20px;
    }
    .ico {
      width: 48px;
      height: 48px;
      border-radius: 14px;
      background: ${iconBg};
      border: 1px solid ${accent};
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 22px;
      flex-shrink: 0;
    }
    h1 {
      margin: 0;
      font-size: 19px;
      color: ${accent};
      letter-spacing: 0.3px;
    }
    .sub {
      font-size: 12px;
      color: #94a3b8;
      margin-top: 4px;
    }
    pre {
      background: #050914;
      border: 1px solid #1e293b;
      border-radius: 14px;
      padding: 18px;
      color: #7dd3fc;
      font-family: 'JetBrains Mono', Consolas, monospace;
      font-size: 12px;
      line-height: 1.65;
      overflow: auto;
      max-height: 420px;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .ftr {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-top: 20px;
      flex-wrap: wrap;
      gap: 12px;
    }
    .btn {
      background: linear-gradient(135deg, #22d3ee, #34d399);
      color: #052e16;
      text-decoration: none;
      font-weight: 800;
      padding: 10px 20px;
      border-radius: 12px;
      font-size: 13px;
      box-shadow: 0 8px 24px -6px rgba(34, 211, 238, 0.45);
    }
    .st {
      font-size: 12px;
      color: ${accent};
      font-weight: 700;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="hdr">
      <div class="ico">${icon}</div>
      <div>
        <h1>${heading}</h1>
        <div class="sub">Waktu: ${escapeHtml(time)} &bull; Server MSS (bugscout.xie.my.id)</div>
      </div>
    </div>
    <pre>${escapeHtml(combinedLog)}</pre>
    <div class="ftr">
      <a class="btn" href="/">🚀 Buka BugScoutWeb</a>
      <span class="st">${statusText}</span>
    </div>
  </div>
</body>
</html>`;
}
