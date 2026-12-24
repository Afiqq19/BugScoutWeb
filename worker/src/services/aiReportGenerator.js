import { env } from '../config/env.js';
import { redactSensitiveText } from '../utils/redactor.js';

async function callGemini(systemInstruction, userPrompt) {
  if (!env.ai.geminiApiKey) return null;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    env.ai.geminiModel
  )}:generateContent?key=${encodeURIComponent(env.ai.geminiApiKey)}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: { temperature: 0.3, maxOutputTokens: 1600 },
    }),
  });

  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const data = await res.json();
  return data?.candidates?.[0]?.content?.parts?.[0]?.text || null;
}

async function callOpenAI(systemInstruction, userPrompt) {
  if (!env.ai.openaiApiKey) return null;
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.ai.openaiApiKey}`,
    },
    body: JSON.stringify({
      model: env.ai.openaiModel,
      temperature: 0.3,
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
  const data = await res.json();
  return data?.choices?.[0]?.message?.content || null;
}

export async function generateAiSummaryForWorker({ domainUrl, score, grade, findings }) {
  const safeFindings = findings
    .filter((f) => f.status !== 'resolved')
    .slice(0, 25)
    .map((f) => ({
      title: f.title,
      severity: f.severity,
      category: f.category,
      owasp_category: f.owasp_category,
      url_affected: redactSensitiveText(f.url_affected),
      evidence_summary: redactSensitiveText(f.evidence_summary),
      remediation: f.remediation,
    }));

  const systemInstruction =
    'Anda adalah konsultan keamanan web BugScoutWeb. Rangkum hasil scan dalam Bahasa Indonesia yang ramah dipahami. Kembalikan JSON valid dengan field "executive_summary" (2-4 kalimat) dan "recommendations_md" (Markdown langkah prioritas perbaikan).';
  const prompt = redactSensitiveText(
    JSON.stringify({ domain: domainUrl, score, grade, findings: safeFindings })
  );

  try {
    let raw = null;
    let model = null;
    if (env.ai.provider === 'openai' && env.ai.openaiApiKey) {
      raw = await callOpenAI(systemInstruction, prompt);
      model = env.ai.openaiModel;
    } else if (env.ai.geminiApiKey) {
      raw = await callGemini(systemInstruction, prompt);
      model = env.ai.geminiModel;
    } else if (env.ai.openaiApiKey) {
      raw = await callOpenAI(systemInstruction, prompt);
      model = env.ai.openaiModel;
    }

    if (raw) {
      const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned);
      if (parsed.executive_summary && parsed.recommendations_md) {
        return {
          executiveSummary: redactSensitiveText(parsed.executive_summary),
          recommendationsMd: redactSensitiveText(parsed.recommendations_md),
          modelUsed: model,
        };
      }
    }
  } catch (err) {
    console.warn('[Worker AI] Fallback ke ringkasan lokal:', err.message);
  }

  const crit = safeFindings.filter((f) => f.severity === 'critical').length;
  const high = safeFindings.filter((f) => f.severity === 'high').length;
  const med = safeFindings.filter((f) => f.severity === 'medium').length;
  const low = safeFindings.filter((f) => f.severity === 'low').length;

  const executiveSummary =
    `Pemindaian keamanan pada ${domainUrl} selesai dengan skor ${score}/100 (Grade ${grade}). ` +
    `Tercatat ${crit} temuan Critical, ${high} High, ${med} Medium, dan ${low} Low. ` +
    (crit + high > 0
      ? 'Segera tindak lanjuti temuan Critical/High yang berpotensi membuka akses data sensitif atau melemahkan autentikasi.'
      : 'Postur keamanan dasar sudah baik; lengkapi header keamanan dan jadwalkan audit rutin.');

  const recommendationsMd =
    `### Rencana Perbaikan Prioritas\n\n` +
    (safeFindings.length
      ? safeFindings
          .slice(0, 8)
          .map(
            (f, i) =>
              `${i + 1}. **[${f.severity.toUpperCase()}] ${f.title}** — *${f.owasp_category}*\n   - ${f.remediation}`
          )
          .join('\n\n')
      : 'Tidak ada temuan aktif yang perlu diperbaiki saat ini.');

  return {
    executiveSummary,
    recommendationsMd,
    modelUsed: 'rule-based-fallback-id',
  };
}
