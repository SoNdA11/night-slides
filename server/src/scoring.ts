/**
 * Calculate score based on speed.
 * Faster answer = more points. Multiplied by round multiplier.
 *
 * Tiers (seconds from round start):
 *   < 3s  → 500 base
 *   < 6s  → 350 base
 *   < 10s → 200 base
 *   else  → 100 base
 *
 * Streak bonus: +50 per consecutive correct answer (max +200)
 *
 * Final = (base + streakBonus) × multiplier
 */
export function calculateSpeedScore(
  correct: boolean,
  answerTimeMs: number | null,
  roundStartTimeMs: number,
  multiplier: number = 1,
  streak: number = 0,
): number {
  if (!correct) return 0;
  if (!answerTimeMs) return 0;

  const elapsed = (answerTimeMs - roundStartTimeMs) / 1000;
  let base: number;

  if (elapsed < 3) base = 500;
  else if (elapsed < 6) base = 350;
  else if (elapsed < 10) base = 200;
  else base = 100;

  const streakBonus = Math.min(streak * 50, 200);

  return (base + streakBonus) * multiplier;
}

// ─── Mapa (palpite por clique) ─────────────────────────────
const EARTH_RADIUS_KM = 6371;

export function haversineKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLon = toRad(bLon - aLon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Palpite "lat,lon" → coordenadas válidas, ou null. */
export function parseLatLon(answer: string | null): { lat: number; lon: number } | null {
  if (!answer) return null;
  const [a, b] = answer.split(',').map(Number);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  if (a < -90 || a > 90 || b < -180 || b > 180) return null;
  return { lat: a, lon: b };
}

/**
 * Pontos por distância, no espírito do GeoGuessr (decai exponencialmente):
 * 0 km → 600, 500 km → ~430, 1500 km → ~220, 4000 km → ~40.
 * (Teto um pouco acima da rodada de velocidade, porque o mapa é mais difícil.)
 * Final = pontos × multiplicador.
 */
export function mapScore(km: number, multiplier: number = 1): number {
  const base = Math.round(600 * Math.exp(-km / 1500));
  return base * multiplier;
}

/** Até onde um palpite no mapa conta como "acerto" (sequência, estatísticas). */
export const MAP_HIT_KM = 750;
