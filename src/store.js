// Persistance locale dans un simple fichier JSON (data/store.json).
// Contient : les parametres, le statut de la surveillance, la table
// anti-doublon "seen" et l'historique des detections/notifications.
//
// Ecriture atomique (fichier temporaire + rename) pour eviter la corruption.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CITY_PRESETS, DEFAULT_PRESET } from './geo.js';
import { config } from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '..', 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

function defaultState() {
  const preset = CITY_PRESETS[DEFAULT_PRESET];
  return {
    settings: {
      cityKey: DEFAULT_PRESET,
      cityLabel: preset.label,
      bounds: preset.bounds,
      keywords: preset.keywords,
      intervalMinutes: 7,
      email: config.defaultNotifyEmail || '',
      maxPrice: null, // en euros, null = pas de limite
    },
    status: {
      running: false,
      startedAt: null,
      lastCheck: null,
      lastResultCount: 0,
      lastError: null,
      toolId: null,
      checksDone: 0,
      notificationsSent: 0,
    },
    // seen[id] = { id, snapshot, available, firstSeen, lastSeen, notifiedAt }
    seen: {},
    // historique des evenements de detection (les plus recents en tete)
    history: [],
  };
}

let state = defaultState();

export async function load() {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const raw = await fs.readFile(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    // Fusion defensive pour rester compatible si le schema evolue.
    const base = defaultState();
    state = {
      settings: { ...base.settings, ...(parsed.settings || {}) },
      status: { ...base.status, ...(parsed.status || {}) },
      seen: parsed.seen || {},
      history: Array.isArray(parsed.history) ? parsed.history : [],
    };
  } catch (err) {
    if (err.code !== 'ENOENT') {
      // Fichier present mais illisible : on repart propre sans planter.
      // eslint-disable-next-line no-console
      console.warn('store.json illisible, reinitialisation:', err.message);
    }
    state = defaultState();
    await persist();
  }
  return state;
}

let writeQueue = Promise.resolve();
export function persist() {
  // On serialise les ecritures pour eviter les conflits.
  writeQueue = writeQueue.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tmp = `${STORE_PATH}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(state, null, 2), 'utf8');
    await fs.rename(tmp, STORE_PATH);
  }).catch((err) => {
    // eslint-disable-next-line no-console
    console.error('Echec ecriture store.json:', err.message);
  });
  return writeQueue;
}

export function getState() {
  return state;
}

export function getSettings() {
  return state.settings;
}

export function updateSettings(patch) {
  state.settings = { ...state.settings, ...patch };
  return state.settings;
}

export function setStatus(patch) {
  state.status = { ...state.status, ...patch };
  return state.status;
}

// Ajoute un evenement en tete d'historique (taille bornee).
export function pushHistory(event) {
  state.history.unshift(event);
  if (state.history.length > 200) state.history.length = 200;
}
