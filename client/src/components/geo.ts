// Mapa equirretangular: lon -180..180 → x 0..100%, lat 90..-90 → y 0..100%
export const WORLD_MAP_SRC = '/img/world-map.svg';

export function toPct(lat: number, lon: number): { x: number; y: number } {
  return { x: ((lon + 180) / 360) * 100, y: ((90 - lat) / 180) * 100 };
}

export function fromPct(x: number, y: number): { lat: number; lon: number } {
  return {
    lat: Math.max(-90, Math.min(90, 90 - (y / 100) * 180)),
    lon: Math.max(-180, Math.min(180, (x / 100) * 360 - 180)),
  };
}

export function formatKm(km: number): string {
  if (km < 1) return '< 1 km';
  return `${Math.round(km).toLocaleString('pt-BR')} km`;
}
