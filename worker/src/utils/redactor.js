const SECRET_PATTERNS = [
  { regex: /(authorization\s*[:=]\s*(?:bearer|basic|token)\s+)[^\s;,"'\n]+/gi, replace: '$1[REDACTED]' },
  { regex: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, replace: '[REDACTED_JWT]' },
  { regex: /((?:set-)?cookie\s*[:=]\s*)[^\n]+/gi, replace: '$1[REDACTED_COOKIE]' },
  {
    regex: /(["']?(?:password|passwd|pwd|secret|api[_-]?key|access[_-]?token|refresh[_-]?token|session[_-]?id|phpsessid|laravel_session|csrf[_-]?token|private[_-]?key|auth[_-]?token)["']?\s*[:=]\s*["']?)[^"',\s&;\n}]+/gi,
    replace: '$1[REDACTED]',
  },
  {
    regex: /\b(?:sk-[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{25,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,})\b/g,
    replace: '[REDACTED_API_KEY]',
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
