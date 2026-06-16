// Client de l'API publique de recherche CROUS.
//
//   POST https://trouverunlogement.lescrous.fr/api/fr/search/<toolId>
//   body: { location: [{lon,lat}(coin NO), {lon,lat}(coin SE)], ... }
//   reponse: { results: { total:{value}, items: [ ... ] } }
//
// Aucune authentification n'est requise : la recherche est publique.
// On reste respectueux : une seule requete par verification, User-Agent
// de navigateur standard, et on ne touche jamais a la reservation/login.

import { logger } from './logger.js';

const BASE = 'https://trouverunlogement.lescrous.fr';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

// Detecte l'identifiant de campagne (toolId) en lisant la page d'accueil.
// Il change a chaque nouvelle campagne (ex: 36, 41, 42...).
export async function detectToolId() {
  const res = await fetch(`${BASE}/`, {
    headers: { 'User-Agent': UA, Accept: 'text/html' },
  });
  if (!res.ok) throw new Error(`Page d'accueil CROUS: HTTP ${res.status}`);
  const html = await res.text();
  const m = html.match(/\/tools\/(\d+)\/search/);
  if (!m) throw new Error("Impossible de detecter le toolId sur la page d'accueil CROUS.");
  return parseInt(m[1], 10);
}

// Resout le toolId : valeur fixe depuis .env, ou auto-detection.
export async function resolveToolId(configured) {
  if (configured && configured !== 'auto') {
    const n = parseInt(configured, 10);
    if (Number.isFinite(n)) return n;
  }
  return detectToolId();
}

// Interroge l'API pour une zone donnee. bounds = [west, north, east, south].
export async function search({ toolId, bounds, page = 1, pageSize = 50 }) {
  const [west, north, east, south] = bounds;
  const body = {
    idTool: toolId,
    need_aggregation: false,
    page,
    pageSize,
    sort: '',
    type: null,
    occupationModes: [],
    // Coin haut-gauche (Nord-Ouest) puis coin bas-droite (Sud-Est).
    location: [
      { lon: west, lat: north },
      { lon: east, lat: south },
    ],
    residence: null,
    precision: 6,
    equipment: [],
    price: { min: 0, max: 100000 },
  };

  const res = await fetch(`${BASE}/api/fr/search/${toolId}`, {
    method: 'POST',
    headers: {
      'User-Agent': UA,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Origin: BASE,
      Referer: `${BASE}/tools/${toolId}/search`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`API recherche CROUS: HTTP ${res.status} ${text.slice(0, 200)}`);
  }

  const data = await res.json();
  const results = data?.results || {};
  const items = Array.isArray(results.items) ? results.items : [];
  return {
    total: results.total?.value ?? items.length,
    items: items.map((it) => normalizeItem(it, toolId)),
  };
}

// Transforme un item brut de l'API en objet propre et stable pour l'app.
function normalizeItem(it, toolId) {
  const residence = it.residence || {};
  const address = residence.address || '';
  const city = parseCity(address) || residence?.entity?.name || '';

  // Loyer : occupationModes[].rent.min est en centimes d'euro.
  let price = null;
  if (Array.isArray(it.occupationModes) && it.occupationModes.length) {
    const rents = it.occupationModes
      .map((m) => m?.rent?.min)
      .filter((n) => Number.isFinite(n));
    if (rents.length) price = Math.round(Math.min(...rents)) / 100;
  }

  const areaMin = it?.area?.min ?? null;

  return {
    id: String(it.id),
    type: it.label || 'Logement',
    title: [it.label, residence.label].filter(Boolean).join(' — ') || `Logement #${it.id}`,
    residence: residence.label || '',
    city,
    address,
    price, // euros ou null
    area: Number.isFinite(areaMin) ? areaMin : null, // m2 ou null
    beds: it.bedCount ?? it.bedroomCount ?? null,
    available: it.available !== false && it.inUnavailabilityPeriod !== true,
    url: `${BASE}/tools/${toolId}/accommodations/${it.id}`,
    lat: residence?.location?.lat ?? null,
    lon: residence?.location?.lon ?? null,
  };
}

// "4 Allee Jean Rostand 91000 EVRY" -> "EVRY"
function parseCity(address) {
  if (!address) return '';
  const m = address.match(/\b\d{5}\b\s+(.+)$/);
  return m ? m[1].trim() : '';
}
