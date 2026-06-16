// Verification "one-shot" pour l'execution planifiee (GitHub Actions / cron).
//
// Contrairement a server.js (serveur web local qui tourne en continu),
// ce script fait UNE seule verification puis s'arrete :
//   1. lit la config non-secrete depuis cloud.config.json
//   2. lit l'etat anti-doublon depuis state/seen.json (versionne dans le depot)
//   3. interroge l'API CROUS pour la zone configuree
//   4. envoie email + Telegram uniquement pour les nouveautes / reouvertures
//   5. reecrit state/seen.json (que le workflow committera)
//
// Tous les SECRETS (SMTP, Telegram, email destinataire) viennent de
// l'environnement => GitHub Actions "Secrets". Rien de sensible n'est versionne.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { config } from './config.js';
import { logger } from './logger.js';
import { resolveToolId, search } from './crousClient.js';
import { sendEmail } from './notify/email.js';
import { sendTelegram } from './notify/telegram.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const CONFIG_PATH = path.join(ROOT, 'cloud.config.json');
const STATE_PATH = path.join(ROOT, 'state', 'seen.json');

function loadJson(p, fallback) {
  try {
    // .replace retire un eventuel BOM (U+FEFF, ajoute par ex. par le
    // Bloc-notes Windows) qui ferait planter JSON.parse.
    return JSON.parse(readFileSync(p, 'utf8').replace(/^﻿/, ''));
  } catch {
    return fallback;
  }
}

function saveJson(p, data) {
  mkdirSync(path.dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify(data, null, 2), 'utf8');
}

// Meme logique de correspondance que la version locale.
function matches(listing, cfg) {
  const { keywords = [], maxPrice = null } = cfg;
  if (maxPrice != null && listing.price != null && listing.price > maxPrice) return false;
  const kw = keywords.map((k) => String(k).trim().toLowerCase()).filter(Boolean);
  if (kw.length === 0) return true;
  const hay = [listing.title, listing.residence, listing.city, listing.address]
    .join(' ')
    .toLowerCase();
  return kw.some((k) => hay.includes(k));
}

async function main() {
  const cfg = loadJson(CONFIG_PATH, null);
  if (!cfg || !Array.isArray(cfg.bounds)) {
    logger.error('cloud.config.json manquant ou invalide (champ "bounds" requis).');
    process.exit(1);
  }

  const recipient = config.defaultNotifyEmail; // NOTIFY_EMAIL (secret)
  logger.info(`Zone: ${cfg.cityLabel || 'personnalisee'} | bounds=${JSON.stringify(cfg.bounds)}`);
  logger.info(`Email destinataire configure: ${recipient ? 'oui' : 'NON'}`);

  let toolId;
  try {
    toolId = await resolveToolId(cfg.toolId || config.crousToolId || 'auto');
    logger.info(`toolId CROUS = ${toolId}`);
  } catch (err) {
    logger.error('Impossible de resoudre le toolId:', err.message);
    process.exit(1);
  }

  let result;
  try {
    result = await search({ toolId, bounds: cfg.bounds });
  } catch (err) {
    logger.error('Echec de la recherche CROUS:', err.message);
    process.exit(1);
  }

  const { total, items } = result;
  const matching = items.filter((l) => matches(l, cfg));
  logger.watch(`${total} logement(s) dans la zone, ${matching.length} correspondant(s).`);

  const state = loadJson(STATE_PATH, {});
  const now = new Date().toISOString();
  const present = new Set(items.map((l) => l.id));
  const toNotify = [];

  for (const l of matching) {
    const prev = state[l.id];
    if (!prev) {
      state[l.id] = { available: l.available, firstSeen: now, notifiedAt: null };
      if (l.available) {
        toNotify.push(l);
        state[l.id].notifiedAt = now;
      }
    } else {
      const reopened = prev.available === false && l.available === true;
      prev.available = l.available;
      prev.lastSeen = now;
      if (reopened) {
        toNotify.push(l);
        prev.notifiedAt = now;
      }
    }
  }

  // Connus mais absents -> marques indisponibles (re-notif possible plus tard).
  for (const id of Object.keys(state)) {
    if (!present.has(id) && state[id].available !== false) {
      state[id].available = false;
    }
  }

  if (toNotify.length > 0) {
    logger.alert(`${toNotify.length} nouveau(x) logement(s) -> envoi des notifications.`);
    for (const l of toNotify) {
      logger.alert(`  • ${l.title} | ${l.city} | ${l.price ?? '?'} EUR | ${l.url}`);
    }
    try {
      await sendEmail({ to: recipient, listings: toNotify });
    } catch (err) {
      logger.error('Echec email:', err.message);
    }
    try {
      await sendTelegram({ listings: toNotify });
    } catch (err) {
      logger.error('Echec Telegram:', err.message);
    }
  } else {
    logger.ok('Aucune nouveaute a notifier.');
  }

  saveJson(STATE_PATH, state);
  logger.info('Etat sauvegarde (state/seen.json).');
}

main().catch((err) => {
  logger.error('Erreur fatale:', err?.stack || err?.message || err);
  process.exit(1);
});
