// The visitor's place (Abuja (FCT), Kano, Kaduna or Lagos) and, optionally, their area.
// A search asks only the five pharmacies in that place, nearest first. The choice is
// remembered in this browser (localStorage), never sent anywhere.
//
// data/places.json is written by pharmacy-kit/build.js from the demo directory. Area
// coordinates are approximate (for distance only).

const KEY = 'ml_place';
export const MAX_PER_SEARCH = 5;
let directory = null;

export async function loadPlaces() {
  if (directory) return directory;
  const r = await fetch('data/places.json', { cache: 'no-store' });
  directory = await r.json();
  return directory;
}

/** { place, area } as saved, or null on a first visit. */
export function savedChoice() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    return v && typeof v.place === 'string' ? { place: v.place, area: typeof v.area === 'string' ? v.area : '' } : null;
  } catch { return null; }
}

export function saveChoice(choice) {
  try { localStorage.setItem(KEY, JSON.stringify({ place: choice.place, area: choice.area || '' })); } catch {}
}

export function placeById(dir, id) {
  return dir?.places.find((p) => p.id === id) || null;
}

/** km between two points. */
export function distanceKm(a, b) {
  if (![a?.lat, a?.lng, b?.lat, b?.lng].every((n) => Number.isFinite(Number(n)))) return null;
  const R = 6371; const rad = (d) => (Number(d) * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat); const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** The point distances are measured from: the chosen area, else the place's centre. */
export function originPoint(place, areaName) {
  const area = place?.areas.find((a) => a.name === areaName);
  if (area) return { lat: area.lat, lng: area.lng };
  const pts = place?.areas || [];
  if (!pts.length) return null;
  return { lat: pts.reduce((n, a) => n + a.lat, 0) / pts.length, lng: pts.reduce((n, a) => n + a.lng, 0) / pts.length };
}

/** The place's pharmacies, nearest first, at most MAX_PER_SEARCH. */
export function nearestPharmacies(place, areaName) {
  if (!place) return [];
  const from = originPoint(place, areaName);
  return place.pharmacies
    .map((p, i) => ({ ...p, distance_km: from ? distanceKm(from, p) : null, order: i }))
    .sort((a, b) => (a.distance_km ?? 0) - (b.distance_km ?? 0) || a.order - b.order)
    .slice(0, MAX_PER_SEARCH);
}

/** The peers a search uses: pharmacy_1..5 bound nearest first, then the checker. */
export function peersFor(place, areaName, checkerUrl) {
  const local = ['localhost', '127.0.0.1'].includes(globalThis.location?.hostname);
  const toLocal = (url) => (local ? url.replace(place.host, place.local) : url);
  const peers = nearestPharmacies(place, areaName).map((p, i) => {
    const base = toLocal(p.url);
    return {
      slot: `pharmacy_${i + 1}`, id: p.id, label: p.name, area: p.area, place: place.id, placeName: place.name,
      base, url: `${base}pharmacy`, origin: new URL(base).origin, lat: p.lat, lng: p.lng, distance_km: p.distance_km, pharmacy: true,
    };
  });
  if (checkerUrl) {
    const u = new URL(local ? checkerUrl.replace('https://ml-checker.netlify.app', 'http://localhost:8004') : checkerUrl);
    peers.push({ slot: 'nafdac_checker', label: 'NAFDAC Checker', base: new URL('./', u).href, url: u.href, origin: u.origin, pharmacy: false });
  }
  return peers;
}

/**
 * Bind the coordinator's link slots to these peers before a search. The runtime reads a
 * slot's link when the model calls it (Engine.resolveLink → network.getLink).
 */
export function bindLinks(engine, peers) {
  const network = engine?.top?.network;
  if (!network?.setLink) return false;
  for (const p of peers) network.setLink(p.slot, p.url);
  return true;
}
