// Chargement de la configuration depuis l'environnement (.env).
// Les SECRETS (SMTP, Telegram) restent cote serveur et ne sont jamais
// exposes au navigateur.

import 'dotenv/config';

function bool(v, fallback = false) {
  if (v === undefined || v === null || v === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase());
}

function int(v, fallback) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : fallback;
}

export const config = {
  port: int(process.env.PORT, 4000),

  // Intervalle minimum (garde-fou anti-spam, applique cote serveur).
  minIntervalMinutes: Math.max(1, int(process.env.MIN_INTERVAL_MINUTES, 5)),

  // "auto" => detection du toolId depuis la page d'accueil CROUS.
  crousToolId: (process.env.CROUS_TOOL_ID || 'auto').trim(),

  smtp: {
    host: process.env.SMTP_HOST || '',
    port: int(process.env.SMTP_PORT, 587),
    secure: bool(process.env.SMTP_SECURE, false),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || process.env.SMTP_USER || '',
  },

  // Destinataire par defaut (peut etre surcharge dans l'interface).
  defaultNotifyEmail: process.env.NOTIFY_EMAIL || '',

  telegram: {
    token: process.env.TELEGRAM_BOT_TOKEN || '',
    chatId: process.env.TELEGRAM_CHAT_ID || '',
  },
};

export function emailConfigured() {
  const s = config.smtp;
  return Boolean(s.host && s.user && s.pass);
}

export function telegramConfigured() {
  return Boolean(config.telegram.token && config.telegram.chatId);
}
