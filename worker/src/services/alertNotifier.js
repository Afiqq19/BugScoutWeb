import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

export async function dispatchCriticalAlerts({
  user,
  target,
  scanJobId,
  score,
  grade,
  criticalFindings = [],
  sslExpiringSoonDays = null,
  notifyChannel = 'email',
}) {
  if (criticalFindings.length === 0 && sslExpiringSoonDays === null) {
    return;
  }

  const reasons = [];
  if (criticalFindings.length > 0) {
    reasons.push(`${criticalFindings.length} temuan berisiko CRITICAL`);
  }
  if (sslExpiringSoonDays !== null) {
    reasons.push(
      sslExpiringSoonDays < 0
        ? 'Sertifikat SSL sudah kedaluwarsa'
        : `Sertifikat SSL akan kedaluwarsa dalam ${sslExpiringSoonDays} hari`
    );
  }

  const subject = `[BugScoutWeb Alert] ${target.normalized_host} — ${reasons.join(' & ')}`;
  const bodyText =
    `Peringatan Keamanan BugScoutWeb\n\n` +
    `Domain : ${target.domain_url}\n` +
    `Scan # : ${scanJobId}\n` +
    `Skor   : ${score}/100 (Grade ${grade})\n` +
    `Pemicu : ${reasons.join(', ')}\n\n` +
    (criticalFindings.length
      ? `Temuan Critical:\n` + criticalFindings.map((f, i) => `${i + 1}. ${f.title} (${f.owasp_category})`).join('\n')
      : '');

  if (notifyChannel === 'telegram' && env.telegram.botToken && (user.telegram_chat_id || env.telegram.defaultChatId)) {
    const chatId = user.telegram_chat_id || env.telegram.defaultChatId;
    await fetch(`https://api.telegram.org/bot${encodeURIComponent(env.telegram.botToken)}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: bodyText,
      }),
    }).catch((err) => console.warn('[Alert/Telegram] Gagal kirim:', err.message));
  }

  if (env.smtp.host && env.smtp.user && user.email) {
    const transporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.secure,
      auth: { user: env.smtp.user, pass: env.smtp.pass },
    });

    await transporter
      .sendMail({
        from: env.smtp.from,
        to: user.email,
        subject,
        text: bodyText,
      })
      .catch((err) => console.warn('[Alert/Email] Gagal kirim:', err.message));
  }
}
