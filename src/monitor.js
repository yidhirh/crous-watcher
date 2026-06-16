// Moteur de surveillance : boucle periodique, comparaison avec l'historique,
// detection des nouveautes / reouvertures, et envoi des notifications.

import { EventEmitter } from 'node:events';
import { config } from './config.js';
import { logger } from './logger.js';
import { resolveToolId, search } from './crousClient.js';
import { sendEmail } from './notify/email.js';
import { sendTelegram } from './notify/telegram.js';
import {
  getState,
  getSettings,
  setStatus,
  pushHistory,
  persist,
} from './store.js';

export const events = new EventEmitter();

let timer = null;
let inFlight = false;
let toolId = null;

function intervalMs() {
  const requested = Number(getSettings().intervalMinutes) || 7;
  const minutes = Math.max(config.minIntervalMinutes, requested);
  return minutes * 60 * 1000;
}

// Un logement "correspond" si (aucun mot-cle OU au moins un mot-cle present)
// et si le prix respecte le plafond eventuel.
function matches(listing, settings) {
  const { keywords = [], maxPrice } = settings;
  if (maxPrice != null && listing.price != null && listing.price > maxPrice) {
    return false;
  }
  const kw = keywords.map((k) => k.trim().toLowerCase()).filter(Boolean);
  if (kw.length === 0) return true;
  const haystack = [listing.title, listing.residence, listing.city, listing.address]
    .join(' ')
    .toLowerCase();
  return kw.some((k) => haystack.includes(k));
}

// Cle de campagne resolue (avec mise en cache).
async function ensureToolId() {
  if (toolId) return toolId;
  toolId = await resolveToolId(config.crousToolId);
  setStatus({ toolId });
  logger.info(`Campagne CROUS toolId = ${toolId}`);
  return toolId;
}

// Une verification complete.
export async function runCheck() {
  if (inFlight) {
    logger.warn('Verification deja en cours, on saute ce tour.');
    return;
  }
  inFlight = true;
  const state = getState();
  const settings = getSettings();

  try {
    const id = await ensureToolId();
    logger.watch(`Verification zone "${settings.cityLabel}" ...`);

    const { total, items } = await search({ toolId: id, bounds: settings.bounds });
    const matching = items.filter((l) => matches(l, settings));

    const now = new Date().toISOString();
    const seen = state.seen;
    const presentIds = new Set(items.map((l) => l.id));
    const toNotify = [];

    for (const l of matching) {
      const prev = seen[l.id];
      if (!prev) {
        // Nouveau logement jamais vu.
        seen[l.id] = {
          id: l.id,
          snapshot: l,
          available: l.available,
          firstSeen: now,
          lastSeen: now,
          notifiedAt: null,
        };
        if (l.available) {
          toNotify.push(l);
          seen[l.id].notifiedAt = now;
          pushHistory({ ...l, detectedAt: now, event: 'nouveau' });
        }
      } else {
        // Deja connu : on regarde s'il REDEVIENT disponible.
        const reopened = prev.available === false && l.available === true;
        prev.snapshot = l;
        prev.lastSeen = now;
        prev.available = l.available;
        if (reopened) {
          toNotify.push(l);
          prev.notifiedAt = now;
          pushHistory({ ...l, detectedAt: now, event: 'disponible-a-nouveau' });
        }
      }
    }

    // Les logements connus mais absents des resultats -> marques indisponibles,
    // afin de pouvoir re-notifier s'ils reapparaissent plus tard.
    for (const id2 of Object.keys(seen)) {
      if (!presentIds.has(id2) && seen[id2].available !== false) {
        seen[id2].available = false;
      }
    }

    setStatus({
      lastCheck: now,
      lastResultCount: matching.length,
      lastError: null,
      checksDone: (state.status.checksDone || 0) + 1,
    });

    if (toNotify.length > 0) {
      logger.alert(`${toNotify.length} logement(s) a notifier !`);
      await dispatchNotifications(toNotify, settings);
      setStatus({
        notificationsSent: (state.status.notificationsSent || 0) + toNotify.length,
      });
      events.emit('detections', toNotify);
    } else {
      logger.info(
        `Aucune nouveaute. ${matching.length} logement(s) correspondant(s) sur ${total} dans la zone.`
      );
    }

    events.emit('status', publicStatus());
    await persist();
  } catch (err) {
    logger.error('Echec de la verification:', err.message);
    setStatus({ lastError: err.message, lastCheck: new Date().toISOString() });
    events.emit('status', publicStatus());
    await persist();
  } finally {
    inFlight = false;
  }
}

async function dispatchNotifications(listings, settings) {
  // Email (best effort) + Telegram (best effort). Une panne d'un canal
  // n'empeche pas l'autre.
  try {
    await sendEmail({ to: settings.email, listings });
  } catch (err) {
    logger.error('Echec email:', err.message);
  }
  try {
    await sendTelegram({ listings });
  } catch (err) {
    logger.error('Echec Telegram:', err.message);
  }
}

export function start() {
  if (timer) return publicStatus();
  setStatus({ running: true, startedAt: new Date().toISOString(), lastError: null });
  logger.ok(
    `Surveillance DEMARREE (toutes les ${Math.max(
      config.minIntervalMinutes,
      getSettings().intervalMinutes
    )} min).`
  );
  // Verification immediate, puis a intervalle regulier.
  runCheck();
  timer = setInterval(runCheck, intervalMs());
  persist();
  events.emit('status', publicStatus());
  return publicStatus();
}

export function stop() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  setStatus({ running: false });
  logger.warn('Surveillance ARRETEE.');
  persist();
  events.emit('status', publicStatus());
  return publicStatus();
}

// Si l'intervalle change pendant la surveillance, on recree le timer.
export function rescheduleIfRunning() {
  if (timer) {
    clearInterval(timer);
    timer = setInterval(runCheck, intervalMs());
    logger.info('Intervalle de surveillance mis a jour.');
  }
}

export function isRunning() {
  return Boolean(timer);
}

export function publicStatus() {
  const s = getState().status;
  return {
    running: isRunning(),
    startedAt: s.startedAt,
    lastCheck: s.lastCheck,
    lastResultCount: s.lastResultCount,
    lastError: s.lastError,
    toolId: s.toolId,
    checksDone: s.checksDone,
    notificationsSent: s.notificationsSent,
    intervalMinutes: Math.max(config.minIntervalMinutes, getSettings().intervalMinutes),
  };
}
