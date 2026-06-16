// Notification Telegram via l'API Bot (sendMessage), sans dependance externe.

import { config, telegramConfigured } from '../config.js';
import { logger } from '../logger.js';

function euro(price) {
  return price == null ? 'N.C.' : `${price.toFixed(2)} €/mois`;
}

export async function sendTelegram({ listings }) {
  if (!telegramConfigured()) return false;

  const { token, chatId } = config.telegram;
  const lines = listings.map((l) => {
    const bits = [
      `🏠 <b>${escapeHtml(l.title)}</b>`,
      l.city && `📍 ${escapeHtml(l.city)}`,
      `💶 ${euro(l.price)}` + (l.area != null ? ` · ${l.area} m²` : ''),
      `🔗 ${l.url}`,
    ].filter(Boolean);
    return bits.join('\n');
  });

  const text =
    `<b>Alerte logement CROUS</b>\nUn logement correspondant à vos critères vient d'être détecté.\n\n` +
    lines.join('\n\n');

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: false,
      }),
    });
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status} ${t.slice(0, 200)}`);
    }
    logger.ok('Notification Telegram envoyee.');
    return true;
  } catch (err) {
    logger.error('Echec Telegram:', err.message);
    return false;
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
}
