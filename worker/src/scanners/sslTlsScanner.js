import tls from 'node:tls';
import { createFinding } from '../utils/owaspMapper.js';

function inspectTlsHandshake(hostname, port, options = {}) {
  return new Promise((resolve) => {
    const socket = tls.connect(
      {
        host: hostname,
        port,
        servername: hostname,
        rejectUnauthorized: false,
        timeout: options.timeoutMs || 8000,
        ...options.tlsOptions,
      },
      () => {
        const cert = socket.getPeerCertificate(false);
        const protocol = socket.getProtocol();
        const authorized = socket.authorized;
        const authorizationError = socket.authorizationError;
        socket.end();
        resolve({ ok: true, cert, protocol, authorized, authorizationError });
      }
    );

    socket.on('timeout', () => {
      socket.destroy();
      resolve({ ok: false, error: 'TLS handshake timeout' });
    });

    socket.on('error', (err) => {
      resolve({ ok: false, error: err.message });
    });
  });
}

/**
 * 2. SSL/TLS & Domain Check Scanner
 * Mengecek HTTPS, masa berlaku sertifikat, validitas CA, dan dukungan protokol TLS usang (TLS 1.0/1.1).
 */
export async function scanSslTls(targetUrl, timeoutMs = 8000) {
  const findings = [];
  const parsed = new URL(targetUrl);
  const hostname = parsed.hostname;
  const port = parsed.port ? Number(parsed.port) : 443;
  let sslExpiringSoonDays = null;

  if (parsed.protocol !== 'https:') {
    findings.push(
      createFinding({
        category: 'ssl_tls',
        title: 'Website Tidak Menggunakan HTTPS (Enkripsi TLS)',
        severity: 'critical',
        owaspKey: 'A02',
        urlAffected: targetUrl,
        evidenceSummary: `Target diakses melalui protokol tidak terenkripsi (${parsed.protocol}).`,
        remediation:
          'Pasang sertifikat SSL/TLS (misalnya gratis melalui Let’s Encrypt / Certbot) dan alihkan seluruh trafik HTTP (port 80) ke HTTPS (port 443).',
        configSnippet: `# Nginx redirect HTTP -> HTTPS\nserver {\n    listen 80;\n    server_name ${hostname};\n    return 301 https://$host$request_uri;\n}`,
      })
    );
    return { findings, sslExpiringSoonDays };
  }

  const info = await inspectTlsHandshake(hostname, port, { timeoutMs });
  if (!info.ok || !info.cert || !info.cert.valid_to) {
    findings.push(
      createFinding({
        category: 'ssl_tls',
        title: 'Koneksi SSL/TLS Gagal atau Sertifikat Tidak Dapat Dibaca',
        severity: 'high',
        owaspKey: 'A02',
        urlAffected: targetUrl,
        evidenceSummary: `Handshake TLS ke ${hostname}:${port} gagal (${info.error || 'sertifikat kosong'}).`,
        remediation: 'Periksa konfigurasi sertifikat SSL dan rantai sertifikat (fullchain.pem) pada web server Anda.',
      })
    );
    return { findings, sslExpiringSoonDays };
  }

  const validTo = new Date(info.cert.valid_to);
  const daysRemaining = Math.floor((validTo.getTime() - Date.now()) / (1000 * 60 * 60 * 24));

  if (daysRemaining < 0) {
    sslExpiringSoonDays = daysRemaining;
    findings.push(
      createFinding({
        category: 'ssl_tls',
        title: 'Sertifikat SSL/TLS Sudah Kedaluwarsa',
        severity: 'critical',
        owaspKey: 'A02',
        urlAffected: targetUrl,
        evidenceSummary: `Sertifikat SSL untuk ${hostname} telah kedaluwarsa sejak ${validTo.toISOString()} (${Math.abs(daysRemaining)} hari yang lalu).`,
        remediation: 'Segera perbarui sertifikat SSL Anda dan aktifkan auto-renewal (misal certbot renew via cron/systemd).',
        configSnippet: `# Perbarui sertifikat Let's Encrypt\nsudo certbot renew --nginx`,
      })
    );
  } else if (daysRemaining <= 14) {
    sslExpiringSoonDays = daysRemaining;
    findings.push(
      createFinding({
        category: 'ssl_tls',
        title: `Sertifikat SSL/TLS Akan Kedaluwarsa dalam ${daysRemaining} Hari`,
        severity: 'high',
        owaspKey: 'A02',
        urlAffected: targetUrl,
        evidenceSummary: `Sertifikat SSL berakhir pada ${validTo.toISOString()} (tersisa ${daysRemaining} hari).`,
        remediation: 'Segera perpanjang sertifikat SSL sebelum habis masa berlakunya agar website tidak diblokir browser.',
        configSnippet: `# Uji dan jalankan pembaruan otomatis\nsudo certbot renew --dry-run && sudo certbot renew`,
      })
    );
  }

  if (!info.authorized) {
    findings.push(
      createFinding({
        category: 'ssl_tls',
        title: 'Rantai Sertifikat SSL Tidak Terpercaya / Self-Signed',
        severity: 'high',
        owaspKey: 'A02',
        urlAffected: targetUrl,
        evidenceSummary: `Validasi CA gagal dengan alasan: ${info.authorizationError || 'UNTRUSTED_CERT'}.`,
        remediation:
          'Gunakan sertifikat dari Certificate Authority (CA) terpercaya dan pastikan intermediate certificate (fullchain) disertakan.',
      })
    );
  }

  // Cek apakah server masih mendukung protokol usang TLSv1 atau TLSv1.1
  for (const legacyProto of ['TLSv1', 'TLSv1.1']) {
    const legacyCheck = await inspectTlsHandshake(hostname, port, {
      timeoutMs: 4000,
      tlsOptions: { minVersion: legacyProto, maxVersion: legacyProto },
    });
    if (legacyCheck.ok && legacyCheck.protocol === legacyProto) {
      findings.push(
        createFinding({
          category: 'ssl_tls',
          title: `Protokol Usang ${legacyProto} Masih Diaktifkan`,
          severity: 'medium',
          owaspKey: 'A02',
          urlAffected: targetUrl,
          evidenceSummary: `Server ${hostname} menerima koneksi menggunakan protokol usang ${legacyProto}.`,
          remediation: 'Nonaktifkan TLS 1.0 dan TLS 1.1; aktifkan hanya TLSv1.2 dan TLSv1.3.',
          configSnippet: `# Nginx\nssl_protocols TLSv1.2 TLSv1.3;\n\n# Apache\nSSLProtocol all -SSLv3 -TLSv1 -TLSv1.1`,
        })
      );
    }
  }

  return { findings, sslExpiringSoonDays };
}
