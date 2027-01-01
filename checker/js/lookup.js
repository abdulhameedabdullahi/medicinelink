/**
 * Pure NAFDAC register lookup. No DOM, no fetch: the register is passed in.
 */

export const NAFDAC_NUMBER_PATTERN = /^[A-Za-z0-9-]+$/;
export const NAFDAC_NUMBER_MAX_LENGTH = 16;
export const MAX_NUMBERS_PER_CALL = 10;

export function lookupProduct(register, { nafdac_number, medicine, strength, form }) {
  if (!register) return { status: 'error', message: 'Register not loaded' };

  const products = register.products;

  // Exact NAFDAC number match
  if (nafdac_number) {
    const exact = products.filter(p => p.nafdac_number?.toLowerCase() === nafdac_number.toLowerCase());
    if (exact.length === 1) {
      return buildResult(register, exact[0].status === 'expired' ? 'expired' : 'registered', exact);
    }
    if (exact.length > 1) return buildResult(register, 'ambiguous', exact);
  }

  // Name match
  if (medicine) {
    const q = medicine.toLowerCase();
    let matches = products.filter(p =>
      (p.product_name || '').toLowerCase().includes(q) ||
      p.active_ingredient?.toLowerCase().includes(q)
    );

    if (strength) {
      const sq = strength.toLowerCase().replace(/\s/g, '');
      const withStrength = matches.filter(p => p.strength?.toLowerCase().replace(/\s/g, '').includes(sq));
      if (withStrength.length) matches = withStrength;
    }

    if (form) {
      const fq = form.toLowerCase();
      const withForm = matches.filter(p => p.form?.toLowerCase() === fq);
      if (withForm.length) matches = withForm;
    }

    if (!matches.length) return buildResult(register, 'not_found', []);
    if (matches.length === 1) return buildResult(register, matches[0].status === 'expired' ? 'expired' : 'registered', matches);

    // All active → ambiguous; all expired → expired
    const active = matches.filter(m => m.status !== 'expired');
    if (!active.length) return buildResult(register, 'expired', matches);
    return buildResult(register, 'ambiguous', matches);
  }

  return buildResult(register, 'not_found', []);
}

function buildResult(register, status, matches) {
  return {
    status,
    matches: matches.map(m => ({
      nafdac_number: m.nafdac_number,
      product_name: m.product_name,
      active_ingredient: m.active_ingredient,
      strength: m.strength,
      form: m.form,
      holder: m.holder,
      status: m.status,
      expiry: m.expiry,
    })),
    snapshot_date: register?.snapshot_date,
    note: 'Registration status only. A registration in the register does not show where a particular pack came from.',
  };
}

/**
 * For the agent action. Skips invalid entries and never guesses.
 * Returns { results: [{ nafdac_number, status }], skipped }.
 */
export function checkNumbers(register, numbers) {
  if (!Array.isArray(numbers)) throw new Error('nafdac_numbers must be an array');
  if (numbers.length > MAX_NUMBERS_PER_CALL) {
    throw new Error(`At most ${MAX_NUMBERS_PER_CALL} NAFDAC numbers per call`);
  }

  const results = [];
  const seen = new Set();
  let skipped = 0;

  for (const entry of numbers) {
    if (typeof entry !== 'string') { skipped++; continue; }
    const n = entry.trim();
    if (!n || n.length > NAFDAC_NUMBER_MAX_LENGTH || !NAFDAC_NUMBER_PATTERN.test(n)) {
      skipped++;
      continue;
    }
    const key = n.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const { status } = lookupProduct(register, { nafdac_number: n });
    results.push({ nafdac_number: n, status });
  }

  return { results, skipped };
}

export const MAX_PRODUCT_MATCHES = 5;
const LOOKS_LIKE_NUMBER = /^[A-Za-z]{0,3}\d{1,3}-\d{2,6}[A-Za-z]?$/;

/**
 * For the find_product action: one product by NAFDAC number or by name.
 * Returns at most MAX_PRODUCT_MATCHES public register rows, and how many matched in all.
 * Register facts only: no advice, no "genuine" or "safe" verdict.
 */
export function findProducts(register, { query, strength } = {}) {
  const q = typeof query === 'string' ? query.trim() : '';
  if (!q) throw new Error('query is required');
  if (q.length > 100) throw new Error('query is too long');
  const s = typeof strength === 'string' && strength.trim() ? strength.trim().slice(0, 40) : undefined;
  const byNumber = LOOKS_LIKE_NUMBER.test(q);
  const r = lookupProduct(register, byNumber ? { nafdac_number: q } : { medicine: q, strength: s });
  if (r.status === 'error') throw new Error(r.message);
  return {
    status: r.status,
    searched_by: byNumber ? 'nafdac_number' : 'name',
    total_matches: r.matches.length,
    matches: r.matches.slice(0, MAX_PRODUCT_MATCHES).map((m) => ({
      nafdac_number: m.nafdac_number,
      product_name: m.product_name,
      strength: m.strength,
      form: m.form,
      holder: m.holder,
      status: m.status,
    })),
    snapshot_date: r.snapshot_date,
    note: 'Register facts from a snapshot of the NAFDAC public register. Registration does not show where a particular pack came from. No medical advice.',
  };
}
