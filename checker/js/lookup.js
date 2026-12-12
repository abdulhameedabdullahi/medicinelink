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
      p.product_name.toLowerCase().includes(q) ||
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
    note: 'Registration status only. This confirms the product is registered with NAFDAC, not that a particular pack is genuine.',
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
