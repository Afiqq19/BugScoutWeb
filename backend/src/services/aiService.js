import { env } from '../config/env.js';
import { redactObjectDeep, redactSensitiveText } from '../utils/redactor.js';

const GEMINI_TEXT_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash',
];

async function callGemini(systemInstruction, userPrompt) {
  if (!env.ai.geminiApiKey) return null;
  const configured = String(env.ai.geminiModel || '').trim();
  const candidates = [
    ...new Set(
      configured && !configured.startsWith('gemini-2.0-flash')
        ? [configured, ...GEMINI_TEXT_MODELS]
        : GEMINI_TEXT_MODELS
    ),
  ];

  let lastErr = null;
  for (const model of candidates) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': env.ai.geminiApiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 1600 },
      }),
    });

    if (res.ok) {
      const data = await res.json();
      return data?.candidates?.[0]?.content?.parts?.[0]?.text || null;
    }

    const errText = await res.text();
    lastErr = new Error(`Gemini API (${model}) HTTP ${res.status}: ${errText.slice(0, 200)}`);
    if (![404, 429, 503].includes(res.status)) {
      throw lastErr;
    }
  }

  throw lastErr || new Error('Semua model Gemini gagal dipanggil.');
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

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI API HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  return data?.choices?.[0]?.message?.content || null;
}

async function invokeLLM(systemInstruction, userPrompt) {
  const safePrompt = redactSensitiveText(userPrompt);
  try {
    if (env.ai.provider === 'openai' && env.ai.openaiApiKey) {
      const text = await callOpenAI(systemInstruction, safePrompt);
      if (text) return { text, model: env.ai.openaiModel };
    }
    if (env.ai.geminiApiKey) {
      const text = await callGemini(systemInstruction, safePrompt);
      if (text) return { text, model: env.ai.geminiModel };
    }
    if (env.ai.openaiApiKey) {
      const text = await callOpenAI(systemInstruction, safePrompt);
      if (text) return { text, model: env.ai.openaiModel };
    }
  } catch (err) {
    console.warn('[AI Service] LLM gagal dipanggil, menggunakan fallback lokal:', err.message);
  }
  return null;
}

function buildFallbackReport(domainUrl, score, grade, findings) {
  const counts = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const f of findings) {
    if (f.status !== 'resolved' && counts[f.severity] !== undefined) {
      counts[f.severity] += 1;
    }
  }

  const summary =
    `Audit keamanan otomatis pada ${domainUrl} menghasilkan skor ${score}/100 (Grade ${grade}). ` +
    `Ditemukan ${counts.critical} temuan Critical, ${counts.high} High, ${counts.medium} Medium, dan ${counts.low} Low. ` +
    (counts.critical + counts.high > 0
      ? 'Prioritaskan perbaikan pada temuan berisiko Critical dan High terlebih dahulu untuk mencegah kebocoran data atau pengambilalihan akun.'
      : 'Secara umum postur keamanan cukup baik; lakukan pengerasan header dan pemeliharaan berkala untuk mencapai Grade A.');

  const priorityList = findings
    .filter((f) => f.status !== 'resolved')
    .slice(0, 8)
    .map(
      (f, idx) =>
        `${idx + 1}. **[${f.severity.toUpperCase()}] ${f.title}** (${f.owasp_category})\n` +
        `   - Lokasi: \`${redactSensitiveText(f.url_affected)}\`\n` +
        `   - Rekomendasi: ${f.remediation}`
    )
    .join('\n\n');

  const recommendationsMd =
    `### Prioritas Perbaikan Keamanan\n\n` +
    (priorityList || 'Tidak ada temuan aktif. Pertahankan pemantauan terjadwal secara rutin.');

  return {
    executiveSummary: summary,
    recommendationsMd,
    modelUsed: 'rule-based-fallback-id',
  };
}

export async function generateScanAiReport({ domainUrl, score, grade, findings }) {
  const redactedFindings = redactObjectDeep(
    findings.map((f) => ({
      title: f.title,
      severity: f.severity,
      category: f.category,
      owasp_category: f.owasp_category,
      url_affected: f.url_affected,
      evidence_summary: f.evidence_summary,
      remediation: f.remediation,
      status: f.status,
    }))
  );

  const systemInstruction = [
    'Anda adalah konsultan keamanan web senior BugScoutWeb.',
    'Tulis laporan dalam Bahasa Indonesia yang jelas, profesional, dan mudah dipahami pemilik website non-teknis maupun developer.',
    'JANGAN pernah menampilkan kredensial atau data sensitif.',
    'Format output dalam JSON valid dengan dua field: "executive_summary" (string 2-4 kalimat) dan "recommendations_md" (string Markdown berisi langkah prioritas perbaikan dan contoh konfigurasi Nginx/Apache/Laravel jika relevan).',
  ].join(' ');

  const userPrompt = JSON.stringify({
    target: domainUrl,
    security_score: score,
    security_grade: grade,
    findings: redactedFindings.slice(0, 25),
  });

  const llmResult = await invokeLLM(systemInstruction, userPrompt);
  if (llmResult?.text) {
    try {
      const cleaned = llmResult.text
        .replace(/^```json\s*/i, '')
        .replace(/```$/i, '')
        .trim();
      const parsed = JSON.parse(cleaned);
      if (parsed.executive_summary && parsed.recommendations_md) {
        return {
          executiveSummary: redactSensitiveText(parsed.executive_summary),
          recommendationsMd: redactSensitiveText(parsed.recommendations_md),
          modelUsed: llmResult.model,
        };
      }
    } catch {
      return {
        executiveSummary: redactSensitiveText(llmResult.text.slice(0, 700)),
        recommendationsMd: redactSensitiveText(llmResult.text),
        modelUsed: llmResult.model,
      };
    }
  }

  return buildFallbackReport(domainUrl, score, grade, redactedFindings);
}

export async function answerFindingQuestion({ finding, history = [], question }) {
  const safeFinding = redactObjectDeep({
    title: finding.title,
    severity: finding.severity,
    category: finding.category,
    owasp_category: finding.owasp_category,
    url_affected: finding.url_affected,
    evidence_summary: finding.evidence_summary,
    remediation: finding.remediation,
    config_snippet: finding.config_snippet,
  });

  const safeQuestion = redactSensitiveText(question);
  const safeHistory = history.slice(-6).map((m) => ({
    role: m.role,
    message: redactSensitiveText(m.message),
  }));

  const systemInstruction = [
    'Anda adalah asisten AI keamanan siber BugScoutWeb yang menjawab pertanyaan tentang SATU temuan spesifik hasil scan.',
    'Gunakan Bahasa Indonesia yang ramah, ringkas, praktis, dan berikan contoh konfigurasi siap-salin (cPanel, .htaccess, Apache, Nginx, atau kode framework) bila relevan.',
    'Jangan pernah meminta password/token pengguna dan jangan pernah memberikan panduan eksploitasi berbahaya.',
  ].join(' ');

  const userPrompt = JSON.stringify({
    finding: safeFinding,
    conversation_history: safeHistory,
    user_question: safeQuestion,
  });

  const llmResult = await invokeLLM(systemInstruction, userPrompt);
  if (llmResult?.text) {
    return {
      answer: redactSensitiveText(llmResult.text),
      modelUsed: llmResult.model,
    };
  }

  // Fallback cerdas berbahasa Indonesia ketika API key LLM belum diisi
  const lowerQ = safeQuestion.toLowerCase();
  let answer = `### Penjelasan Temuan: ${safeFinding.title}\n\n`;
  if (lowerQ.includes('bahaya') || lowerQ.includes('dampak') || lowerQ.includes('risiko')) {
    answer +=
      `Temuan ini memiliki tingkat risiko **${safeFinding.severity.toUpperCase()}** dan termasuk kategori **${safeFinding.owasp_category}**.\n\n` +
      `Jika dibiarkan, celah ini dapat dimanfaatkan penyerang untuk melemahkan pertahanan browser pengguna, mencuri sesi, atau mengekspos konfigurasi sensitif pada URL \`${safeFinding.url_affected}\`.\n\n`;
  } else if (lowerQ.includes('cpanel') || lowerQ.includes('htaccess') || lowerQ.includes('apache')) {
    answer +=
      `Untuk memperbaiki di **cPanel / Apache**, buka **File Manager** -> masuk ke folder \`public_html\` -> aktifkan *Show Hidden Files* -> edit file \`.htaccess\`, lalu tambahkan konfigurasi berikut:\n\n`;
  } else if (lowerQ.includes('nginx')) {
    answer += `Untuk memperbaiki di **Nginx**, tambahkan konfigurasi di dalam blok \`server { ... }\` pada file virtual host Anda lalu jalankan \`nginx -t && systemctl reload nginx\`:\n\n`;
  }

  answer += `**Langkah Perbaikan Disarankan:**\n${safeFinding.remediation}\n`;
  if (safeFinding.config_snippet) {
    answer += `\n**Contoh Konfigurasi Siap-Salin:**\n\`\`\`\n${safeFinding.config_snippet}\n\`\`\``;
  }

  return {
    answer,
    modelUsed: 'rule-based-fallback-id',
  };
}
