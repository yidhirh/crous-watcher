// Envoi d'email via Nodemailer (SMTP, ex: Gmail avec mot de passe d'application).
// Le transporteur est cree paresseusement et reutilise.

import nodemailer from 'nodemailer';
import { config, emailConfigured } from '../config.js';
import { logger } from '../logger.js';

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;
  if (!emailConfigured()) return null;
  transporter = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure, // true pour 465, false pour 587 (STARTTLS)
    auth: { user: config.smtp.user, pass: config.smtp.pass },
  });
  return transporter;
}

// Verifie la connexion SMTP (utilise pour le bouton "tester l'email").
export async function verifyEmail() {
  const t = getTransporter();
  if (!t) throw new Error('SMTP non configure (voir .env).');
  await t.verify();
  return true;
}

function euro(price) {
  return price == null ? 'N.C.' : `${price.toFixed(2)} €/mois`;
}

function listingHtml(l) {
  const details = [
    l.residence && `Résidence : ${escapeHtml(l.residence)}`,
    l.city && `Ville : ${escapeHtml(l.city)}`,
    l.address && `Adresse : ${escapeHtml(l.address)}`,
    `Loyer : ${euro(l.price)}`,
    l.area != null && `Surface : ${l.area} m²`,
  ].filter(Boolean);
  return `
    <div style="border:1px solid #e2e8f0;border-radius:10px;padding:16px;margin:12px 0;background:#fff">
      <div style="font-size:16px;font-weight:700;color:#0f172a">${escapeHtml(l.title)}</div>
      <div style="color:#475569;font-size:14px;margin:8px 0;line-height:1.6">
        ${details.join('<br>')}
      </div>
      <a href="${l.url}" style="display:inline-block;background:#2563eb;color:#fff;
         text-decoration:none;padding:10px 16px;border-radius:8px;font-weight:600;font-size:14px">
        Voir l'annonce et faire ma demande →
      </a>
    </div>`;
}

export async function sendEmail({ to, listings }) {
  const t = getTransporter();
  if (!t) {
    logger.warn('Email non envoye : SMTP non configure.');
    return false;
  }
  if (!to) {
    logger.warn('Email non envoye : adresse destinataire vide.');
    return false;
  }

  const n = listings.length;
  const subject =
    n === 1
      ? `🏠 Logement CROUS détecté : ${listings[0].title}`
      : `🏠 ${n} logements CROUS détectés`;

  const when = new Date().toLocaleString('fr-FR', { hour12: false });
  const html = `
    <div style="font-family:Segoe UI,Arial,sans-serif;max-width:640px;margin:0 auto;
         background:#f8fafc;padding:24px;border-radius:12px">
      <h2 style="color:#0f172a;margin:0 0 4px">Alerte logement CROUS</h2>
      <p style="color:#475569;margin:0 0 16px">
        Un logement CROUS correspondant à vos critères vient d'être détecté.<br>
        <span style="color:#64748b;font-size:13px">Détecté le ${when}</span>
      </p>
      ${listings.map(listingHtml).join('')}
      <p style="color:#94a3b8;font-size:12px;margin-top:20px">
        Allez vite faire votre demande vous-même : les logements partent très vite.<br>
        Email envoyé automatiquement par votre outil local « CROUS Watcher ».
      </p>
    </div>`;

  const text = listings
    .map((l) => `${l.title}\n${l.city} - ${euro(l.price)}\n${l.url}`)
    .join('\n\n');

  const info = await t.sendMail({
    from: config.smtp.from,
    to,
    subject,
    text: `Un logement CROUS correspondant a vos criteres vient d'etre detecte.\n\n${text}`,
    html,
  });
  logger.ok(`Email envoye a ${to} (${info.messageId})`);
  return true;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}
