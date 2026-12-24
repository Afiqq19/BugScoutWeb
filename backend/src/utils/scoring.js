/**
 * Kalkulasi skor keamanan (0-100), grade (A-F), rincian per kategori,
 * serta helper perbandingan temuan antar scan.
 */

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
  const activeFindings = findings.filter((f) => f.status !== 'resolved');

  let totalDeduction = 0;
  const categoryDeductions = Object.fromEntries(CATEGORIES.map((c) => [c, 0]));

  for (const finding of activeFindings) {
    const penalty = SEVERITY_DEDUCTIONS[finding.severity] ?? 3;
    totalDeduction += penalty;
    const cat = CATEGORIES.includes(finding.category) ? finding.category : 'security_headers';
    categoryDeductions[cat] += penalty;
  }

  const overallScore = Math.max(0, Math.min(100, 100 - totalDeduction));
  const categoryScores = {};
  for (const cat of CATEGORIES) {
    const catScore = Math.max(0, Math.min(100, 100 - categoryDeductions[cat] * 1.5));
    categoryScores[cat] = Math.round(catScore);
  }

  return {
    score: Math.round(overallScore),
    grade: scoreToGrade(overallScore),
    categoryScores,
  };
}

export function compareScanFindings(currentFindings = [], previousFindings = []) {
  const prevByFp = new Map(
    previousFindings
      .filter((f) => f.status !== 'resolved')
      .map((f) => [f.fingerprint, f])
  );
  const currByFp = new Map(
    currentFindings
      .filter((f) => f.status !== 'resolved')
      .map((f) => [f.fingerprint, f])
  );

  const newFindings = [];
  const existingFindings = [];
  const resolvedFindings = [];

  for (const [fp, finding] of currByFp.entries()) {
    if (prevByFp.has(fp)) {
      existingFindings.push({ ...finding, diff_status: 'existing' });
    } else {
      newFindings.push({ ...finding, diff_status: 'new' });
    }
  }

  for (const [fp, finding] of prevByFp.entries()) {
    if (!currByFp.has(fp)) {
      resolvedFindings.push({ ...finding, diff_status: 'resolved' });
    }
  }

  return {
    summary: {
      newCount: newFindings.length,
      existingCount: existingFindings.length,
      resolvedCount: resolvedFindings.length,
    },
    newFindings,
    existingFindings,
    resolvedFindings,
  };
}
