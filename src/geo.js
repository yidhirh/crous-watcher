// Presets geographiques (bounding box) pour cibler une zone.
// Une "bounds" = [ouestLon, nordLat, estLon, sudLat], le meme format que
// l'API CROUS attend : deux coins (haut-gauche, bas-droite).
//
// Vous pouvez aussi saisir une zone personnalisee dans l'interface.

export const CITY_PRESETS = {
  'nancy-vandoeuvre': {
    label: 'Nancy + Vandœuvre-lès-Nancy (recommandé)',
    bounds: [6.05, 48.75, 6.30, 48.60],
    keywords: ['nancy', 'vandoeuvre', 'vandœuvre', 'crous', 'résidence'],
  },
  'vandoeuvre': {
    label: 'Vandœuvre-lès-Nancy',
    bounds: [6.13, 48.685, 6.205, 48.635],
    keywords: ['vandoeuvre', 'vandœuvre', 'nancy', 'crous'],
  },
  'nancy': {
    label: 'Nancy (ville)',
    bounds: [6.14, 48.71, 6.23, 48.67],
    keywords: ['nancy', 'crous', 'résidence'],
  },
  'metz': {
    label: 'Metz',
    bounds: [6.10, 49.16, 6.25, 49.08],
    keywords: ['metz', 'crous'],
  },
  'strasbourg': {
    label: 'Strasbourg',
    bounds: [7.68, 48.62, 7.82, 48.52],
    keywords: ['strasbourg', 'crous'],
  },
  'paris': {
    label: 'Paris',
    bounds: [2.22, 48.91, 2.47, 48.81],
    keywords: ['paris', 'crous'],
  },
};

export const DEFAULT_PRESET = 'nancy-vandoeuvre';

// Validation/normalisation d'une bounding box saisie manuellement.
export function normalizeBounds(b) {
  if (!Array.isArray(b) || b.length !== 4) return null;
  const nums = b.map(Number);
  if (nums.some((n) => !Number.isFinite(n))) return null;
  let [west, north, east, south] = nums;
  // On garantit ouest<est et nord>sud, quelle que soit la saisie.
  if (west > east) [west, east] = [east, west];
  if (south > north) [north, south] = [south, north];
  // Bornes plausibles pour la France metropolitaine.
  if (west < -10 || east > 12 || south < 40 || north > 53) return null;
  return [west, north, east, south];
}
