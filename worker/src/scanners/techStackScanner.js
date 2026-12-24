import * as cheerio from 'cheerio';
import { createFinding } from '../utils/owaspMapper.js';

/**
 * 3. Tech Stack Detection Scanner
 * Mendeteksi CMS, framework, bahasa backend, dan eksposur versi server dari header/aset publik.
 */
export function scanTechStack(url, headers, html = '') {
  const detected = [];
  const findings = [];
  const $ = cheerio.load(html || '');

  const server = headers.get('server');
  const poweredBy = headers.get('x-powered-by');
  const aspNetVer = headers.get('x-aspnet-version');
  const generator = $('meta[name="generator"]').attr('content') || '';

  if (server) {
    detected.push({ type: 'Web Server', name: server });
    if (/\/\d+\.\d+/.test(server)) {
      findings.push(
        createFinding({
          category: 'security_headers',
          title: 'Header Server Mengekspos Nomor Versi Web Server',
          severity: 'low',
          owaspKey: 'A05',
          urlAffected: url,
          evidenceSummary: `Header Server mengungkapkan versi spesifik: "${server}".`,
          remediation:
            'Sembunyikan nomor versi web server agar penyerang lebih sulit memetakan kerentanan spesifik (CVE).',
          configSnippet: `# Nginx (nginx.conf)\nserver_tokens off;\n\n# Apache (httpd.conf / apache2.conf)\nServerTokens Prod\nServerSignature Off`,
        })
      );
    }
  }

  if (poweredBy) {
    detected.push({ type: 'Runtime / Framework', name: poweredBy });
    findings.push(
      createFinding({
        category: 'security_headers',
        title: 'Header X-Powered-By Mengekspos Teknologi Backend',
        severity: 'low',
        owaspKey: 'A05',
        urlAffected: url,
        evidenceSummary: `Header X-Powered-By bernilai "${poweredBy}".`,
        remediation: 'Nonaktifkan header X-Powered-By pada PHP, Express.js, atau web server Anda.',
        configSnippet: `# PHP (php.ini)\nexpose_php = Off\n\n# Express.js\napp.disable('x-powered-by');\n\n# Apache (.htaccess)\nHeader always unset X-Powered-By`,
      })
    );
  }

  if (aspNetVer) {
    detected.push({ type: 'Framework', name: `ASP.NET ${aspNetVer}` });
  }

  if (generator) {
    detected.push({ type: 'CMS / Generator', name: generator });
  }

  // Deteksi CMS / Framework populer dari HTML & aset
  const htmlLower = html.toLowerCase();
  if (htmlLower.includes('wp-content/') || htmlLower.includes('wp-includes/')) {
    detected.push({ type: 'CMS', name: 'WordPress' });
  }
  if (htmlLower.includes('laravel_session') || htmlLower.includes('csrf-token')) {
    detected.push({ type: 'Framework', name: 'Laravel / PHP Framework' });
  }
  if (htmlLower.includes('/_next/static/')) {
    detected.push({ type: 'Frontend Framework', name: 'Next.js' });
  }
  if (htmlLower.includes('__nuxt')) {
    detected.push({ type: 'Frontend Framework', name: 'Nuxt.js' });
  }
  if ($('[data-reactroot], #root').length && htmlLower.includes('react')) {
    detected.push({ type: 'Frontend Library', name: 'React' });
  }
  if (htmlLower.includes('bootstrap')) {
    detected.push({ type: 'UI Framework', name: 'Bootstrap' });
  }
  if (htmlLower.includes('jquery')) {
    detected.push({ type: 'JS Library', name: 'jQuery' });
  }

  // Deduplikasi
  const uniqueTech = Array.from(
    new Map(detected.map((item) => [`${item.type}:${item.name}`, item])).values()
  );

  return { techStack: uniqueTech, findings };
}
