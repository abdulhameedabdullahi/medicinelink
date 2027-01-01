// The one place that words a NAFDAC register status, for every MedicineLink site.
// Source: shared/brand/register-wording.js (copied to every site by scripts/copy-brand.mjs).
//
// Rules: say "On the NAFDAC register (snapshot <date>)" or "Not found on the register". Never claim a pack is
// verified, authentic or safe: the register only lists registrations. While the register
// is the fictional sample (sample: true), never mention NAFDAC as the source.

/** "20 Dec 2026" from "2026-12-20"; the input unchanged when it is not a date. */
export function formatSnapshotDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return String(iso || '');
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** True when the register is the real NAFDAC snapshot. */
export function isRealRegister(meta) {
  return !!meta && meta.sample === false && !!meta.snapshot_date;
}

/** Label for one status: registered | expired | not_found | ambiguous | anything else. */
export function registerStatusLabel(meta, status) {
  if (isRealRegister(meta)) {
    const when = `(snapshot ${formatSnapshotDate(meta.snapshot_date)})`;
    return {
      registered: `On the NAFDAC register ${when}`,
      expired: `Registration expired on the NAFDAC register ${when}`,
      not_found: 'Not found on the register',
      ambiguous: `Several matches on the NAFDAC register ${when}`,
    }[status] || 'Not checked';
  }
  // While the register is the fictional sample, every badge says "Sample register".
  return {
    registered: 'Sample register: listed',
    expired: 'Sample register: expired',
    not_found: 'Sample register: not found',
    ambiguous: 'Sample register: several matches',
  }[status] || 'Not checked';
}
/** One sentence naming the register's source. */
export function registerSourceLine(meta) {
  if (isRealRegister(meta)) {
    return `NAFDAC public register (collected via Drug Check), snapshot from ${formatSnapshotDate(meta.snapshot_date)}. It may not show changes made since then.`;
  }
  return 'Sample register for the demo: invented numbers and fictional manufacturers, not NAFDAC data.';
}

/** What the register cannot tell, for disclaimers. */
export const REGISTER_LIMIT = 'Being on the register does not show where a particular pack came from. Check the batch number and expiry on the box.';
