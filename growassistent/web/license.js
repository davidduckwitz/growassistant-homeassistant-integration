// Lizenz-Stufen und Funktions-Matrix (rein, ohne Tauri/DOM – wiederverwendbar und testbar).
// Die Matrix liegt in data/license-features.json; das Rust-Backend bettet dieselbe Datei ein.

/** Rang einer Stufe in der Reihenfolge der Matrix (free=0 … admin=3); unbekannt → -1. */
export function tierRank(matrix, tier) {
  return matrix.tiers.findIndex((t) => t.id === tier);
}

export function tierName(matrix, tier) {
  return matrix.tiers.find((t) => t.id === tier)?.name ?? tier;
}

/** Mindeststufe einer Funktion (mit optionalen Überschreibungen {featureId: tier}). Unbekannte Funktion → 'admin'. */
export function requiredTier(matrix, feature, overrides = {}) {
  const o = overrides[feature];
  if (o && tierRank(matrix, o) >= 0) return o;
  return matrix.features[feature]?.min ?? 'admin';
}

/** Darf diese Stufe die Funktion nutzen? Admin darf immer alles. */
export function can(matrix, tier, feature, overrides = {}) {
  if (tier === 'admin') return true;
  const have = tierRank(matrix, tier);
  const need = tierRank(matrix, requiredTier(matrix, feature, overrides));
  return have >= 0 && need >= 0 && have >= need;
}

/** Hinweistext für gesperrte Funktionen, z. B. „Nur in der Light-Version verfügbar“. */
export function lockedText(matrix, feature, overrides = {}) {
  return `Nur in der ${tierName(matrix, requiredTier(matrix, feature, overrides))}-Version verfügbar`;
}

/** Überschreibungen bereinigen: nur bekannte Funktionen und Stufen (ohne 'admin', der Rang bleibt Admin-Werkzeugen vorbehalten). */
export function sanitizeOverrides(matrix, raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, tier] of Object.entries(raw)) {
    if (matrix.features[id] && tierRank(matrix, tier) >= 0 && matrix.features[id].min !== 'admin') out[id] = tier;
  }
  return out;
}

/** Anzeigedaten der Lizenz für die Oberfläche; `info` kommt vom Backend (license_get) oder ist leer (Free). */
export function licenseView(matrix, info) {
  const tier = info?.tier && tierRank(matrix, info.tier) >= 0 ? info.tier : 'free';
  return {
    tier,
    tierName: tierName(matrix, tier),
    name: info?.name ?? '',
    email: info?.email ?? '',
    id: info?.id ?? '',
    expires: info?.expires ?? null,
    expired: !!info?.expired,
  };
}
