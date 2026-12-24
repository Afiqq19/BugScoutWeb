/**
 * BugScoutWeb — Sensitive Data Redactor
 * Menyensor password, cookie, token, API key, dan kredensial sebelum dikirim ke LLM atau disimpan.
 */

const SECRET_PATTERNS = [
  // Authorization Bearer / Basic headers
  {
    regex: /(authorization\s*[:=]\s*(?:bearer|basic|token)\s+)[^\s;,"'\n]+/gi,
    replace: '$1[REDACTED]',
  },
  // JWT tokens (header.payload.signature)
  {
    regex: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
    replace: '[REDACTED_JWT]',
  },
  // Cookie & Set-Cookie values
  {
    regex: /((?:set-)?cookie\s*[:=]\s*)[^\n]+/gi,
    replace: '$1[REDACTED_COOKIE]',
  },
  // Query or JSON key-value secrets
  {
    regex: /(["']?(?:password|passwd|pwd|secret|api[_-]?key|access[_-]?token|refresh[_-]?token|session[_-]?id|phpsessid|laravel_session|csrf[_-]?token|private[_-]?key|client[_-]?secret|auth[_-]?token)["']?\s*[:=]\s*["']?)[^"',\s&;\n}]+/gi,
    replace: '$1[REDACTED]',
  },
  // Known provider API keys (OpenAI, Google, AWS, GitHub, Slack)
  {
    regex: /\b(?:sk-[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{25,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g,
    replace: '[REDACTED_API_KEY]',
  },
  // Database connection strings with embedded password
  {
    regex: /\b((?:mysql|mariadb|postgres|postgresql|mongodb|redis):\/\/[^:\s/]+:)[^@\s/]+(@)/gi,
    replace: '$1[REDACTED]$2',
  },
];

export function redactSensitiveText(input) {
  if (input === null || input === undefined) return '';
  let text = String(input);
  for (const { regex, replace } of SECRET_PATTERNS) {
    text = text.replace(regex, replace);
  }
  return text;
}

export function redactObjectDeep(value) {
  if (typeof value === 'string') {
    return redactSensitiveText(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactObjectDeep(item));
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (/(password|secret|token|cookie|authorization|credential|apikey|api_key)/i.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactObjectDeep(v);
      }
    }
    return out;
  }
  return value;
}
