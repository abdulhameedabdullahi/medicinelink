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
