// The partners a search uses: the five pharmacies of the visitor's place, nearest first,
// bound to the network's slots pharmacy_1..5, then the NAFDAC checker. One shared array,
// refilled when the place or area changes, so every module sees the same list.

import { loadPlaces, savedChoice, saveChoice, placeById, peersFor, bindLinks } from './places.js';

let cache = null;
const peers = [];
const listeners = new Set();
let choice = null; // { place, area }
let checkerUrl = 'https://ml-checker.netlify.app/nafdac_checker';

export async function loadPeers() {
  if (cache) return cache;
  cache = (async () => {
    const [links, config, dir] = await Promise.all([
      fetch('links.json', { cache: 'no-store' }).then((r) => r.json()),
      fetch('config.json', { cache: 'no-store' }).then((r) => r.json()),
      loadPlaces(),
    ]);
    checkerUrl = links?.networks?.medicinelink?.nafdac_checker || checkerUrl;
    const saved = savedChoice();
    choice = saved && placeById(dir, saved.place) ? saved : { place: 'kano', area: '' };
    refill(dir);
    return { peers, holdsApi: config.holds_api, trustCheck: config.trust_check || null, places: dir };
  })();
  return cache;
}

function refill(dir) {
  const place = placeById(dir, choice.place);
  peers.splice(0, peers.length, ...peersFor(place, choice.area, checkerUrl));
  bindLinks(window.__nsweb?.engine, peers);
  for (const fn of listeners) fn(currentPlace(dir), choice);
}

let dirRef = null;
loadPlaces().then((d) => { dirRef = d; }).catch(() => {});
function currentPlace(dir = dirRef) { return placeById(dir, choice?.place); }

/** { place (object), area } for the current search. */
export function currentChoice() { return { place: currentPlace(), area: choice?.area || '' }; }

/** Change place and/or area: remembered in this browser, slots re-bound. */
export async function setChoice(next) {
  const { places } = await loadPeers();
  if (!placeById(places, next.place)) return;
  choice = { place: next.place, area: next.area || '' };
  saveChoice(choice);
  refill(places);
}

/** Call before each search: binds the slots to the current place's pharmacies. */
export function bindForSearch(engine) { return bindLinks(engine, peers); }

export function onPlaceChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export const peerByLabel = (list, label) => list.find((p) => p.label === label) || null;
export const peerBySlot = (list, slot) => list.find((p) => p.slot === slot) || null;

const squash = (s) => String(s ?? '').toLowerCase().replace(/\((demo|sample data)\)/g, '').replace(/\b(kano|abuja|fct|kaduna|lagos)\b/g, '').replace(/[^a-z0-9]+/g, '');

/**
 * The pharmacy a model-made row names. The row should give the tool name (pharmacy_1…);
 * a model may give the label instead, or a variant of it ("Fatima's Chemist, Kano").
 * Order: exact slot, exact label, then the same letters ignoring case, punctuation and
 * the place name, then a label contained in the name. Null when nothing matches or two do.
 */
export function resolvePeer(list, row) {
  const pharmacies = list.filter((p) => p.pharmacy);
  for (const v of [row?.pharmacy, row?.pharmacy_name]) {
    if (!v) continue;
    const bySlot = pharmacies.find((p) => p.slot === String(v).trim());
    if (bySlot) return bySlot;
    const byLabel = pharmacies.find((p) => p.label === v);
    if (byLabel) return byLabel;
    const q = squash(v);
    if (!q) continue;
    const same = pharmacies.filter((p) => squash(p.label) === q);
    if (same.length === 1) return same[0];
    const contained = pharmacies.filter((p) => q.includes(squash(p.label)));
    if (contained.length === 1) return contained[0];
  }
  return null;
}
