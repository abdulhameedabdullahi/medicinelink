// The partner pharmacies this network names: slot (pharmacy_1…), label and origin.
// From the published links.json and the network's link_labels, so nothing is hard-coded.

let cache = null;

export async function loadPeers() {
  if (cache) return cache;
  const [links, network, config] = await Promise.all([
    fetch('links.json', { cache: 'no-store' }).then((r) => r.json()),
    fetch('medicinelink.network.json', { cache: 'no-store' }).then((r) => r.json()),
    fetch('config.json', { cache: 'no-store' }).then((r) => r.json()),
  ]);
  const bound = links?.networks?.medicinelink || {};
  const labels = network?.link_labels || {};
  const peers = Object.entries(bound).map(([slot, url]) => {
    const u = new URL(url);
    return { slot, label: labels[slot] || slot, origin: u.origin, base: new URL('./', u).href, pharmacy: /^pharmacy_\d+$/.test(slot) };
  });
  cache = { peers, holdsApi: config.holds_api };
  return cache;
}

export const peerByLabel = (peers, label) => peers.find((p) => p.label === label) || null;
export const peerBySlot = (peers, slot) => peers.find((p) => p.slot === slot) || null;

const squash = (s) => String(s ?? '').toLowerCase().replace(/\bkano\b/g, '').replace(/[^a-z0-9]+/g, '');

/**
 * The pharmacy a model-made row names. The row should give the tool name (pharmacy_1…);
 * a model may give the label instead, or a variant of it ("Fatima's Chemist, Kano").
 * Order: exact slot, exact label, then the same letters ignoring case, punctuation and
 * "Kano", then a label contained in the name. Null when nothing matches or two do.
 */
export function resolvePeer(peers, row) {
  const pharmacies = peers.filter((p) => p.pharmacy);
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
