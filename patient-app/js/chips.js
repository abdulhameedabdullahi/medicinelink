// Sort/filter chips. They only drive the original #sort-select and
// #filter-instock controls; app.js keeps handling the "change" events.
const select = document.getElementById('sort-select');
const checkbox = document.getElementById('filter-instock');
const sortChips = document.querySelectorAll('.sort-chip[data-sort]');
const stockChip = document.getElementById('chip-instock');
const filterBtn = document.getElementById('btn-filter');
const resultsSection = document.getElementById('results-section');

function syncChips() {
  sortChips.forEach(c => c.setAttribute('aria-pressed', String(c.dataset.sort === select.value)));
  stockChip.setAttribute('aria-pressed', String(checkbox.checked));
}

sortChips.forEach(chip => {
  chip.addEventListener('click', () => {
    select.value = chip.dataset.sort;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    syncChips();
  });
});

stockChip.addEventListener('click', () => {
  checkbox.checked = !checkbox.checked;
  checkbox.dispatchEvent(new Event('change', { bubbles: true }));
  syncChips();
});

// Keep chips correct if the hidden controls are used directly.
select.addEventListener('change', syncChips);
checkbox.addEventListener('change', syncChips);

// The round filter button is disabled while the results section is hidden.
// Once results are visible it moves focus to the first chip.
function syncFilterBtn() {
  filterBtn.disabled = resultsSection.classList.contains('hidden');
}
new MutationObserver(syncFilterBtn).observe(resultsSection, { attributes: true, attributeFilter: ['class'] });
filterBtn.addEventListener('click', () => sortChips[0].focus());

syncChips();
syncFilterBtn();
