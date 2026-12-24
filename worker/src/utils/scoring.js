const SEVERITY_DEDUCTIONS = {
  critical: 22,
  high: 12,
  medium: 6,
  low: 2,
};

const CATEGORIES = [
  'security_headers',
  'ssl_tls',
  'cookie_cors',
  'exposed_paths',
  'outdated_js',
  'email_security',
  'client_secrets',
  'authenticated_bot',
];

export function scoreToGrade(score) {
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 65) return 'C';
  if (score >= 50) return 'D';
  if (score >= 35) return 'E';
  return 'F';
}

export function calculateSecurityScores(findings = []) {
  const active = findings.filter((f) => f.status !== 'resolved');
  let totalDeduction = 0;
  const catDeductions = Object.fromEntries(CATEGORIES.map((c) => [c, 0]));

  for (const f of active) {
    const p = SEVERITY_DEDUCTIONS[f.severity] ?? 3;
    totalDeduction += p;
    const cat = CATEGORIES.includes(f.category) ? f.category : 'security_headers';
    catDeductions[cat] += p;
  }

  const score = Math.round(Math.max(0, Math.min(100, 100 - totalDeduction)));
  const categoryScores = {};
  for (const cat of CATEGORIES) {
    categoryScores[cat] = Math.round(Math.max(0, Math.min(100, 100 - catDeductions[cat] * 1.5)));
  }

  return {
    score,
    grade: scoreToGrade(score),
    categoryScores,
  };
}

export function applyDiffAgainstPrevious(currentFindings = [], previousFindings = []) {
  const prevMap = new Map(
    previousFindings
      .filter((f) => f.status !== 'resolved')
      .map((f) => [f.fingerprint, f])
  );
  const currSet = new Set(currentFindings.map((f) => f.fingerprint));

  const merged = currentFindings.map((f) => ({
    ...f,
    status: prevMap.has(f.fingerprint) ? 'existing' : 'new',
  }));

  // Sertakan temuan yang sudah diperbaiki (resolved) agar tampak di laporan perbandingan
  for (const [fp, prev] of prevMap.entries()) {
    if (!currSet.has(fp)) {
      merged.push({
        fingerprint: prev.fingerprint,
        category: prev.category,
        title: prev.title,
        severity: prev.severity,
        owasp_category: prev.owasp_category,
        url_affected: prev.url_affected,
        evidence_summary: `Sudah tidak terdeteksi pada scan terbaru (sebelumnya: ${prev.evidence_summary})`,
        remediation: prev.remediation,
        config_snippet: prev.config_snippet,
        status: 'resolved',
      });
    }
  }

  return merged;
}
