// Serveur web local : sert l'interface, expose l'API de configuration/controle
// et un flux SSE temps reel pour les notifications navigateur.

import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { config, emailConfigured, telegramConfigured } from './config.js';
import { logger } from './logger.js';
import { CITY_PRESETS, normalizeBounds } from './geo.js';
import {
  load,
  getState,
  getSettings,
  updateSettings,
  persist,
} from './store.js';
import {
  start,
  stop,
  runCheck,
  rescheduleIfRunning,
  publicStatus,
  events,
} from './monitor.js';
import { verifyEmail, sendEmail } from './notify/email.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

// --- Helpers ---------------------------------------------------------------

function capabilities() {
  return { email: emailConfigured(), telegram: telegramConfigured() };
}

// Validation + normalisation des parametres entrants.
function validateSettings(body) {
  const errors = [];
  const patch = {};

  if (body.cityKey !== undefined) {
    if (body.cityKey === 'custom') {
      const bounds = normalizeBounds(body.bounds);
      if (!bounds) {
        errors.push('Zone personnalisee invalide (bounds attendus: [ouest, nord, est, sud]).');
      } else {
        patch.cityKey = 'custom';
        patch.cityLabel = body.cityLabel?.trim() || 'Zone personnalisée';
        patch.bounds = bounds;
      }
    } else if (CITY_PRESETS[body.cityKey]) {
      const preset = CITY_PRESETS[body.cityKey];
      patch.cityKey = body.cityKey;
      patch.cityLabel = preset.label;
      patch.bounds = preset.bounds;
    } else {
      errors.push('Ville inconnue.');
    }
  }

  if (body.keywords !== undefined) {
    let kw = body.keywords;
    if (typeof kw === 'string') kw = kw.split(',');
    if (!Array.isArray(kw)) {
      errors.push('Mots-cles invalides.');
    } else {
      patch.keywords = kw.map((k) => String(k).trim()).filter(Boolean).slice(0, 30);
    }
  }

  if (body.intervalMinutes !== undefined) {
    const n = Number(body.intervalMinutes);
    if (!Number.isFinite(n) || n < 1) {
      errors.push('Frequence invalide.');
    } else {
      // Garde-fou anti-spam applique cote serveur.
      patch.intervalMinutes = Math.max(config.minIntervalMinutes, Math.round(n));
    }
  }

  if (body.email !== undefined) {
    const e = String(body.email).trim();
    if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) {
      errors.push('Adresse email invalide.');
    } else {
      patch.email = e;
    }
  }

  if (body.maxPrice !== undefined) {
    if (body.maxPrice === null || body.maxPrice === '') {
      patch.maxPrice = null;
    } else {
      const n = Number(body.maxPrice);
      if (!Number.isFinite(n) || n < 0) errors.push('Prix maximum invalide.');
      else patch.maxPrice = n;
    }
  }

  return { errors, patch };
}

// --- Routes API ------------------------------------------------------------

app.get('/api/state', (req, res) => {
  res.json({
    settings: getSettings(),
    status: publicStatus(),
    capabilities: capabilities(),
    minIntervalMinutes: config.minIntervalMinutes,
    presets: Object.fromEntries(
      Object.entries(CITY_PRESETS).map(([k, v]) => [k, { label: v.label, bounds: v.bounds }])
    ),
  });
});

app.post('/api/settings', async (req, res) => {
  const { errors, patch } = validateSettings(req.body || {});
  if (errors.length) return res.status(400).json({ ok: false, errors });
  updateSettings(patch);
  if (patch.intervalMinutes !== undefined) rescheduleIfRunning();
  await persist();
  logger.info('Parametres mis a jour.');
  res.json({ ok: true, settings: getSettings(), status: publicStatus() });
});

app.post('/api/start', async (req, res) => {
  // On peut accepter des parametres en meme temps que le demarrage.
  if (req.body && Object.keys(req.body).length) {
    const { errors, patch } = validateSettings(req.body);
    if (errors.length) return res.status(400).json({ ok: false, errors });
    updateSettings(patch);
    await persist();
  }
  res.json({ ok: true, status: start() });
});

app.post('/api/stop', (req, res) => {
  res.json({ ok: true, status: stop() });
});

app.post('/api/check-now', async (req, res) => {
  await runCheck();
  res.json({ ok: true, status: publicStatus() });
});

app.get('/api/listings', (req, res) => {
  const state = getState();
  const current = Object.values(state.seen)
    .filter((e) => e.available && e.snapshot)
    .map((e) => ({ ...e.snapshot, firstSeen: e.firstSeen }))
    .sort((a, b) => (a.firstSeen < b.firstSeen ? 1 : -1));
  res.json({
    current,
    history: state.history.slice(0, 60),
    status: publicStatus(),
  });
});

app.post('/api/test-email', async (req, res) => {
  try {
    await verifyEmail();
    const to = (req.body && req.body.email) || getSettings().email;
    await sendEmail({
      to,
      listings: [
        {
          title: 'Exemple — Studio T1 — Résidence CROUS Vandœuvre',
          residence: 'Résidence Universitaire (exemple)',
          city: 'Vandœuvre-lès-Nancy',
          address: 'Exemple, 54500 Vandœuvre-lès-Nancy',
          price: 285.5,
          area: 18,
          url: 'https://trouverunlogement.lescrous.fr/',
        },
      ],
    });
    res.json({ ok: true, message: `Email de test envoye a ${to}` });
  } catch (err) {
    logger.error('Test email:', err.message);
    res.status(400).json({ ok: false, error: err.message });
  }
});

// --- Flux temps reel (SSE) -------------------------------------------------

app.get('/api/events', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  res.write(`event: status\ndata: ${JSON.stringify(publicStatus())}\n\n`);

  const onStatus = (s) => res.write(`event: status\ndata: ${JSON.stringify(s)}\n\n`);
  const onDetections = (items) =>
    res.write(`event: detections\ndata: ${JSON.stringify(items)}\n\n`);
  events.on('status', onStatus);
  events.on('detections', onDetections);

  // Battement de coeur pour garder la connexion ouverte.
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);

  req.on('close', () => {
    clearInterval(ping);
    events.off('status', onStatus);
    events.off('detections', onDetections);
  });
});

// --- Demarrage -------------------------------------------------------------

async function main() {
  await load();
  const state = getState();

  logger.info('=== CROUS Watcher ===');
  logger.info(`Email configure : ${emailConfigured() ? 'oui' : 'non'}`);
  logger.info(`Telegram configure : ${telegramConfigured() ? 'oui' : 'non'}`);

  app.listen(config.port, () => {
    logger.ok(`Interface disponible sur http://localhost:${config.port}`);
  });

  // Reprise automatique si la surveillance etait active avant un redemarrage.
  if (state.status.running) {
    logger.info('Reprise automatique de la surveillance (etait active).');
    start();
  }
}

process.on('unhandledRejection', (err) => {
  logger.error('Promesse non geree:', err?.message || err);
});

main();
