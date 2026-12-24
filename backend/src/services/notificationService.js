import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

let cachedTransporter = null;

function getMailTransporter() {
  if (!env.smtp.host || !env.smtp.user) return null;
  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.secure,
      auth: {
        user: env.smtp.user,
        pass: env.smtp.pass,
      },
    });
  }
  return cachedTransporter;
}

export async function sendEmailAlert({ to, subject, text, html }) {
  const transporter = getMailTransporter();
  if (!transporter || !to) {
    console.log(`[Notification/Email] Dilewati (SMTP belum dikonfigurasi): ${subject} -> ${to}`);
    return { sent: false, reason: 'SMTP_NOT_CONFIGURED' };
  }

  await transporter.sendMail({
    from: env.smtp.from,
    to,
    subject,
    text,
    html,
  });

  return { sent: true };
}

export async function sendTelegramAlert({ chatId, message }) {
  const targetChat = chatId || env.telegram.defaultChatId;
  if (!env.telegram.botToken || !targetChat) {
    console.log('[Notification/Telegram] Dilewati (Bot token / chatId belum dikonfigurasi).');
    return { sent: false, reason: 'TELEGRAM_NOT_CONFIGURED' };
  }

  const res = await fetch(
    `https://api.telegram.org/bot${encodeURIComponent(env.telegram.botToken)}/sendMessage`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: targetChat,
        text: message,
        parse_mode: 'Markdown',
      }),
    }
  );

  if (!res.ok) {
    throw new Error(`Telegram API error HTTP ${res.status}`);
  }
  return { sent: true };
}
