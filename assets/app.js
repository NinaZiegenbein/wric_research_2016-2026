'use strict';

/* =================================================================
   Config
================================================================= */
const BUILD_VERSION = 'v17';
const DATA_URL = 'data_extraction_polished.csv?' + BUILD_VERSION;

const COLUMN_GROUPS = [
  { label: 'Publication', columns: ['Publication Year','Author','Title','Publication Title','Journal Abbreviation','Pages','Issue','Volume','Number Of Volumes','DOI'] },
  { label: 'Topic', columns: ['Field','Subfield (secondary)'] },
  { label: 'Population', columns: ['Population (n)','Population (gender)','Population (age)','Population (mean age)','Population (disease)','Population (comment)'] },
  { label: 'WRIC setup & location', columns: ['WRIC Location','WRIC City','Country','WRIC Institution','WRIC Model','PushPull','Manufacturer','Setup Paper'] },
  { label: 'Study design', columns: ['Study Protocol','Repeated Chamber Stays','Length of chamber stay','RICORS','Validation or Reproducibility Study','Validation Comment','Method/Validation Type','Subtype','Method/Validation Summary'] },
  { label: 'Data & software', columns: ['Code Availability','Data Availability','Availability Comment','Software','Data Processing (short)','Data Analysis (short)','Smoothing/Averaging Window','Data Processing (comment)'] },
];
const ALL_COLUMNS = COLUMN_GROUPS.flatMap(g => g.columns);

// Mirrors the pinned sidebar filters (Field, validation, data/code sharing) so what you can
// filter by default is also what you see by default; City/PushPull moved to the Columns menu
// since their filters are now on-demand too.
const DEFAULT_VISIBLE = ['Publication Year','Author','Title','Field','Country','Population (n)','Population (disease)','Validation or Reproducibility Study','Data Availability','Code Availability','DOI'];

const SHORT_LABELS = {
  'Validation or Reproducibility Study': 'Validation study',
  'Population (disease)': 'Health status',
  'Population (gender)': 'Sex',
  'Population (n)': 'N',
  'Population (mean age)': 'Mean age',
  'Population (age)': 'Age group',
  'Publication Year': 'Year',
  'Publication Title': 'Journal (full)',
  'Journal Abbreviation': 'Journal',
  'WRIC City': 'City',
  'WRIC Location': 'Location',
  'WRIC Institution': 'Institution',
  'Repeated Chamber Stays': 'Repeated stays',
};

const NUMERIC_COLUMNS = new Set(['Publication Year','Population (n)','Population (mean age)','Number Of Volumes','Volume','Issue']);

// Columns whose cells may hold several comma-separated values that each count as
// independent membership (e.g. "Obese, Pregnant", multicenter "Maastricht, Orlando").
// Confirmed against the data extraction notebook's own .str.split(",").explode()
// handling for these columns — anything with commas that are NOT a value list
// (e.g. "WRIC Institution", a single address string) is deliberately left out.
const MULTI_VALUE_FIELDS = new Set([
  'Subfield (secondary)',
  'Population (age)',
  'Population (disease)',
  'Study Protocol',
  'Software',
  'Data Processing (short)',
  'WRIC City',
  'Manufacturer',
]);

function valueTokensRaw(row, key) {
  const raw = (row[key] || '').trim();
  if (!raw) return [];
  if (MULTI_VALUE_FIELDS.has(key)) return raw.split(',').map(s => s.trim()).filter(Boolean);
  return [raw];
}

function valueTokens(row, key) {
  // "Field" means research area generally — a study's primary field plus every secondary
  // field it reports, matching how the paper's own Research Areas figure counts them — so
  // filtering/faceting/drilling down on Field catches a study whichever way it's tagged.
  // "Subfield (secondary)" stays available separately for anyone who wants just that facet.
  if (key === 'Field') {
    return [...new Set([...valueTokensRaw(row, 'Field'), ...valueTokensRaw(row, 'Subfield (secondary)')])];
  }
  return valueTokensRaw(row, key);
}

// Availability categories, ordered open -> closed, as used throughout the notebook's
// "Data and Code Availability" figures.
const AVAILABILITY_ORDER = ['Freely available', 'Available upon request', 'Not available', 'No statement'];

/* =================================================================
   Sidebar filters — a small set of defaults ("pinned") plus any the
   user adds on demand from the full pool. Every filter is either a
   multi-select checklist (any cardinality, OR within the list) or a
   segmented All/Yes/No control (for yes/no columns).
================================================================= */
const FILTER_DEFS = [
  { key: 'Field', label: 'Research area (primary + secondary)', type: 'checklist', pinned: true },
  { key: 'Validation or Reproducibility Study', label: 'Validation / reproducibility study', type: 'segmented', pinned: true },
  { key: 'RICORS', label: 'RICORS citation', type: 'segmented', pinned: true },
  { key: 'Data Availability', label: 'Data availability', type: 'checklist', pinned: true },
  { key: 'Code Availability', label: 'Code availability', type: 'checklist', pinned: true },

  { key: 'Country', label: 'Country', type: 'checklist', pinned: false },
  { key: 'Population (gender)', label: 'Population sex', type: 'checklist', pinned: false },
  { key: 'PushPull', label: 'Push/pull system', type: 'checklist', pinned: false },
  { key: 'Repeated Chamber Stays', label: 'Repeated chamber stays', type: 'segmented', pinned: false },
  { key: 'WRIC City', label: 'WRIC city', type: 'checklist', pinned: false },
  { key: 'WRIC Institution', label: 'WRIC institution', type: 'checklist', pinned: false },
  { key: 'Population (disease)', label: 'Population health status', type: 'checklist', pinned: false },
  { key: 'Population (age)', label: 'Population age group', type: 'checklist', pinned: false },
  { key: 'Subfield (secondary)', label: 'Subfield', type: 'checklist', pinned: false },
  { key: 'Manufacturer', label: 'Manufacturer', type: 'checklist', pinned: false },
  { key: 'Software', label: 'Software', type: 'checklist', pinned: false },
  { key: 'Study Protocol', label: 'Study protocol component', type: 'checklist', pinned: false },
  { key: 'Method/Validation Type', label: 'Method/validation type', type: 'checklist', pinned: false },
  { key: 'Subtype', label: 'Method/validation subtype', type: 'checklist', pinned: false },
  { key: 'Length of chamber stay', label: 'Length of chamber stay', type: 'checklist', pinned: false },
  { key: 'Data Processing (short)', label: 'Data processing technique', type: 'checklist', pinned: false },
];
const FILTER_DEF_BY_KEY = Object.fromEntries(FILTER_DEFS.map(d => [d.key, d]));
const DEFAULT_ACTIVE_FILTER_KEYS = FILTER_DEFS.filter(d => d.pinned).map(d => d.key);

// Table-header "filter this column" can be used on any column, including ones not in the
// curated FILTER_DEFS pool above (e.g. Journal, Software). The first time a column is used
// this way, a definition is synthesized and added to FILTER_DEFS/FILTER_DEF_BY_KEY so the
// rest of the filter system (sidebar, matching, persistence) treats it identically.
function getOrCreateFilterDef(key) {
  if (FILTER_DEF_BY_KEY[key]) return FILTER_DEF_BY_KEY[key];
  const def = { key, label: headerLabel(key), type: 'checklist', pinned: false };
  FILTER_DEF_BY_KEY[key] = def;
  FILTER_DEFS.push(def);
  return def;
}

function isColumnFiltered(key) {
  const def = FILTER_DEF_BY_KEY[key];
  if (!def || !state.activeFilterKeys.includes(key)) return false;
  const val = state.filterValues[key];
  return def.type === 'checklist' ? (val instanceof Set && val.size > 0) : (val && val !== 'all');
}

const CATEGORICAL_DIMENSIONS = [
  { key: 'Field', label: 'Research area' },
  { key: 'Subfield (secondary)', label: 'Subfield' },
  { key: 'Country', label: 'Country' },
  { key: 'WRIC City', label: 'WRIC city' },
  { key: 'WRIC Institution', label: 'WRIC institution' },
  { key: 'Population (gender)', label: 'Population sex' },
  { key: 'Population (disease)', label: 'Population health status' },
  { key: 'PushPull', label: 'Push/pull system' },
  { key: 'Manufacturer', label: 'Manufacturer' },
  { key: 'Software', label: 'Software' },
  { key: 'Study Protocol', label: 'Study protocol' },
  { key: 'Method/Validation Type', label: 'Method/validation type' },
  { key: 'Subtype', label: 'Method/validation subtype' },
  { key: 'Data Processing (short)', label: 'Data processing' },
  { key: 'Length of chamber stay', label: 'Length of chamber stay' },
  { key: 'RICORS', label: 'RICORS citation' },
  { key: 'Validation or Reproducibility Study', label: 'Validation study' },
  { key: 'Repeated Chamber Stays', label: 'Repeated chamber stays' },
  { key: 'Code Availability', label: 'Code availability' },
  { key: 'Data Availability', label: 'Data availability' },
  { key: 'Publication Year', label: 'Publication year' },
];

const HEATMAP_DIMENSIONS = CATEGORICAL_DIMENSIONS;
const BAR_DIMENSIONS = CATEGORICAL_DIMENSIONS;
const MAP_BREAKDOWN_DIMENSIONS = CATEGORICAL_DIMENSIONS.filter(d => d.key !== 'Country');

// Bubble positions in the assets/world.svg coordinate space (viewBox 0 0 1010 666).
// Most are the country path's own bounding-box center; US and Canada are manually
// overridden because their bbox centers land on outlying islands/arctic territory
// rather than the populated mainland.
const COUNTRY_COORDS = {
  'United States':  { code: 'us', cx: 205,   cy: 340 },
  'Canada':         { code: 'ca', cx: 185,   cy: 290 },
  'Japan':          { code: 'jp', cx: 853.1, cy: 356.6 },
  'Netherlands':    { code: 'nl', cx: 489.7, cy: 291.4 },
  'China':          { code: 'cn', cx: 767.4, cy: 348.2 },
  'Germany':        { code: 'de', cx: 504.2, cy: 295.3 },
  'Singapore':      { code: 'sg', cx: 766.3, cy: 459.2 },
  'Italy':          { code: 'it', cx: 510.1, cy: 333.2 },
  'France':         { code: 'fr', cx: 481.6, cy: 316.1 },
  'United Kingdom': { code: 'gb', cx: 465.9, cy: 274.3 },
  'Norway':         { code: 'no', cx: 525.1, cy: 219.1 },
  'Denmark':        { code: 'dk', cx: 507.6, cy: 272.2 },
  'Israel':         { code: 'il', cx: 573.3, cy: 370.3 },
  'Belgium':        { code: 'be', cx: 487.3, cy: 299.0 },
};
const WORLD_SVG_URL = 'assets/world.svg?' + BUILD_VERSION;
const WORLD_VIEWBOX = { w: 1010, h: 666 };

const SEQ_STEPS = ['--seq-100','--seq-150','--seq-200','--seq-250','--seq-300','--seq-350','--seq-400','--seq-450','--seq-500','--seq-550','--seq-600','--seq-650','--seq-700'];

const SVG_NS = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs) {
  const el = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const k in attrs) {
      if (attrs[k] != null) el.setAttribute(k, attrs[k]);
    }
  }
  return el;
}

/* =================================================================
   Visible error banner — so a failure is never silent, even without
   devtools open. Any uncaught error/rejection, plus explicit calls
   from risky code paths (exports, map load), surface here.
================================================================= */
let errorBannerEl = null;
function showErrorBanner(message) {
  if (!errorBannerEl) {
    errorBannerEl = document.createElement('div');
    errorBannerEl.style.cssText = [
      'position:fixed', 'left:12px', 'right:12px', 'bottom:12px', 'z-index:200',
      'background:#e34948', 'color:#fff', 'padding:12px 14px', 'border-radius:8px',
      'font:13px system-ui,-apple-system,"Segoe UI",sans-serif',
      'box-shadow:0 8px 24px rgba(0,0,0,.25)', 'display:flex', 'align-items:flex-start', 'gap:10px',
    ].join(';');
    const text = document.createElement('div');
    text.style.cssText = 'flex:1; white-space:pre-wrap; word-break:break-word;';
    text.id = 'errorBannerText';
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '✕';
    close.style.cssText = 'background:none;border:none;color:#fff;cursor:pointer;font-size:14px;line-height:1;padding:2px;';
    close.addEventListener('click', () => { errorBannerEl.hidden = true; });
    errorBannerEl.append(text, close);
    document.body.appendChild(errorBannerEl);
  }
  errorBannerEl.querySelector('#errorBannerText').textContent = message;
  errorBannerEl.hidden = false;
}
window.addEventListener('error', e => {
  showErrorBanner('Script error: ' + (e.message || e.error) + (e.filename ? ' (' + e.filename.split('/').pop() + ':' + e.lineno + ')' : ''));
});
window.addEventListener('unhandledrejection', e => {
  const reason = e.reason && e.reason.message ? e.reason.message : String(e.reason);
  showErrorBanner('Unhandled error: ' + reason);
});

/* =================================================================
   Helpers
================================================================= */
const $ = sel => document.querySelector(sel);
const $$ = sel => Array.from(document.querySelectorAll(sel));

function parseCSV(text) {
  const rows = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else {
      if (c === '"') inQuotes = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\r') { /* skip */ }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else field += c;
    }
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => !(r.length === 1 && r[0] === ''));
}

function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function relativeLuminance(hex) {
  hex = hex.replace('#', '');
  if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
  const r = parseInt(hex.substr(0, 2), 16) / 255;
  const g = parseInt(hex.substr(2, 2), 16) / 255;
  const b = parseInt(hex.substr(4, 2), 16) / 255;
  const lin = c => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function seqColor(ratio) {
  const idx = Math.max(0, Math.min(SEQ_STEPS.length - 1, Math.round(ratio * (SEQ_STEPS.length - 1))));
  return cssVar(SEQ_STEPS[idx]);
}

function headerLabel(col) { return SHORT_LABELS[col] || col; }

/* =================================================================
   State
================================================================= */
let data = [];
let dataYearMin = 2016, dataYearMax = 2026;
let staticChecklistOrder = {};

const state = {
  search: '',
  yearMin: null,
  yearMax: null,
  activeFilterKeys: DEFAULT_ACTIVE_FILTER_KEYS.slice(),
  filterValues: {}, // key -> Set (checklist) | 'all'|'yes'|'no' (segmented); filled in by initFilterValues()
  sortKey: 'Publication Year',
  sortDir: 'desc',
  page: 1,
  pageSize: 50,
  visibleColumns: new Set(DEFAULT_VISIBLE),
  view: 'table',
  chartType: 'heatmap',
  heatmapY: 'Field',
  heatmapX: 'Country',
  barDim: 'Field',
  mapBreakdown: 'Field',
  mapSelectedCountry: null,
  sampleSizeGroupBy: 'Repeated Chamber Stays',
  vizGroup: 'explore',
  paperFigureGroup: null, // set to PAPER_FIGURE_GROUP_ORDER[0] on first setupVizControls() call
  drillDown: [], // [{key, value}, ...] — set by chart click-to-filter, see drillDown()
};

function initFilterValues() {
  FILTER_DEFS.forEach(def => {
    if (state.filterValues[def.key] != null) return;
    state.filterValues[def.key] = def.type === 'checklist' ? new Set() : 'all';
  });
}

/* =================================================================
   Filtering
================================================================= */
function matchesFilters(row, exclude) {
  if (exclude !== 'search' && state.search) {
    const hay = [row['Title'], row['Author'], row['Publication Title'], row['WRIC Institution'], row['Country'], row['WRIC City']]
      .join(' ').toLowerCase();
    if (!hay.includes(state.search)) return false;
  }
  if (exclude !== 'year') {
    const y = parseInt(row['Publication Year'], 10);
    if (!isNaN(y) && (y < state.yearMin || y > state.yearMax)) return false;
  }
  for (const key of state.activeFilterKeys) {
    if (exclude === key) continue;
    const def = FILTER_DEF_BY_KEY[key];
    const val = state.filterValues[key];
    if (!def || val == null) continue;
    if (def.type === 'checklist') {
      if (val.size === 0) continue;
      if (!valueTokens(row, key).some(t => val.has(t))) return false;
    } else {
      if (val === 'all') continue;
      if ((row[key] || '').trim().toLowerCase() !== val) return false;
    }
  }
  return true;
}

function matchesDrillDown(row) {
  if (!state.drillDown.length) return true;
  return state.drillDown.every(({ key, value }) => {
    // A {min, max, label} value means a numeric-range drill-down (e.g. a dragged histogram
    // selection, or a lab-activity heatmap time period) on whichever column `key` names.
    if (value && typeof value === 'object' && 'min' in value && 'max' in value) {
      const n = parseFloat(row[key]);
      return !isNaN(n) && n >= value.min && n <= value.max;
    }
    if (key === 'Publication Year') {
      return (row['Publication Year'] || '').trim() === String(value);
    }
    const tokens = valueTokens(row, key);
    // "No statement" / "Not stated" / "Not mentioned" are derived labels the charts show for
    // blank cells (the raw data has nothing to split into a token there), so clicking them
    // has to match the absence of a value, not a literal string nothing in the data contains.
    if (!tokens.length && /^(no statement|not stated|not mentioned)$/i.test(value)) return true;
    return tokens.includes(value);
  });
}

function drillDownValueLabel(value) {
  return value && typeof value === 'object' ? value.label : value;
}

function getFiltered(exclude) {
  return data.filter(r => matchesFilters(r, exclude || null) && matchesDrillDown(r));
}

// Chart click-to-filter: clicking a heatmap cell, bar, map bubble, etc. does NOT touch the
// sidebar filters at all. It sets a separate "drill-down" condition — shown as a dismissible
// chip above the table — that ANDs on top of whatever the sidebar filters already are, and
// jumps to the Table view. This keeps chart clicks from silently rewriting a filter set the
// user curated themselves. Pass one or more [key, value] pairs (e.g. a heatmap cell passes
// both its row and column dimension).
function drillDown(...pairs) {
  hideTooltip(); // the clicked mark is about to be replaced by the table — don't leave its tooltip stuck on screen
  state.drillDown = pairs.map(([key, value]) => ({ key, value }));
  state.page = 1;
  update();
  const tableTab = $('.view-tab[data-view="table"]');
  if (tableTab) tableTab.click();
}

function clearDrillDown() {
  state.drillDown = [];
  state.page = 1;
  update();
}

function renderDrillDownChip() {
  const bar = $('#drillDownBar');
  if (!bar) return;
  bar.textContent = '';
  if (!state.drillDown.length) { bar.hidden = true; return; }
  bar.hidden = false;
  const chip = document.createElement('div');
  chip.className = 'drill-down-chip';
  const text = document.createElement('span');
  text.textContent = 'From chart: ' + state.drillDown.map(d => dimLabel(d.key) + ' = ' + drillDownValueLabel(d.value)).join(', ');
  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'drill-down-clear';
  clearBtn.setAttribute('aria-label', 'Clear chart filter');
  clearBtn.textContent = '✕';
  clearBtn.addEventListener('click', clearDrillDown);
  chip.append(text, clearBtn);
  bar.appendChild(chip);
}

function computeFacetCounts(key) {
  const subset = getFiltered(key);
  const counts = new Map();
  subset.forEach(r => valueTokens(r, key).forEach(v => counts.set(v, (counts.get(v) || 0) + 1)));
  return counts;
}

/* =================================================================
   Sorting
================================================================= */
function compareRows(a, b, key, dir) {
  const va = a[key], vb = b[key];
  if (NUMERIC_COLUMNS.has(key)) {
    const na = parseFloat(va), nb = parseFloat(vb);
    const aEmpty = va === '' || isNaN(na);
    const bEmpty = vb === '' || isNaN(nb);
    if (aEmpty && bEmpty) return 0;
    if (aEmpty) return 1;
    if (bEmpty) return -1;
    return dir === 'asc' ? na - nb : nb - na;
  }
  const sa = (va || '').toString(), sb = (vb || '').toString();
  if (!sa && !sb) return 0;
  if (!sa) return 1;
  if (!sb) return -1;
  return dir === 'asc' ? sa.localeCompare(sb) : sb.localeCompare(sa);
}

/* =================================================================
   Tooltip
================================================================= */
const tooltipEl = document.getElementById('tooltip');
function showTooltip(evt, primary, secondary) {
  tooltipEl.textContent = '';
  const strong = document.createElement('strong');
  strong.textContent = primary;
  tooltipEl.appendChild(strong);
  if (secondary) {
    tooltipEl.appendChild(document.createElement('br'));
    tooltipEl.appendChild(document.createTextNode(secondary));
  }
  tooltipEl.hidden = false;
  positionTooltip(evt);
}
function positionTooltip(evt) {
  const x = evt.clientX, y = evt.clientY;
  const pad = 14;
  let left = x + pad, top = y + pad;
  const rect = tooltipEl.getBoundingClientRect();
  if (left + rect.width > window.innerWidth - 8) left = x - rect.width - pad;
  if (top + rect.height > window.innerHeight - 8) top = y - rect.height - pad;
  tooltipEl.style.left = left + 'px';
  tooltipEl.style.top = top + 'px';
}
function hideTooltip() { tooltipEl.hidden = true; }

/* =================================================================
   Dynamic sidebar filters
================================================================= */
function computeStaticOrder(key) {
  const counts = new Map();
  data.forEach(r => valueTokens(r, key).forEach(v => counts.set(v, (counts.get(v) || 0) + 1)));
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]);
}

// Versioned so that changing the default pinned-filter set (FILTER_DEFS) doesn't get silently
// overridden forever by an older browser's stored list — bump the suffix whenever defaults change.
const ACTIVE_FILTERS_STORAGE_KEY = 'wric-filters-v2';
function persistActiveFilters() {
  try { localStorage.setItem(ACTIVE_FILTERS_STORAGE_KEY, JSON.stringify(state.activeFilterKeys)); } catch (e) {}
}
function loadPersistedActiveFilters() {
  try {
    const raw = localStorage.getItem(ACTIVE_FILTERS_STORAGE_KEY);
    if (!raw) return;
    const arr = JSON.parse(raw).filter(k => FILTER_DEF_BY_KEY[k]);
    if (arr.length) state.activeFilterKeys = arr;
  } catch (e) {}
}

function addFilter(key) {
  if (state.activeFilterKeys.includes(key)) return;
  state.activeFilterKeys.push(key);
  persistActiveFilters();
  renderDynamicFilters();
}
function removeFilter(key) {
  state.activeFilterKeys = state.activeFilterKeys.filter(k => k !== key);
  state.page = 1;
  persistActiveFilters();
  update();
}

function renderSegmentedControl(key) {
  const seg = document.createElement('div');
  seg.className = 'segmented';
  ['all', 'yes', 'no'].forEach(val => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'seg-btn' + (state.filterValues[key] === val ? ' is-active' : '');
    btn.textContent = val === 'all' ? 'All' : val === 'yes' ? 'Yes' : 'No';
    btn.addEventListener('click', () => {
      state.filterValues[key] = val;
      state.page = 1;
      update();
    });
    seg.appendChild(btn);
  });
  return seg;
}

function renderChecklistControl(key) {
  const container = document.createElement('div');
  container.className = 'checklist';
  if (!staticChecklistOrder[key]) staticChecklistOrder[key] = computeStaticOrder(key);
  const order = staticChecklistOrder[key];
  const counts = computeFacetCounts(key);
  const selected = state.filterValues[key];
  order.forEach(val => {
    const count = counts.get(val) || 0;
    const checked = selected.has(val);
    const row = document.createElement('label');
    row.className = 'check-row' + (checked ? ' is-checked' : '') + (count === 0 && !checked ? ' is-zero' : '');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = checked;
    cb.addEventListener('change', () => {
      if (cb.checked) selected.add(val); else selected.delete(val);
      state.page = 1;
      update();
    });
    const label = document.createElement('span');
    label.className = 'check-label';
    label.textContent = val;
    const cnt = document.createElement('span');
    cnt.className = 'check-count';
    cnt.textContent = String(count);
    row.append(cb, label, cnt);
    container.appendChild(row);
  });
  return container;
}

function renderDynamicFilters() {
  const container = $('#dynamicFilters');
  container.textContent = '';
  state.activeFilterKeys.forEach(key => {
    const def = FILTER_DEF_BY_KEY[key];
    if (!def) return;
    const group = document.createElement('div');
    group.className = 'filter-group';
    const headerRow = document.createElement('div');
    headerRow.className = 'filter-label-row';
    const label = document.createElement('label');
    label.className = 'filter-label';
    label.textContent = def.label;
    headerRow.appendChild(label);
    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'filter-remove-btn';
    removeBtn.title = 'Remove this filter';
    removeBtn.textContent = '×';
    removeBtn.addEventListener('click', () => removeFilter(key));
    headerRow.appendChild(removeBtn);
    group.appendChild(headerRow);
    group.appendChild(def.type === 'segmented' ? renderSegmentedControl(key) : renderChecklistControl(key));
    container.appendChild(group);
  });
  renderAddFilterPanel();
}

function renderAddFilterPanel() {
  const panel = $('#addFilterPanel');
  if (!panel) return;
  panel.textContent = '';
  const available = FILTER_DEFS.filter(d => !state.activeFilterKeys.includes(d.key));
  if (!available.length) {
    const empty = document.createElement('div');
    empty.className = 'add-filter-empty';
    empty.textContent = 'All available filters are already active.';
    panel.appendChild(empty);
    return;
  }
  available.forEach(def => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'add-filter-option';
    const label = document.createElement('span');
    label.textContent = def.label;
    btn.appendChild(label);
    btn.addEventListener('click', () => {
      addFilter(def.key);
      $('#addFilterDropdown').classList.remove('is-open');
    });
    panel.appendChild(btn);
  });
}

/* =================================================================
   Year slider
================================================================= */
function setupYearSlider() {
  const years = data.map(r => parseInt(r['Publication Year'], 10)).filter(y => !isNaN(y));
  dataYearMin = Math.min(...years);
  dataYearMax = Math.max(...years);
  state.yearMin = dataYearMin;
  state.yearMax = dataYearMax;

  const minInput = $('#yearMin'), maxInput = $('#yearMax');
  [minInput, maxInput].forEach(inp => { inp.min = dataYearMin; inp.max = dataYearMax; });
  minInput.value = dataYearMin;
  maxInput.value = dataYearMax;
  updateYearSliderUI();

  const onInput = (e) => {
    let a = parseInt(minInput.value, 10), b = parseInt(maxInput.value, 10);
    if (a > b) {
      if (e && e.target === minInput) { b = a; maxInput.value = b; }
      else { a = b; minInput.value = a; }
    }
    state.yearMin = a;
    state.yearMax = b;
    state.page = 1;
    updateYearSliderUI();
    update();
  };
  minInput.addEventListener('input', onInput);
  maxInput.addEventListener('input', onInput);
}

function updateYearSliderUI() {
  const min = dataYearMin, max = dataYearMax;
  const span = (max - min) || 1;
  const pctA = ((state.yearMin - min) / span) * 100;
  const pctB = ((state.yearMax - min) / span) * 100;
  const rangeEl = $('#yearSliderRange');
  rangeEl.style.left = pctA + '%';
  rangeEl.style.width = Math.max(0, pctB - pctA) + '%';
  $('#yearRangeLabel').textContent = state.yearMin + ' – ' + state.yearMax;
}

/* =================================================================
   Search
================================================================= */
function setupSearch() {
  let timer;
  $('#searchInput').addEventListener('input', e => {
    clearTimeout(timer);
    const val = e.target.value;
    timer = setTimeout(() => {
      state.search = val.trim().toLowerCase();
      state.page = 1;
      update();
    }, 120);
  });
}

/* =================================================================
   Reset
================================================================= */
function resetFilters() {
  state.search = '';
  $('#searchInput').value = '';
  state.yearMin = dataYearMin;
  state.yearMax = dataYearMax;
  $('#yearMin').value = dataYearMin;
  $('#yearMax').value = dataYearMax;
  updateYearSliderUI();
  state.activeFilterKeys = DEFAULT_ACTIVE_FILTER_KEYS.slice();
  FILTER_DEFS.forEach(def => {
    state.filterValues[def.key] = def.type === 'checklist' ? new Set() : 'all';
  });
  persistActiveFilters();
  state.drillDown = [];
  state.page = 1;
  update();
}

/* =================================================================
   Columns dropdown
================================================================= */
function persistColumns() {
  try { localStorage.setItem('wric-columns', JSON.stringify([...state.visibleColumns])); } catch (e) {}
}
function loadPersistedColumns() {
  try {
    const raw = localStorage.getItem('wric-columns');
    if (raw) {
      const arr = JSON.parse(raw).filter(c => ALL_COLUMNS.includes(c));
      if (arr.length) state.visibleColumns = new Set(arr);
    }
  } catch (e) {}
}

function setupColumnsPanel() {
  const panel = $('#columnsPanel');
  panel.textContent = '';
  COLUMN_GROUPS.forEach(group => {
    const title = document.createElement('div');
    title.className = 'col-group-title';
    title.textContent = group.label;
    panel.appendChild(title);
    group.columns.forEach(col => {
      const row = document.createElement('label');
      row.className = 'col-check-row';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = state.visibleColumns.has(col);
      cb.addEventListener('change', () => {
        if (cb.checked) state.visibleColumns.add(col); else state.visibleColumns.delete(col);
        persistColumns();
        renderTable();
      });
      const span = document.createElement('span');
      span.textContent = headerLabel(col);
      row.append(cb, span);
      panel.appendChild(row);
    });
  });
}

/* =================================================================
   Table
================================================================= */
function currentColumns() {
  return ALL_COLUMNS.filter(c => state.visibleColumns.has(c));
}

// Publication Year already has a dedicated range slider in the sidebar; a second,
// value-checklist filter on the same column would just be a confusing second UI for it.
const NO_HEADER_FILTER = new Set(['Publication Year']);

function renderTableHead() {
  const thead = $('#tableHead');
  thead.textContent = '';
  const tr = document.createElement('tr');
  currentColumns().forEach(col => {
    const th = document.createElement('th');
    th.className = state.sortKey === col ? 'is-sorted' : '';
    const inner = document.createElement('span');
    inner.className = 'th-inner';
    const label = document.createElement('span');
    label.textContent = headerLabel(col);
    inner.appendChild(label);

    if (!NO_HEADER_FILTER.has(col)) {
      const filterBtn = document.createElement('button');
      filterBtn.type = 'button';
      filterBtn.className = 'th-filter-btn' + (isColumnFiltered(col) ? ' is-active' : '');
      filterBtn.title = 'Filter ' + headerLabel(col);
      filterBtn.innerHTML = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="4 4 20 4 14 13 14 20 10 18 10 13 4 4"/></svg>';
      filterBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openColumnFilterPopover(col, filterBtn);
      });
      inner.appendChild(filterBtn);
    }

    const arrow = document.createElement('span');
    arrow.className = 'sort-arrow';
    arrow.textContent = state.sortKey === col ? (state.sortDir === 'asc' ? '▲' : '▼') : '▼';
    inner.appendChild(arrow);
    th.appendChild(inner);
    th.addEventListener('click', () => {
      if (state.sortKey === col) {
        state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
      } else {
        state.sortKey = col;
        state.sortDir = 'asc';
      }
      renderTable();
    });
    tr.appendChild(th);
  });
  thead.appendChild(tr);
}

/* =================================================================
   Excel-style column header filter popover
================================================================= */
let columnFilterPopoverEl = null;
let columnFilterOpenKey = null;

function closeColumnFilterPopover() {
  if (columnFilterPopoverEl) columnFilterPopoverEl.remove();
  columnFilterPopoverEl = null;
  columnFilterOpenKey = null;
}

function activateColumnFilterValue(key, def) {
  if (!state.activeFilterKeys.includes(key)) {
    state.activeFilterKeys.push(key);
    persistActiveFilters();
  }
  if (def.type === 'checklist' && !(state.filterValues[key] instanceof Set)) {
    state.filterValues[key] = new Set();
  }
}

function openColumnFilterPopover(key, anchorEl) {
  if (columnFilterOpenKey === key) { closeColumnFilterPopover(); return; }
  closeColumnFilterPopover();
  columnFilterOpenKey = key;

  const def = getOrCreateFilterDef(key);
  const panel = document.createElement('div');
  panel.className = 'column-filter-popover';

  if (def.type === 'segmented') {
    const seg = document.createElement('div');
    seg.className = 'segmented column-filter-segmented';
    ['all', 'yes', 'no'].forEach(val => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seg-btn' + (state.filterValues[key] === val ? ' is-active' : '');
      btn.textContent = val === 'all' ? 'All' : val === 'yes' ? 'Yes' : 'No';
      btn.addEventListener('click', () => {
        activateColumnFilterValue(key, def);
        state.filterValues[key] = val;
        state.page = 1;
        renderTable();
        renderDynamicFilters();
        closeColumnFilterPopover();
      });
      seg.appendChild(btn);
    });
    panel.appendChild(seg);
  } else {
    const searchWrap = document.createElement('div');
    searchWrap.className = 'column-filter-search';
    const search = document.createElement('input');
    search.type = 'text';
    search.placeholder = 'Search values…';
    searchWrap.appendChild(search);
    panel.appendChild(searchWrap);

    const list = document.createElement('div');
    list.className = 'column-filter-list checklist';
    panel.appendChild(list);

    const footer = document.createElement('div');
    footer.className = 'column-filter-footer';
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'link-btn';
    clearBtn.textContent = 'Clear filter';
    clearBtn.addEventListener('click', () => {
      if (state.filterValues[key] instanceof Set) state.filterValues[key].clear();
      state.page = 1;
      renderTable();
      renderDynamicFilters();
      renderColumnFilterList();
    });
    footer.appendChild(clearBtn);
    panel.appendChild(footer);

    function renderColumnFilterList() {
      list.textContent = '';
      if (!staticChecklistOrder[key]) staticChecklistOrder[key] = computeStaticOrder(key);
      const order = staticChecklistOrder[key];
      const counts = computeFacetCounts(key);
      const q = search.value.trim().toLowerCase();
      const selected = state.filterValues[key] instanceof Set ? state.filterValues[key] : new Set();
      const visible = order.filter(v => !q || v.toLowerCase().includes(q));
      if (!visible.length) {
        const empty = document.createElement('div');
        empty.className = 'add-filter-empty';
        empty.textContent = 'No matching values.';
        list.appendChild(empty);
      }
      visible.forEach(val => {
        const count = counts.get(val) || 0;
        const checked = selected.has(val);
        const row = document.createElement('label');
        row.className = 'check-row' + (checked ? ' is-checked' : '') + (count === 0 && !checked ? ' is-zero' : '');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = checked;
        cb.addEventListener('change', () => {
          activateColumnFilterValue(key, def);
          const set = state.filterValues[key];
          if (cb.checked) set.add(val); else set.delete(val);
          state.page = 1;
          renderTable();
          renderDynamicFilters();
        });
        const label = document.createElement('span');
        label.className = 'check-label';
        label.textContent = val;
        const cnt = document.createElement('span');
        cnt.className = 'check-count';
        cnt.textContent = String(count);
        row.append(cb, label, cnt);
        list.appendChild(row);
      });
    }
    search.addEventListener('input', renderColumnFilterList);
    renderColumnFilterList();
  }

  document.body.appendChild(panel);
  columnFilterPopoverEl = panel;

  const r = anchorEl.getBoundingClientRect();
  const panelWidth = Math.max(panel.offsetWidth, 220);
  let left = Math.min(r.left, window.innerWidth - panelWidth - 8);
  panel.style.left = Math.max(8, left) + 'px';
  panel.style.top = (r.bottom + 6) + 'px';

  const search = panel.querySelector('.column-filter-search input');
  if (search) search.focus();
}

function setupColumnFilterPopover() {
  document.addEventListener('click', e => {
    if (!columnFilterPopoverEl) return;
    if (columnFilterPopoverEl.contains(e.target)) return;
    if (e.target.closest && e.target.closest('.th-filter-btn')) return;
    closeColumnFilterPopover();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && columnFilterPopoverEl) closeColumnFilterPopover();
  });
}

function renderCell(row, col) {
  const td = document.createElement('td');
  if (col === 'Title') td.classList.add('col-Title');
  if (col === 'Author') td.classList.add('col-Author');
  if (NUMERIC_COLUMNS.has(col)) td.classList.add('col-num');

  if (col === 'DOI') {
    const v = (row['DOI'] || '').trim();
    if (!v) { td.classList.add('cell-empty'); td.textContent = '—'; return td; }
    const a = document.createElement('a');
    a.href = 'https://doi.org/' + encodeURIComponent(v).replace(/%2F/g, '/');
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.className = 'doi-link';
    a.textContent = 'View ↗';
    td.appendChild(a);
    return td;
  }

  const v = (row[col] || '').trim();
  if (!v) { td.classList.add('cell-empty'); td.textContent = '—'; }
  else td.textContent = v;
  return td;
}

let lastFiltered = [];

function renderTable() {
  renderTableHead();

  const filtered = getFiltered();
  filtered.sort((a, b) => compareRows(a, b, state.sortKey, state.sortDir));
  lastFiltered = filtered;

  $('#resultCount').textContent = filtered.length.toLocaleString();

  const emptyState = $('#emptyState');
  const tbody = $('#tableBody');
  tbody.textContent = '';

  if (filtered.length === 0) {
    emptyState.classList.add('is-visible');
    emptyState.hidden = false;
    $('#pagination').textContent = '';
    syncTableScrollMirrorWidth();
    return;
  }
  emptyState.classList.remove('is-visible');
  emptyState.hidden = true;

  const totalPages = Math.max(1, Math.ceil(filtered.length / state.pageSize));
  if (state.page > totalPages) state.page = totalPages;
  const start = (state.page - 1) * state.pageSize;
  const pageRows = filtered.slice(start, start + state.pageSize);
  const cols = currentColumns();

  const frag = document.createDocumentFragment();
  pageRows.forEach(row => {
    const tr = document.createElement('tr');
    cols.forEach(col => tr.appendChild(renderCell(row, col)));
    frag.appendChild(tr);
  });
  tbody.appendChild(frag);

  renderPagination(filtered.length, totalPages);
  syncTableScrollMirrorWidth();
}

function pageWindow(current, total) {
  const delta = 1;
  const range = [];
  for (let i = 1; i <= total; i++) {
    if (i === 1 || i === total || (i >= current - delta && i <= current + delta)) range.push(i);
  }
  const withDots = [];
  let prev = 0;
  range.forEach(p => {
    if (prev && p - prev > 1) withDots.push('…');
    withDots.push(p);
    prev = p;
  });
  return withDots;
}

function renderPagination(totalRows, totalPages) {
  const el = $('#pagination');
  el.textContent = '';
  if (totalPages <= 1) return;

  const mkBtn = (label, page, opts = {}) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'page-btn' + (opts.active ? ' is-active' : '');
    b.textContent = label;
    b.disabled = !!opts.disabled;
    if (!opts.disabled && !opts.active) {
      b.addEventListener('click', () => { state.page = page; renderTable(); });
    }
    return b;
  };

  el.appendChild(mkBtn('‹', state.page - 1, { disabled: state.page === 1 }));
  pageWindow(state.page, totalPages).forEach(p => {
    if (p === '…') {
      const span = document.createElement('span');
      span.className = 'page-ellipsis';
      span.textContent = '…';
      el.appendChild(span);
    } else {
      el.appendChild(mkBtn(String(p), p, { active: p === state.page }));
    }
  });
  el.appendChild(mkBtn('›', state.page + 1, { disabled: state.page === totalPages }));
}

function setupTableToolbar() {
  $('#pageSize').addEventListener('change', e => {
    state.pageSize = parseInt(e.target.value, 10);
    state.page = 1;
    renderTable();
  });
}

// A thin scrollbar mirrored above the table (see .table-scroll-mirror in styles.css) so the
// table can be scrolled sideways without first scrolling the page all the way down to it.
// Its width is kept equal to the real table's so dragging it scrolls the same distance.
let syncingTableScroll = false;
function syncTableScrollMirrorWidth() {
  const table = $('#dataTable'), inner = $('#tableScrollMirrorInner');
  if (!table || !inner) return;
  inner.style.width = table.scrollWidth + 'px';
}
function setupTableScrollMirror() {
  const mirror = $('#tableScrollMirror'), wrap = $('#tableWrap');
  if (!mirror || !wrap) return;
  mirror.addEventListener('scroll', () => {
    if (syncingTableScroll) return;
    syncingTableScroll = true;
    wrap.scrollLeft = mirror.scrollLeft;
    syncingTableScroll = false;
  });
  wrap.addEventListener('scroll', () => {
    if (syncingTableScroll) return;
    syncingTableScroll = true;
    mirror.scrollLeft = wrap.scrollLeft;
    syncingTableScroll = false;
  });
  window.addEventListener('resize', syncTableScrollMirrorWidth);
}

/* =================================================================
   Visualize: categories & crosstab
================================================================= */
// Every distinct value gets its own row/column/bar — this is the interactive explorer, not
// the paper's print figures, so long tails are shown in full rather than folded into "Other".
function buildCategories(rows, key) {
  const counts = new Map();
  rows.forEach(r => valueTokens(r, key).forEach(v => counts.set(v, (counts.get(v) || 0) + 1)));
  const labels = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]);
  const bucket = (v) => (v || '').trim() || null;
  return { labels, bucket };
}

function crosstab(rows, yKey, xKey) {
  const yCat = buildCategories(rows, yKey);
  const xCat = buildCategories(rows, xKey);
  const grid = new Map();
  let max = 0;
  let coveredRows = 0;
  rows.forEach(r => {
    const yTokens = [...new Set(valueTokens(r, yKey).map(t => yCat.bucket(t)).filter(t => t != null))];
    const xTokens = [...new Set(valueTokens(r, xKey).map(t => xCat.bucket(t)).filter(t => t != null))];
    if (!yTokens.length || !xTokens.length) return;
    coveredRows++;
    yTokens.forEach(y => xTokens.forEach(x => {
      const k = y + '␟' + x;
      const v = (grid.get(k) || 0) + 1;
      grid.set(k, v);
      if (v > max) max = v;
    }));
  });
  return { yLabels: yCat.labels, xLabels: xCat.labels, grid, max, coveredRows };
}

// Every distinct value gets its own bar, however long the tail — this is the interactive
// explorer, not the paper's print figures, so nothing is folded into "Other".
function topCategories(rows, key) {
  const counts = new Map();
  let missing = 0;
  rows.forEach(r => {
    const tokens = valueTokens(r, key);
    if (!tokens.length) { missing++; return; }
    tokens.forEach(v => counts.set(v, (counts.get(v) || 0) + 1));
  });
  let entries = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  // "Not stated" (missing data) always sits at the very bottom, never sorted by count — same
  // convention as "Other" used to follow, so a long tail of blanks never looks like the top
  // result. If the raw data already has a literal "Not stated" value (as opposed to a blank
  // cell), fold the missing-cell count into that existing entry instead of adding a second,
  // duplicate "Not stated" bar.
  if (missing > 0) {
    const existingIdx = entries.findIndex(e => e[0] === 'Not stated');
    if (existingIdx !== -1) {
      const [label, count] = entries.splice(existingIdx, 1)[0];
      entries.push([label, count + missing]);
    } else {
      entries.push(['Not stated', missing]);
    }
  }
  return entries;
}

/* =================================================================
   Visualize: shared chart chrome (SVG)
================================================================= */
const CHART_PAD = 16;

function newChartSvg(width, height) {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 ' + width + ' ' + height,
    width: Math.round(width),
    height: Math.round(height),
    class: 'chart-svg',
  });
  svg.appendChild(svgEl('rect', { x: 0, y: 0, width, height, fill: cssVar('--surface-1') }));
  return svg;
}

function chartTitleText(svg, text, x, y) {
  const t = svgEl('text', { x, y, 'font-size': 13, 'font-weight': 600, fill: cssVar('--text-primary'), 'font-family': 'system-ui, -apple-system, "Segoe UI", sans-serif' });
  t.textContent = text;
  svg.appendChild(t);
  return t;
}

function coverageNote(rows, coveredCount, dimLabels) {
  if (coveredCount < rows.length) {
    return 'Based on the ' + coveredCount.toLocaleString() + ' of ' + rows.length.toLocaleString() + ' filtered papers reporting ' + dimLabels + '.';
  }
  return '';
}

function showTooltipFromRect(evt, rectEl, primary, secondary) {
  const r = rectEl.getBoundingClientRect();
  showTooltip({ clientX: r.left + r.width / 2, clientY: r.top }, primary, secondary);
}

let measureCtx = null;
function textWidth(text, fontSize) {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  measureCtx.font = fontSize + 'px system-ui, -apple-system, "Segoe UI", sans-serif';
  return measureCtx.measureText(text).width;
}
function truncateToWidth(text, maxWidth, fontSize) {
  if (textWidth(text, fontSize) <= maxWidth) return text;
  let lo = 0, hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (textWidth(text.slice(0, mid) + '…', fontSize) <= maxWidth) lo = mid; else hi = mid - 1;
  }
  return text.slice(0, lo).trimEnd() + '…';
}

function renderEmpty(canvas, message) {
  canvas.textContent = '';
  const empty = document.createElement('div');
  empty.className = 'viz-empty';
  empty.textContent = message || 'No data to visualize for the current filters.';
  canvas.appendChild(empty);
}

/* =================================================================
   Visualize: heatmap
================================================================= */
function renderHeatmap(rows, opts) {
  opts = opts || {};
  const yKey = opts.y || state.heatmapY;
  const xKey = opts.x || state.heatmapX;
  const canvas = opts.container || $('#vizCanvas');
  canvas.textContent = '';

  const { yLabels, xLabels, grid, max, coveredRows } = crosstab(rows, yKey, xKey);
  if (!yLabels.length || !xLabels.length || rows.length === 0) {
    renderEmpty(canvas);
    return;
  }

  const rowLabelW = 150, cellW = 62, cellH = 30, colLabelH = 92, titleH = 30, legendH = 40;
  const plotW = xLabels.length * cellW;
  const plotH = yLabels.length * cellH;
  const width = CHART_PAD * 2 + rowLabelW + plotW;
  const height = CHART_PAD * 2 + titleH + colLabelH + plotH + legendH;
  const gridX0 = CHART_PAD + rowLabelW;
  const gridY0 = CHART_PAD + titleH + colLabelH;

  const svg = newChartSvg(width, height);
  chartTitleText(svg, (opts.title || (dimLabel(yKey) + '  ×  ' + dimLabel(xKey))), CHART_PAD, CHART_PAD + 12);

  const textColor = cssVar('--text-secondary');
  xLabels.forEach((x, i) => {
    const cx = gridX0 + i * cellW + cellW / 2;
    const t = svgEl('text', {
      x: cx, y: gridY0 - 8, 'font-size': 11, fill: textColor, 'text-anchor': 'start',
      transform: 'rotate(-50 ' + cx + ' ' + (gridY0 - 8) + ')',
    });
    t.textContent = truncateToWidth(x, colLabelH - 14, 11);
    t.appendChild(svgEl('title')).textContent = x;
    svg.appendChild(t);
  });

  yLabels.forEach((y, ri) => {
    const cy = gridY0 + ri * cellH + cellH / 2;
    const rt = svgEl('text', { x: gridX0 - 10, y: cy + 4, 'font-size': 11.5, fill: textColor, 'text-anchor': 'end' });
    rt.textContent = truncateToWidth(y, rowLabelW - 16, 11.5);
    rt.appendChild(svgEl('title')).textContent = y;
    svg.appendChild(rt);

    xLabels.forEach((x, ci) => {
      const count = grid.get(y + '␟' + x) || 0;
      const cellX = gridX0 + ci * cellW;
      const cellY = gridY0 + ri * cellH;
      const w = cellW - 2, h = cellH - 2;
      const hex = count === 0 ? cssVar('--surface-2') : seqColor(max > 0 ? count / max : 0);
      const clickable = count > 0 && y !== 'Other' && x !== 'Other';
      const rect = svgEl('rect', { x: cellX + 1, y: cellY + 1, width: w, height: h, rx: 3, fill: hex, class: 'chart-cell' + (clickable ? ' is-clickable' : '') });
      rect.setAttribute('tabindex', '0');
      rect.setAttribute('role', clickable ? 'button' : 'img');
      rect.setAttribute('aria-label', y + ' × ' + x + ': ' + count + ' papers' + (clickable ? ' — click to filter the table' : ''));
      const titleEl = svgEl('title');
      titleEl.textContent = y + ' × ' + x + ': ' + count + (count === 1 ? ' paper' : ' papers');
      rect.appendChild(titleEl);
      svg.appendChild(rect);

      if (count > 0 && cellW >= 28 && cellH >= 18) {
        const label = svgEl('text', {
          x: cellX + cellW / 2, y: cellY + cellH / 2 + 4, 'font-size': 11,
          'text-anchor': 'middle', fill: relativeLuminance(hex) > 0.45 ? '#0b0b0b' : '#ffffff',
          'font-variant-numeric': 'tabular-nums', style: 'pointer-events:none',
        });
        label.textContent = String(count);
        svg.appendChild(label);
      }

      const onEnter = (evt) => showTooltip(evt, count + (count === 1 ? ' paper' : ' papers'), y + '  ×  ' + x + (clickable ? ' (click to filter)' : ''));
      rect.addEventListener('pointermove', onEnter);
      rect.addEventListener('pointerenter', onEnter);
      rect.addEventListener('pointerleave', hideTooltip);
      rect.addEventListener('focus', () => showTooltipFromRect({}, rect, count + (count === 1 ? ' paper' : ' papers'), y + '  ×  ' + x));
      rect.addEventListener('blur', hideTooltip);
      if (clickable) {
        rect.addEventListener('click', () => drillDown([yKey, y], [xKey, x]));
        rect.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); drillDown([yKey, y], [xKey, x]); } });
      }
    });
  });

  const legendY = gridY0 + plotH + 28;
  const rampX0 = CHART_PAD;
  const swatchW = 16;
  const lowText = svgEl('text', { x: rampX0, y: legendY + 4, 'font-size': 11, fill: cssVar('--text-muted') });
  lowText.textContent = '0';
  svg.appendChild(lowText);
  SEQ_STEPS.forEach((step, i) => {
    svg.appendChild(svgEl('rect', { x: rampX0 + 18 + i * swatchW, y: legendY - 8, width: swatchW, height: 10, fill: cssVar(step) }));
  });
  const highText = svgEl('text', { x: rampX0 + 18 + SEQ_STEPS.length * swatchW + 8, y: legendY + 4, 'font-size': 11, fill: cssVar('--text-muted') });
  highText.textContent = max + (max === 1 ? ' paper' : ' papers');
  svg.appendChild(highText);

  canvas.appendChild(svg);

  const caption = document.createElement('div');
  caption.className = 'viz-caption';
  caption.textContent = (opts.caption || coverageNote(rows, coveredRows, dimLabel(yKey) + ' and ' + dimLabel(xKey))) + ' Click a cell to filter the table to that combination.';
  canvas.appendChild(caption);
}

/* =================================================================
   Visualize: bar chart
================================================================= */
function renderBarChart(rows, opts) {
  opts = opts || {};
  const dim = opts.dim || state.barDim;
  const canvas = opts.container || $('#vizCanvas');
  canvas.textContent = '';

  let entries;
  if (opts.order) {
    // Fixed category order (e.g. duration-ordered "Length of chamber stay"), zero-count
    // categories included, no "Other" bucket — matches the exact paper figure. Anything
    // blank or not in the known order folds into the trailing "Not mentioned" bucket.
    const orderSet = new Set(opts.order);
    const emptyLabel = opts.emptyLabel || 'Not mentioned';
    const counts = new Map();
    rows.forEach(r => {
      const tokens = valueTokens(r, dim);
      if (!tokens.length) { counts.set(emptyLabel, (counts.get(emptyLabel) || 0) + 1); return; }
      tokens.forEach(v => {
        const label = orderSet.has(v) ? v : emptyLabel;
        counts.set(label, (counts.get(label) || 0) + 1);
      });
    });
    entries = opts.order.map(label => [label, counts.get(label) || 0]);
    if (counts.has(emptyLabel)) entries.push([emptyLabel, counts.get(emptyLabel)]);
  } else {
    entries = topCategories(rows, dim);
  }
  if (!entries.length) {
    renderEmpty(canvas);
    return;
  }

  // Every row now lands in some bucket (a real category, "Other", or "Not stated"/
  // "Not mentioned"), so the chart never has to say "based on a subset" any more.
  const coveredRows = rows.length;
  const max = Math.max(1, ...entries.map(e => e[1]));

  const labelW = 190, valueW = 44, trackW = 420, rowH = 28, titleH = 30;
  const width = CHART_PAD * 2 + labelW + trackW + valueW;
  const height = CHART_PAD * 2 + titleH + entries.length * rowH;
  const trackX0 = CHART_PAD + labelW;

  const svg = newChartSvg(width, height);
  chartTitleText(svg, opts.title || dimLabel(dim), CHART_PAD, CHART_PAD + 12);

  entries.forEach(([label, count], i) => {
    const rowY = CHART_PAD + titleH + i * rowH;
    const barH = 18;
    const barY = rowY + (rowH - barH) / 2;

    const lbl = svgEl('text', { x: trackX0 - 10, y: barY + barH / 2 + 4, 'font-size': 12, 'text-anchor': 'end', fill: cssVar('--text-secondary') });
    lbl.textContent = truncateToWidth(label, labelW - 16, 12);
    lbl.appendChild(svgEl('title')).textContent = label;
    svg.appendChild(lbl);

    svg.appendChild(svgEl('rect', { x: trackX0, y: barY, width: trackW, height: barH, rx: 4, fill: cssVar('--surface-2') }));

    const barW = max > 0 ? (count / max) * trackW : 0;
    const clickable = count > 0 && label !== 'Other'; // "Not stated"/"Not mentioned" IS clickable — it's a well-defined value (blank), unlike the ambiguous "Other" merge
    const bar = svgEl('rect', { x: trackX0, y: barY, width: Math.max(barW, count > 0 ? 3 : 0), height: barH, rx: 4, fill: cssVar('--seq-450'), class: 'chart-cell' + (clickable ? ' is-clickable' : '') });
    bar.setAttribute('tabindex', '0');
    bar.setAttribute('role', clickable ? 'button' : 'img');
    bar.setAttribute('aria-label', label + ': ' + count + ' papers' + (clickable ? ' — click to filter the table' : ''));
    const titleEl = svgEl('title');
    titleEl.textContent = label + ': ' + count + (count === 1 ? ' paper' : ' papers');
    bar.appendChild(titleEl);
    svg.appendChild(bar);

    const val = svgEl('text', { x: trackX0 + trackW + 8, y: barY + barH / 2 + 4, 'font-size': 12, fill: cssVar('--text-secondary'), 'font-variant-numeric': 'tabular-nums' });
    val.textContent = String(count);
    svg.appendChild(val);

    const onEnter = (evt) => showTooltip(evt, count + (count === 1 ? ' paper' : ' papers'), label + (clickable ? ' (click to filter)' : ''));
    bar.addEventListener('pointermove', onEnter);
    bar.addEventListener('pointerenter', onEnter);
    bar.addEventListener('pointerleave', hideTooltip);
    bar.addEventListener('focus', () => showTooltipFromRect({}, bar, count + (count === 1 ? ' paper' : ' papers'), label));
    bar.addEventListener('blur', hideTooltip);
    if (clickable) {
      bar.addEventListener('click', () => drillDown([dim, label]));
      bar.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); drillDown([dim, label]); } });
    }
  });

  canvas.appendChild(svg);

  const caption = document.createElement('div');
  caption.className = 'viz-caption';
  const prefixNote = opts.caption || coverageNote(rows, coveredRows, dimLabel(dim));
  caption.textContent = (prefixNote ? prefixNote + ' ' : '') + 'Click a bar to filter the table.';
  canvas.appendChild(caption);
}

/* =================================================================
   Visualize: research areas (primary + secondary field, stacked)
   The paper's own "Research Areas" figure groups areas below 4% into "Other" to keep a print
   figure short; the interactive version here shows every area individually instead.
================================================================= */
function fieldsChartData(rows) {
  const total = rows.length;
  const primary = new Map(), secondary = new Map();
  rows.forEach(r => {
    const f = (r['Field'] || '').trim();
    if (f) primary.set(f, (primary.get(f) || 0) + 1);
    valueTokens(r, 'Subfield (secondary)').forEach(s => secondary.set(s, (secondary.get(s) || 0) + 1));
  });
  const keys = new Set([...primary.keys(), ...secondary.keys()]);
  const entries = [...keys].map(field => {
    const p = primary.get(field) || 0, s = secondary.get(field) || 0;
    return { field, primary: p, secondary: s, total: p + s };
  });
  entries.sort((a, b) => b.total - a.total || b.primary - a.primary);
  return { entries, total };
}

function renderFieldsChart(rows, container) {
  const canvas = container || $('#vizCanvas');
  canvas.textContent = '';

  const { entries, total } = fieldsChartData(rows);
  if (!entries.length) {
    renderEmpty(canvas);
    return;
  }

  const displayRows = entries.slice().reverse(); // largest first, top-to-bottom

  const labelW = 170, valueW = 90, trackW = 360, rowH = 26, titleH = 30, legendH = 34;
  const width = CHART_PAD * 2 + labelW + trackW + valueW;
  const height = CHART_PAD * 2 + titleH + displayRows.length * rowH + legendH;
  const trackX0 = CHART_PAD + labelW;
  const maxTotal = Math.max(1, ...displayRows.map(r => r.total));

  const svg = newChartSvg(width, height);
  chartTitleText(svg, 'Research areas (primary + secondary)', CHART_PAD, CHART_PAD + 12);

  const primaryColor = cssVar('--chart-primary'), secondaryColor = cssVar('--chart-secondary');

  displayRows.forEach((row, i) => {
    const rowY = CHART_PAD + titleH + i * rowH;
    const barH = 16;
    const barY = rowY + (rowH - barH) / 2;

    const lbl = svgEl('text', { x: trackX0 - 10, y: barY + barH / 2 + 4, 'font-size': 11.5, 'text-anchor': 'end', fill: cssVar('--text-secondary') });
    lbl.textContent = truncateToWidth(row.field, labelW - 16, 11.5);
    lbl.appendChild(svgEl('title')).textContent = row.field;
    svg.appendChild(lbl);

    const pW = (row.primary / maxTotal) * trackW;
    const sW = (row.secondary / maxTotal) * trackW;

    const group = svgEl('g', { class: 'chart-cell is-clickable' });
    group.setAttribute('tabindex', '0');
    group.setAttribute('role', 'button');
    group.setAttribute('aria-label', row.field + ': ' + row.total + ' studies — click to filter the table');
    const titleEl = svgEl('title');
    titleEl.textContent = row.field + ': ' + row.primary + ' primary, ' + row.secondary + ' secondary (' + row.total + ' total)';
    group.appendChild(titleEl);

    if (pW > 0) group.appendChild(svgEl('rect', { x: trackX0, y: barY, width: Math.max(pW, 2), height: barH, fill: primaryColor }));
    if (sW > 0) group.appendChild(svgEl('rect', { x: trackX0 + pW + (pW > 0 ? 1 : 0), y: barY, width: Math.max(sW, 2), height: barH, fill: secondaryColor }));
    svg.appendChild(group);

    const pct = total > 0 ? (row.total / total * 100).toFixed(1) : '0.0';
    const val = svgEl('text', { x: trackX0 + trackW + 8, y: barY + barH / 2 + 4, 'font-size': 11.5, fill: cssVar('--text-secondary'), 'font-variant-numeric': 'tabular-nums' });
    val.textContent = row.total + ' (' + pct + '%)';
    svg.appendChild(val);

    const onEnter = (evt) => showTooltip(evt, row.total + (row.total === 1 ? ' study' : ' studies'), row.field + ' — ' + row.primary + ' primary, ' + row.secondary + ' secondary');
    group.addEventListener('pointermove', onEnter);
    group.addEventListener('pointerenter', onEnter);
    group.addEventListener('pointerleave', hideTooltip);
    group.addEventListener('focus', () => showTooltipFromRect({}, group, row.total + (row.total === 1 ? ' study' : ' studies'), row.field));
    group.addEventListener('blur', hideTooltip);
    group.addEventListener('click', () => drillDown(['Field', row.field]));
    group.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); drillDown(['Field', row.field]); } });
  });

  const legendY = CHART_PAD + titleH + displayRows.length * rowH + 18;
  const legend = [['Primary area', primaryColor], ['Secondary area', secondaryColor]];
  let lx = CHART_PAD;
  legend.forEach(([label, color]) => {
    svg.appendChild(svgEl('rect', { x: lx, y: legendY - 9, width: 12, height: 12, rx: 2, fill: color }));
    const t = svgEl('text', { x: lx + 17, y: legendY + 1, 'font-size': 11, fill: cssVar('--text-secondary') });
    t.textContent = label;
    svg.appendChild(t);
    lx += 17 + textWidth(label, 11) + 20;
  });

  canvas.appendChild(svg);

  const caption = document.createElement('div');
  caption.className = 'viz-caption';
  caption.textContent = 'Each study counts once toward its primary field and once toward every secondary field it reports, so totals can exceed the filtered paper count. Click a field to filter the table by primary field.';
  canvas.appendChild(caption);
}

/* =================================================================
   Visualize: sample size by group (log-scale box + strip plot)
   Matches the notebook's "Sample size by repeated chamber stays" main panel figure,
   generalised to any grouping dimension.
================================================================= */
function quantile(sorted, q) {
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos), rest = pos - base;
  return sorted[base + 1] !== undefined ? sorted[base] + rest * (sorted[base + 1] - sorted[base]) : sorted[base];
}

function renderSampleSizeChart(rows, groupByOverride, container) {
  const canvas = container || $('#vizCanvas');
  canvas.textContent = '';

  const groupKey = groupByOverride || state.sampleSizeGroupBy;
  const entries = topCategories(rows.filter(r => parseFloat(r['Population (n)']) > 0), groupKey);
  const groups = entries.map(([label]) => {
    const values = rows
      .filter(r => valueTokens(r, groupKey).includes(label))
      .map(r => parseFloat(r['Population (n)']))
      .filter(v => !isNaN(v) && v > 0)
      .sort((a, b) => a - b);
    return { label, values };
  }).filter(g => g.values.length > 0);

  if (!groups.length) {
    renderEmpty(canvas, 'No studies with a reported sample size for this grouping.');
    return;
  }

  const allValues = groups.flatMap(g => g.values);
  const domainMin = Math.min(...allValues), domainMax = Math.max(...allValues);
  const logMin = Math.floor(Math.log10(domainMin));
  let logMax = Math.ceil(Math.log10(domainMax));
  if (logMax <= logMin) logMax = logMin + 1;

  const titleH = 30, colW = 90, plotH = 320, axisW = 50, legendH = 10;
  const width = CHART_PAD * 2 + axisW + groups.length * colW;
  const height = CHART_PAD * 2 + titleH + plotH + 50 + legendH;
  const plotX0 = CHART_PAD + axisW, plotY0 = CHART_PAD + titleH;

  const svg = newChartSvg(width, height);
  chartTitleText(svg, 'Sample size by ' + dimLabel(groupKey).toLowerCase(), CHART_PAD, CHART_PAD + 12);

  const yForValue = (v) => plotY0 + plotH - ((Math.log10(v) - logMin) / (logMax - logMin)) * plotH;

  // Log-scale gridlines at each power of ten in range
  for (let p = logMin; p <= logMax; p++) {
    const v = Math.pow(10, p);
    const y = yForValue(v);
    svg.appendChild(svgEl('line', { x1: plotX0, y1: y, x2: plotX0 + groups.length * colW, y2: y, stroke: cssVar('--gridline'), 'stroke-width': 1 }));
    const t = svgEl('text', { x: plotX0 - 8, y: y + 4, 'font-size': 10.5, 'text-anchor': 'end', fill: cssVar('--text-muted'), 'font-variant-numeric': 'tabular-nums' });
    t.textContent = v >= 1000 ? v.toExponential(0).replace('+', '') : String(v);
    svg.appendChild(t);
  }

  const boxColor = cssVar('--chart-primary'), dotColor = cssVar('--chart-primary'), lineColor = cssVar('--text-secondary');

  groups.forEach((g, i) => {
    const cx = plotX0 + i * colW + colW / 2;
    const vals = g.values;
    const q1 = quantile(vals, 0.25), median = quantile(vals, 0.5), q3 = quantile(vals, 0.75);
    const iqr = q3 - q1;
    const lowBound = Math.max(vals[0], q1 - 1.5 * iqr);
    const highBound = Math.min(vals[vals.length - 1], q3 + 1.5 * iqr);
    const whiskerLow = Math.min(...vals.filter(v => v >= lowBound));
    const whiskerHigh = Math.max(...vals.filter(v => v <= highBound));

    const boxW = 44;
    const yQ1 = yForValue(q1), yQ3 = yForValue(q3), yMed = yForValue(median);
    const yWLow = yForValue(whiskerLow), yWHigh = yForValue(whiskerHigh);

    const clickable = true; // drillDown() handles any dimension, including Publication Year
    const group = svgEl('g', { class: clickable ? 'chart-cell is-clickable' : '' });
    if (clickable) {
      group.setAttribute('tabindex', '0');
      group.setAttribute('role', 'button');
      group.setAttribute('aria-label', g.label + ' — click to filter the table');
    }
    const titleEl = svgEl('title');
    titleEl.textContent = g.label + ': n=' + vals.length + ', median=' + median.toFixed(0) + ', Q1=' + q1.toFixed(0) + ', Q3=' + q3.toFixed(0);
    group.appendChild(titleEl);

    group.appendChild(svgEl('line', { x1: cx, y1: yWLow, x2: cx, y2: yWHigh, stroke: lineColor, 'stroke-width': 1 }));
    group.appendChild(svgEl('rect', { x: cx - boxW / 2, y: yQ3, width: boxW, height: Math.max(1, yQ1 - yQ3), fill: 'none', stroke: lineColor, 'stroke-width': 1 }));
    group.appendChild(svgEl('line', { x1: cx - boxW / 2, y1: yMed, x2: cx + boxW / 2, y2: yMed, stroke: boxColor, 'stroke-width': 2 }));
    svg.appendChild(group);

    // Jittered individual studies
    const rng = mulberry32(i * 97 + 13);
    vals.forEach(v => {
      const jitter = (rng() - 0.5) * (boxW - 8);
      svg.appendChild(svgEl('circle', { cx: cx + jitter, cy: yForValue(v), r: 2.6, fill: dotColor, 'fill-opacity': 0.45, style: 'pointer-events:none' }));
    });

    const onEnter = (evt) => showTooltip(evt, 'Median ' + median.toFixed(0), g.label + ' — n=' + vals.length + ' studies, Q1=' + q1.toFixed(0) + ', Q3=' + q3.toFixed(0));
    group.addEventListener('pointermove', onEnter);
    group.addEventListener('pointerenter', onEnter);
    group.addEventListener('pointerleave', hideTooltip);
    if (clickable) {
      group.addEventListener('focus', () => showTooltipFromRect({}, group, 'Median ' + median.toFixed(0), g.label));
      group.addEventListener('blur', hideTooltip);
      group.addEventListener('click', () => drillDown([groupKey, g.label]));
      group.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); drillDown([groupKey, g.label]); } });
    }

    const labelText = svgEl('text', { x: cx, y: plotY0 + plotH + 18, 'font-size': 11, 'text-anchor': 'middle', fill: cssVar('--text-secondary') });
    labelText.textContent = truncateToWidth(g.label, colW, 11);
    labelText.appendChild(svgEl('title')).textContent = g.label;
    svg.appendChild(labelText);
    const nText = svgEl('text', { x: cx, y: plotY0 + plotH + 32, 'font-size': 10.5, 'text-anchor': 'middle', fill: cssVar('--text-muted'), 'font-variant-numeric': 'tabular-nums' });
    nText.textContent = 'n = ' + vals.length;
    svg.appendChild(nText);
  });

  canvas.appendChild(svg);

  const caption = document.createElement('div');
  caption.className = 'viz-caption';
  caption.textContent = 'Log-scale participants per study. Box = IQR, line = median, dots = individual studies. Click a group to filter the table.';
  canvas.appendChild(caption);
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* =================================================================
   Visualize: data & code availability (paired 100% stacked bars)
   Matches the notebook's "Data and Code Availability" paper figure.
================================================================= */
function renderDataCodeChart(rows, container) {
  const canvas = container || $('#vizCanvas');
  canvas.textContent = '';

  if (!rows.length) {
    renderEmpty(canvas);
    return;
  }

  const total = rows.length;
  const colors = [cssVar('--chart-primary'), cssVar('--chart-secondary'), cssVar('--chart-gray-dark'), cssVar('--chart-gray-light')];
  const countsFor = (key) => {
    const m = new Map();
    rows.forEach(r => {
      const v = (r[key] || '').trim() || 'No statement';
      m.set(v, (m.get(v) || 0) + 1);
    });
    return AVAILABILITY_ORDER.map(cat => m.get(cat) || 0);
  };
  const dataCounts = countsFor('Data Availability');
  const codeCounts = countsFor('Code Availability');

  const titleH = 30, trackW = 460, rowH = 44, legendH = 50;
  const labelW = 60;
  const width = CHART_PAD * 2 + labelW + trackW + 20;
  const height = CHART_PAD * 2 + titleH + rowH * 2 + legendH;
  const trackX0 = CHART_PAD + labelW;

  const svg = newChartSvg(width, height);
  chartTitleText(svg, 'Data and code availability', CHART_PAD, CHART_PAD + 12);

  [['Code', codeCounts, 'Code Availability'], ['Data', dataCounts, 'Data Availability']].forEach(([label, counts, filterKey], ri) => {
    const y = CHART_PAD + titleH + 10 + ri * rowH;
    const barH = 22;
    const lbl = svgEl('text', { x: trackX0 - 10, y: y + barH / 2 + 4, 'font-size': 12, 'text-anchor': 'end', fill: cssVar('--text-secondary') });
    lbl.textContent = label;
    svg.appendChild(lbl);

    let left = trackX0;
    AVAILABILITY_ORDER.forEach((cat, ci) => {
      const n = counts[ci];
      if (n === 0) return;
      const w = (n / total) * trackW;
      const clickable = true;
      const seg = svgEl('rect', { x: left, y, width: Math.max(w - 1, 1), height: barH, fill: colors[ci], class: clickable ? 'chart-cell is-clickable' : 'chart-cell' });
      seg.setAttribute('tabindex', '0');
      seg.setAttribute('role', clickable ? 'button' : 'img');
      const pct = (n / total * 100).toFixed(1);
      seg.setAttribute('aria-label', label + ' — ' + cat + ': ' + n + ' studies (' + pct + '%)');
      const titleEl = svgEl('title');
      titleEl.textContent = label + ' — ' + cat + ': ' + n + ' studies (' + pct + '%)';
      seg.appendChild(titleEl);
      svg.appendChild(seg);

      if (w >= 34) {
        const tcolor = relativeLuminance(colors[ci]) > 0.45 ? '#0b0b0b' : '#ffffff';
        const t = svgEl('text', { x: left + w / 2, y: y + barH / 2 + 4, 'font-size': 10.5, 'text-anchor': 'middle', fill: tcolor, style: 'pointer-events:none' });
        t.textContent = n + ' (' + pct + '%)';
        svg.appendChild(t);
      }

      const onEnter = (evt) => showTooltip(evt, n + (n === 1 ? ' study' : ' studies'), label + ' — ' + cat + (clickable ? ' (click to filter)' : ''));
      seg.addEventListener('pointermove', onEnter);
      seg.addEventListener('pointerenter', onEnter);
      seg.addEventListener('pointerleave', hideTooltip);
      seg.addEventListener('focus', () => showTooltipFromRect({}, seg, n + (n === 1 ? ' study' : ' studies'), cat));
      seg.addEventListener('blur', hideTooltip);
      if (clickable) {
        seg.addEventListener('click', () => drillDown([filterKey, cat]));
        seg.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); drillDown([filterKey, cat]); } });
      }
      left += w;
    });
  });

  const legendY = CHART_PAD + titleH + 10 + rowH * 2 + 24;
  let lx = trackX0;
  AVAILABILITY_ORDER.forEach((cat, ci) => {
    svg.appendChild(svgEl('rect', { x: lx, y: legendY - 9, width: 12, height: 12, rx: 2, fill: colors[ci] }));
    const t = svgEl('text', { x: lx + 17, y: legendY + 1, 'font-size': 11, fill: cssVar('--text-secondary') });
    t.textContent = cat;
    svg.appendChild(t);
    lx += 17 + textWidth(cat, 11) + 20;
  });

  canvas.appendChild(svg);

  const caption = document.createElement('div');
  caption.className = 'viz-caption';
  caption.textContent = 'Share of the ' + total.toLocaleString() + ' filtered studies, n = ' + total + '. Click a segment to filter the table to that availability category.';
  canvas.appendChild(caption);
}

/* =================================================================
   Paper figures — the remaining figures that aren't otherwise reusable
   (histograms, a time-binned heatmap, a time-series stacked bar, and
   a plain summary table). Bar/heatmap-shaped ones reuse renderBarChart/
   renderHeatmap directly via the PAPER_FIGURES registry below.
================================================================= */
const STAY_LENGTH_ORDER = [
  '0-60min', '1-4 hours', '5-10 hours', '11-22 hours', '23-24 hours',
  '25-35 hours', '36 hours', '37-48 hours', '3 or more days',
];

function renderInstitutionsByCountryTable(rows, container) {
  const canvas = container || $('#vizCanvas');
  canvas.textContent = '';
  if (!rows.length) { renderEmpty(canvas); return; }

  const studies = new Map();
  const institutionsByCountry = new Map();
  rows.forEach(r => {
    const country = (r['Country'] || '').trim();
    if (!country) return;
    studies.set(country, (studies.get(country) || 0) + 1);
    const inst = (r['WRIC Institution'] || '').trim();
    if (inst && !/^(not stated|multicenter study)$/i.test(inst)) {
      if (!institutionsByCountry.has(country)) institutionsByCountry.set(country, new Set());
      institutionsByCountry.get(country).add(inst);
    }
  });

  const data = [...studies.entries()].map(([country, count]) => {
    const insts = institutionsByCountry.get(country);
    const nInst = insts ? insts.size : 0;
    return { country, count, nInst, avg: nInst ? count / nInst : null };
  }).sort((a, b) => b.count - a.count);

  const wrap = document.createElement('div');
  wrap.className = 'paper-table-wrap';
  const table = document.createElement('table');
  table.className = 'paper-table';
  const thead = document.createElement('thead');
  const htr = document.createElement('tr');
  ['Country', 'Studies', 'Institutions', 'Avg. studies / institution'].forEach(h => {
    const th = document.createElement('th');
    th.textContent = h;
    htr.appendChild(th);
  });
  thead.appendChild(htr);
  table.appendChild(thead);
  const tbody = document.createElement('tbody');
  data.forEach(d => {
    const tr = document.createElement('tr');
    tr.className = 'paper-table-row';
    tr.tabIndex = 0;
    tr.setAttribute('role', 'button');
    tr.title = 'Click to filter the table to ' + d.country;
    tr.addEventListener('click', () => drillDown(['Country', d.country]));
    tr.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); drillDown(['Country', d.country]); } });
    [d.country, String(d.count), String(d.nInst), d.avg != null ? d.avg.toFixed(1) : '—'].forEach((val, i) => {
      const td = document.createElement('td');
      td.textContent = val;
      if (i > 0) td.classList.add('col-num');
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  wrap.appendChild(table);
  canvas.appendChild(wrap);

  const caption = document.createElement('div');
  caption.className = 'viz-caption';
  caption.textContent = 'Click a row to filter the table to that country.';
  canvas.appendChild(caption);
}

function histogramBins(values, bins, domainMin, domainMax) {
  const min = domainMin != null ? domainMin : Math.min(...values);
  const max = domainMax != null ? domainMax : Math.max(...values);
  const binW = (max - min) / bins || 1;
  const counts = new Array(bins).fill(0);
  values.forEach(v => {
    let idx = Math.floor((v - min) / binW);
    if (idx >= bins) idx = bins - 1;
    if (idx < 0) idx = 0;
    counts[idx]++;
  });
  return { counts, binW, min, max };
}

function renderMeanAgeHistogram(rows, container) {
  const canvas = container || $('#vizCanvas');
  canvas.textContent = '';
  const ages = rows.map(r => parseFloat(r['Population (mean age)'])).filter(v => !isNaN(v) && v > 0).sort((a, b) => a - b);
  if (!ages.length) { renderEmpty(canvas, 'No studies in the current filters report a mean participant age.'); return; }

  const bins = 20;
  const { counts, binW, min, max } = histogramBins(ages, bins);
  const maxCount = Math.max(...counts, 1);
  const median = quantile(ages, 0.5);

  const titleH = 30, plotW = 560, plotH = 240, axisH = 40;
  const width = CHART_PAD * 2 + 10 + plotW;
  const height = CHART_PAD * 2 + titleH + plotH + axisH;
  const plotX0 = CHART_PAD + 10, plotY0 = CHART_PAD + titleH;

  const svg = newChartSvg(width, height);
  chartTitleText(svg, 'Mean participant age', CHART_PAD, CHART_PAD + 12);

  const barW = plotW / bins;
  counts.forEach((c, i) => {
    const h = (c / maxCount) * plotH;
    const x = plotX0 + i * barW;
    const rect = svgEl('rect', { x: x + 1, y: plotY0 + plotH - h, width: Math.max(barW - 2, 1), height: h, fill: cssVar('--seq-450') });
    const titleEl = svgEl('title');
    titleEl.textContent = (min + i * binW).toFixed(0) + '–' + (min + (i + 1) * binW).toFixed(0) + ' y: ' + c + (c === 1 ? ' study' : ' studies');
    rect.appendChild(titleEl);
    svg.appendChild(rect);
  });

  const medianX = plotX0 + ((median - min) / ((max - min) || 1)) * plotW;
  svg.appendChild(svgEl('line', { x1: medianX, y1: plotY0, x2: medianX, y2: plotY0 + plotH, stroke: cssVar('--text-muted'), 'stroke-width': 1, 'stroke-dasharray': '3,3' }));
  const medLabel = svgEl('text', { x: medianX + 5, y: plotY0 + 12, 'font-size': 10.5, fill: cssVar('--text-secondary') });
  medLabel.textContent = 'Median ' + median.toFixed(1) + ' y';
  svg.appendChild(medLabel);

  [min, (min + max) / 2, max].forEach(v => {
    const x = plotX0 + ((v - min) / ((max - min) || 1)) * plotW;
    const t = svgEl('text', { x, y: plotY0 + plotH + 18, 'font-size': 10.5, 'text-anchor': 'middle', fill: cssVar('--text-muted'), 'font-variant-numeric': 'tabular-nums' });
    t.textContent = v.toFixed(0);
    svg.appendChild(t);
  });
  const xLabel = svgEl('text', { x: plotX0 + plotW / 2, y: plotY0 + plotH + 34, 'font-size': 11, 'text-anchor': 'middle', fill: cssVar('--text-secondary') });
  xLabel.textContent = 'Mean participant age (years)';
  svg.appendChild(xLabel);

  canvas.appendChild(svg);
  const caption = document.createElement('div');
  caption.className = 'viz-caption';
  caption.textContent = 'Studies reporting mean age: ' + ages.length + ' of ' + rows.length.toLocaleString()
    + ' filtered papers. This histogram isn’t click-to-filter — age is a continuous value, not a category.';
  canvas.appendChild(caption);
}

// Click-and-drag across either panel to select a sample-size range and filter the table to it.
function attachSampleSizeBrush(svg, x0, y0, panelW, panelH, domainMax) {
  const selRect = svgEl('rect', {
    x: x0, y: y0, width: 0, height: panelH,
    fill: cssVar('--accent'), 'fill-opacity': 0.18, stroke: cssVar('--accent'), 'stroke-width': 1,
    style: 'pointer-events:none; display:none;',
  });
  const overlay = svgEl('rect', { x: x0, y: y0, width: panelW, height: panelH, fill: 'transparent', style: 'cursor:crosshair;' });
  const title = svgEl('title');
  title.textContent = 'Click and drag to filter the table to studies in that sample-size range';
  overlay.appendChild(title);

  let dragging = false, startVal = 0;

  function toValue(clientX) {
    const rect = overlay.getBoundingClientRect();
    const scale = rect.width ? panelW / rect.width : 1;
    const localX = (clientX - rect.left) * scale;
    const clamped = Math.max(0, Math.min(panelW, localX));
    return (clamped / panelW) * domainMax;
  }
  function paintSelection(vA, vB) {
    const xA = x0 + (Math.min(vA, vB) / domainMax) * panelW;
    const xB = x0 + (Math.max(vA, vB) / domainMax) * panelW;
    selRect.setAttribute('x', xA);
    selRect.setAttribute('width', Math.max(xB - xA, 0));
  }

  overlay.addEventListener('pointerdown', e => {
    dragging = true;
    overlay.setPointerCapture(e.pointerId);
    startVal = toValue(e.clientX);
    selRect.style.display = 'block';
    paintSelection(startVal, startVal);
  });
  overlay.addEventListener('pointermove', e => {
    if (!dragging) return;
    paintSelection(startVal, toValue(e.clientX));
  });
  function endDrag(e) {
    if (!dragging) return;
    dragging = false;
    selRect.style.display = 'none';
    const endVal = toValue(e.clientX);
    const lo = Math.round(Math.min(startVal, endVal)), hi = Math.round(Math.max(startVal, endVal));
    const pxWidth = (Math.abs(endVal - startVal) / domainMax) * panelW;
    if (pxWidth < 4) return; // too small to be an intentional drag — ignore, treat as a stray click
    drillDown(['Population (n)', { min: lo, max: hi, label: lo + '–' + hi }]);
  }
  overlay.addEventListener('pointerup', endDrag);
  overlay.addEventListener('pointercancel', () => { dragging = false; selRect.style.display = 'none'; });

  svg.appendChild(overlay);
  svg.appendChild(selRect);
}

function renderSampleSizeHistogram(rows, container) {
  const canvas = container || $('#vizCanvas');
  canvas.textContent = '';
  const all = rows.map(r => parseFloat(r['Population (n)'])).filter(v => !isNaN(v) && v > 0);
  if (!all.length) { renderEmpty(canvas); return; }
  const small = all.filter(v => v < 100);

  const panelW = 300, panelH = 220, gap = 50, titleH = 30, axisH = 48;
  const width = CHART_PAD * 2 + panelW * 2 + gap;
  const height = CHART_PAD * 2 + titleH + panelH + axisH;
  const svg = newChartSvg(width, height);
  chartTitleText(svg, 'Distribution of sample size', CHART_PAD, CHART_PAD + 12);

  function drawPanel(x0, values, label, bins, domainMax) {
    const y0 = CHART_PAD + titleH;
    if (!values.length) return;
    const domain = domainMax || Math.max(...values);
    const { counts } = histogramBins(values, bins, 0, domain);
    const maxCount = Math.max(...counts, 1);
    const barW = panelW / bins;
    counts.forEach((c, i) => {
      const h = (c / maxCount) * panelH;
      svg.appendChild(svgEl('rect', { x: x0 + i * barW + 1, y: y0 + panelH - h, width: Math.max(barW - 2, 1), height: h, fill: cssVar('--seq-450') }));
    });
    svg.appendChild(svgEl('line', { x1: x0, y1: y0 + panelH, x2: x0 + panelW, y2: y0 + panelH, stroke: cssVar('--baseline'), 'stroke-width': 1 }));
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    const med = quantile([...values].sort((a, b) => a - b), 0.5);
    const stat = svgEl('text', { x: x0 + panelW, y: y0 + 14, 'font-size': 10, 'text-anchor': 'end', fill: cssVar('--text-muted'), 'font-variant-numeric': 'tabular-nums' });
    stat.textContent = 'mean ' + mean.toFixed(0) + ' · median ' + med.toFixed(0);
    svg.appendChild(stat);
    const lbl = svgEl('text', { x: x0 + panelW / 2, y: y0 + panelH + 22, 'font-size': 11, 'text-anchor': 'middle', fill: cssVar('--text-secondary') });
    lbl.textContent = label + ' (n = ' + values.length + ')';
    svg.appendChild(lbl);
    const xlbl = svgEl('text', { x: x0 + panelW / 2, y: y0 + panelH + 38, 'font-size': 10.5, 'text-anchor': 'middle', fill: cssVar('--text-muted') });
    xlbl.textContent = 'Participants';
    svg.appendChild(xlbl);
    attachSampleSizeBrush(svg, x0, y0, panelW, panelH, domain);
  }

  drawPanel(CHART_PAD, all, 'All studies', 30);
  drawPanel(CHART_PAD + panelW + gap, small, 'Studies with <100 participants', 20, 100);

  canvas.appendChild(svg);
  const caption = document.createElement('div');
  caption.className = 'viz-caption';
  caption.textContent = 'Participants per study across the ' + rows.length.toLocaleString() + ' filtered papers reporting a sample size. '
    + 'Click and drag across either panel to filter the table to studies within that sample-size range.';
  canvas.appendChild(caption);
}

function renderRicorsTrendChart(rows, container) {
  const canvas = container || $('#vizCanvas');
  canvas.textContent = '';
  const scoped = rows.filter(r => parseInt(r['Publication Year'], 10) >= 2021);
  if (!scoped.length) { renderEmpty(canvas, 'No studies published 2021 or later in the current filters.'); return; }

  const byYear = new Map();
  scoped.forEach(r => {
    const y = parseInt(r['Publication Year'], 10);
    if (!byYear.has(y)) byYear.set(y, { cited: 0, total: 0 });
    const entry = byYear.get(y);
    entry.total++;
    if ((r['RICORS'] || '').trim().toLowerCase() === 'yes') entry.cited++;
  });
  const years = [...byYear.keys()].sort((a, b) => a - b);

  const barW = 40, gap = 20, titleH = 30, plotH = 240, axisH = 40;
  const width = CHART_PAD * 2 + 10 + years.length * (barW + gap);
  const height = CHART_PAD * 2 + titleH + plotH + axisH + 40;
  const plotX0 = CHART_PAD + 10, plotY0 = CHART_PAD + titleH;
  const maxTotal = Math.max(...years.map(y => byYear.get(y).total), 1);

  const svg = newChartSvg(width, height);
  chartTitleText(svg, 'RICORS citations over time (2021–)', CHART_PAD, CHART_PAD + 12);

  years.forEach((y, i) => {
    const { cited, total } = byYear.get(y);
    const notCited = total - cited;
    const x = plotX0 + i * (barW + gap);
    const citedH = (cited / maxTotal) * plotH;
    const notCitedH = (notCited / maxTotal) * plotH;
    const yCitedTop = plotY0 + plotH - citedH;
    const yNotCitedTop = yCitedTop - notCitedH;

    const citedRect = svgEl('rect', { x, y: yCitedTop, width: barW, height: Math.max(citedH, 0), fill: cssVar('--chart-primary'), class: cited > 0 ? 'chart-cell is-clickable' : 'chart-cell' });
    const titleCited = svgEl('title');
    titleCited.textContent = y + ': ' + cited + ' cited RICORS';
    citedRect.appendChild(titleCited);
    svg.appendChild(citedRect);
    const onEnterCited = evt => showTooltip(evt, cited + (cited === 1 ? ' study' : ' studies'), y + ' — RICORS cited' + (cited > 0 ? ' (click to filter)' : ''));
    citedRect.addEventListener('pointerenter', onEnterCited);
    citedRect.addEventListener('pointermove', onEnterCited);
    citedRect.addEventListener('pointerleave', hideTooltip);
    if (cited > 0) {
      citedRect.setAttribute('tabindex', '0');
      citedRect.setAttribute('role', 'button');
      citedRect.addEventListener('focus', () => showTooltipFromRect({}, citedRect, cited + (cited === 1 ? ' study' : ' studies'), y + ' — RICORS cited'));
      citedRect.addEventListener('blur', hideTooltip);
      citedRect.addEventListener('click', () => drillDown(['Publication Year', String(y)], ['RICORS', 'yes']));
      citedRect.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); drillDown(['Publication Year', String(y)], ['RICORS', 'yes']); } });
    }

    const notClickable = notCited > 0;
    const notRect = svgEl('rect', { x, y: yNotCitedTop, width: barW, height: Math.max(notCitedH, 0), fill: cssVar('--chart-secondary'), class: notClickable ? 'chart-cell is-clickable' : 'chart-cell' });
    const titleNot = svgEl('title');
    titleNot.textContent = y + ': ' + notCited + ' not cited';
    notRect.appendChild(titleNot);
    svg.appendChild(notRect);
    const onEnterNot = evt => showTooltip(evt, notCited + (notCited === 1 ? ' study' : ' studies'), y + ' — not cited' + (notClickable ? ' (click to filter)' : ''));
    notRect.addEventListener('pointerenter', onEnterNot);
    notRect.addEventListener('pointermove', onEnterNot);
    notRect.addEventListener('pointerleave', hideTooltip);
    if (notClickable) {
      notRect.setAttribute('tabindex', '0');
      notRect.setAttribute('role', 'button');
      notRect.addEventListener('focus', () => showTooltipFromRect({}, notRect, notCited + (notCited === 1 ? ' study' : ' studies'), y + ' — not cited'));
      notRect.addEventListener('blur', hideTooltip);
      notRect.addEventListener('click', () => drillDown(['Publication Year', String(y)], ['RICORS', 'no']));
      notRect.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); drillDown(['Publication Year', String(y)], ['RICORS', 'no']); } });
    }

    const pct = total ? Math.round((100 * cited) / total) : 0;
    const label = svgEl('text', { x: x + barW / 2, y: yNotCitedTop - 6, 'font-size': 10, 'text-anchor': 'middle', fill: cssVar('--text-secondary'), 'font-variant-numeric': 'tabular-nums' });
    label.textContent = cited + '/' + total + ' (' + pct + '%)';
    svg.appendChild(label);

    const xLbl = svgEl('text', { x: x + barW / 2, y: plotY0 + plotH + 18, 'font-size': 11, 'text-anchor': 'middle', fill: cssVar('--text-secondary') });
    xLbl.textContent = String(y);
    svg.appendChild(xLbl);
  });

  const legendY = plotY0 + plotH + 38;
  [['RICORS cited', cssVar('--chart-primary')], ['Not cited', cssVar('--chart-secondary')]].forEach(([lab, col], i) => {
    const lx = plotX0 + i * 130;
    svg.appendChild(svgEl('rect', { x: lx, y: legendY - 9, width: 12, height: 12, rx: 2, fill: col }));
    const t = svgEl('text', { x: lx + 17, y: legendY + 1, 'font-size': 11, fill: cssVar('--text-secondary') });
    t.textContent = lab;
    svg.appendChild(t);
  });

  canvas.appendChild(svg);
  const totalCited = years.reduce((s, y) => s + byYear.get(y).cited, 0);
  const totalAll = years.reduce((s, y) => s + byYear.get(y).total, 0);
  const caption = document.createElement('div');
  caption.className = 'viz-caption';
  caption.textContent = 'RICORS was published in 2020, so only ' + years[0] + '–' + years[years.length - 1] + ' are shown. '
    + totalCited + ' of ' + totalAll + ' studies (' + (totalAll ? Math.round((100 * totalCited) / totalAll) : 0) + '%) cite it. Click a year’s cited segment to filter the table.';
  canvas.appendChild(caption);
}

function renderLabActivityHeatmap(rows, container) {
  const canvas = container || $('#vizCanvas');
  canvas.textContent = '';
  const periods = [
    { label: '2016–2020', min: -Infinity, max: 2020 },
    { label: '2021–2023', min: 2021, max: 2023 },
    { label: '2024–2026', min: 2024, max: Infinity },
  ];
  const labCounts = new Map();
  rows.forEach(r => {
    const y = parseInt(r['Publication Year'], 10);
    if (isNaN(y)) return;
    const pIdx = periods.findIndex(p => y >= p.min && y <= p.max);
    if (pIdx === -1) return;
    valueTokens(r, 'WRIC City').forEach(lab => {
      if (!lab || /^not stated$/i.test(lab)) return;
      if (!labCounts.has(lab)) labCounts.set(lab, [0, 0, 0]);
      labCounts.get(lab)[pIdx]++;
    });
  });
  if (!labCounts.size) { renderEmpty(canvas); return; }

  const labs = [...labCounts.entries()].sort((a, b) => (b[1][0] + b[1][1] + b[1][2]) - (a[1][0] + a[1][1] + a[1][2])).map(e => e[0]);
  const max = Math.max(...[...labCounts.values()].flat(), 1);

  const rowLabelW = 150, cellW = 92, cellH = 22, colLabelH = 28, titleH = 30, legendH = 36;
  const width = CHART_PAD * 2 + rowLabelW + periods.length * cellW;
  const height = CHART_PAD * 2 + titleH + colLabelH + labs.length * cellH + legendH;
  const gridX0 = CHART_PAD + rowLabelW, gridY0 = CHART_PAD + titleH + colLabelH;

  const svg = newChartSvg(width, height);
  chartTitleText(svg, 'WRIC laboratory activity over time', CHART_PAD, CHART_PAD + 12);

  periods.forEach((p, ci) => {
    const t = svgEl('text', { x: gridX0 + ci * cellW + cellW / 2, y: gridY0 - 10, 'font-size': 11, 'text-anchor': 'middle', fill: cssVar('--text-secondary') });
    t.textContent = p.label;
    svg.appendChild(t);
  });

  labs.forEach((lab, ri) => {
    const cy = gridY0 + ri * cellH + cellH / 2;
    const rt = svgEl('text', { x: gridX0 - 10, y: cy + 4, 'font-size': 11, 'text-anchor': 'end', fill: cssVar('--text-secondary') });
    rt.textContent = truncateToWidth(lab, rowLabelW - 16, 11);
    rt.appendChild(svgEl('title')).textContent = lab;
    svg.appendChild(rt);

    periods.forEach((p, ci) => {
      const count = labCounts.get(lab)[ci];
      const hex = count === 0 ? cssVar('--surface-2') : seqColor(count / max);
      const clickable = count > 0;
      const rect = svgEl('rect', { x: gridX0 + ci * cellW + 1, y: gridY0 + ri * cellH + 1, width: cellW - 2, height: cellH - 2, rx: 3, fill: hex, class: 'chart-cell' + (clickable ? ' is-clickable' : '') });
      const titleEl = svgEl('title');
      titleEl.textContent = lab + ' · ' + p.label + ': ' + count;
      rect.appendChild(titleEl);
      svg.appendChild(rect);
      if (count > 0) {
        const lbl = svgEl('text', { x: gridX0 + ci * cellW + cellW / 2, y: gridY0 + ri * cellH + cellH / 2 + 4, 'font-size': 10.5, 'text-anchor': 'middle', fill: relativeLuminance(hex) > 0.45 ? '#0b0b0b' : '#ffffff', style: 'pointer-events:none', 'font-variant-numeric': 'tabular-nums' });
        lbl.textContent = String(count);
        svg.appendChild(lbl);
        rect.setAttribute('tabindex', '0');
        rect.setAttribute('role', 'button');
        const onEnter = evt => showTooltip(evt, count + (count === 1 ? ' paper' : ' papers'), lab + '  ·  ' + p.label + ' (click to filter)');
        rect.addEventListener('pointerenter', onEnter);
        rect.addEventListener('pointermove', onEnter);
        rect.addEventListener('pointerleave', hideTooltip);
        rect.addEventListener('focus', () => showTooltipFromRect({}, rect, count + (count === 1 ? ' paper' : ' papers'), lab));
        rect.addEventListener('blur', hideTooltip);
        const yearPair = ['Publication Year', { min: p.min, max: p.max, label: p.label }];
        rect.addEventListener('click', () => drillDown(['WRIC City', lab], yearPair));
        rect.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); drillDown(['WRIC City', lab], yearPair); } });
      }
    });
  });

  const legendY = gridY0 + labs.length * cellH + 26;
  const rampX0 = CHART_PAD;
  const swatchW = 16;
  const lowText = svgEl('text', { x: rampX0, y: legendY + 4, 'font-size': 11, fill: cssVar('--text-muted') });
  lowText.textContent = '0';
  svg.appendChild(lowText);
  SEQ_STEPS.forEach((step, i) => {
    svg.appendChild(svgEl('rect', { x: rampX0 + 18 + i * swatchW, y: legendY - 8, width: swatchW, height: 10, fill: cssVar(step) }));
  });
  const highText = svgEl('text', { x: rampX0 + 18 + SEQ_STEPS.length * swatchW + 8, y: legendY + 4, 'font-size': 11, fill: cssVar('--text-muted') });
  highText.textContent = max + (max === 1 ? ' paper' : ' papers');
  svg.appendChild(highText);

  canvas.appendChild(svg);
  const caption = document.createElement('div');
  caption.className = 'viz-caption';
  caption.textContent = labs.length + ' laboratories across ' + rows.length.toLocaleString() + ' filtered papers. Click a cell to filter the table to that laboratory.';
  canvas.appendChild(caption);
}

// The full set of figures from the paper and supplement, grouped by topic. Entries that
// are just a pinned dimension reuse the same renderers as the Explore tab (renderBarChart/
// renderHeatmap/renderMap) so behaviour, styling and click-to-filter stay identical; only
// figures with a genuinely different shape (histograms, time-binned heatmap, time-series
// stacked bar, summary table) get their own renderer above.
// Every render wrapper takes (rows, container) and forwards container through to the
// underlying chart function, so a figure can draw into its own panel when a whole group is
// shown on one page (see renderPaperFigureGroup), or into the shared Explore canvas.
const PAPER_FIGURES = [
  { id: 'research-areas', group: 'Research areas & geography', label: 'Research areas (primary + secondary)',
    render: (rows, container) => renderFieldsChart(rows, container) },
  { id: 'fields-by-location', group: 'Research areas & geography', label: 'Research fields by location',
    render: (rows, container) => renderHeatmap(rows, { y: 'Field', x: 'WRIC City', title: 'Research fields by WRIC location', container }) },
  { id: 'studies-by-location', group: 'Research areas & geography', label: 'Studies by WRIC location',
    render: (rows, container) => renderBarChart(rows, { dim: 'WRIC City', title: 'Studies by WRIC location', container }) },
  { id: 'country-map', group: 'Research areas & geography', label: 'Publications by country (map)',
    render: (rows, container) => renderMap(rows, container) },
  { id: 'institutions-country', group: 'Research areas & geography', label: 'Institutions by country',
    render: (rows, container) => renderInstitutionsByCountryTable(rows, container) },
  { id: 'lab-activity', group: 'Research areas & geography', label: 'Laboratory activity over time',
    render: (rows, container) => renderLabActivityHeatmap(rows, container) },

  { id: 'pop-sex', group: 'Study population', label: 'Population sex',
    render: (rows, container) => renderBarChart(rows, { dim: 'Population (gender)', title: 'Population sex', container }) },
  { id: 'pop-age', group: 'Study population', label: 'Population age groups',
    render: (rows, container) => renderBarChart(rows, { dim: 'Population (age)', title: 'Population age groups', container }) },
  { id: 'pop-disease', group: 'Study population', label: 'Population health status',
    render: (rows, container) => renderBarChart(rows, { dim: 'Population (disease)', title: 'Population health status', container }) },
  { id: 'mean-age', group: 'Study population', label: 'Mean participant age',
    render: (rows, container) => renderMeanAgeHistogram(rows, container) },
  { id: 'sample-size-dist', group: 'Study population', label: 'Sample size distribution',
    render: (rows, container) => renderSampleSizeHistogram(rows, container) },
  { id: 'sample-size-repeat', group: 'Study population', label: 'Sample size by repeated chamber stays',
    render: (rows, container) => renderSampleSizeChart(rows, 'Repeated Chamber Stays', container) },

  { id: 'protocol-components', group: 'Chamber protocol', label: 'Chamber protocol components',
    render: (rows, container) => renderBarChart(rows, { dim: 'Study Protocol', title: 'Chamber protocol components', container }) },
  { id: 'stay-length', group: 'Chamber protocol', label: 'Length of chamber stay',
    render: (rows, container) => renderBarChart(rows, { dim: 'Length of chamber stay', order: STAY_LENGTH_ORDER, title: 'Length of chamber stay', container }) },

  { id: 'data-code', group: 'Reproducibility & data sharing', label: 'Data & code availability',
    render: (rows, container) => renderDataCodeChart(rows, container) },
  { id: 'ricors-trend', group: 'Reproducibility & data sharing', label: 'RICORS citations over time',
    render: (rows, container) => renderRicorsTrendChart(rows, container) },
  { id: 'method-validation-type', group: 'Reproducibility & data sharing', label: 'Method/validation type',
    // This field is only ever recorded for papers that are themselves a method or validation
    // study — it's blank for every other paper by design, not an unreported value — so scope
    // to the papers that actually have it rather than showing a "Not stated" bar for the rest.
    render: (rows, container) => {
      const scoped = rows.filter(r => (r['Method/Validation Type'] || '').trim());
      renderBarChart(scoped, {
        dim: 'Method/Validation Type',
        title: 'Method/validation type',
        caption: 'Among the ' + scoped.length.toLocaleString() + ' of ' + rows.length.toLocaleString()
          + ' filtered papers recorded as a method or validation study (this field doesn’t apply to the rest).',
        container,
      });
    } },

  { id: 'software', group: 'Software & data processing', label: 'Software usage',
    render: (rows, container) => renderBarChart(rows, { dim: 'Software', title: 'Software usage', container }) },
  { id: 'data-processing', group: 'Software & data processing', label: 'Data processing overview',
    render: (rows, container) => renderBarChart(rows, { dim: 'Data Processing (short)', title: 'Data processing overview', container }) },

  { id: 'pubs-year', group: 'Publication trends', label: 'Publications per year',
    render: (rows, container) => renderBarChart(rows, { dim: 'Publication Year', title: 'Publications per year', container }) },
];

// Drives both the group-switch button order and which group shows first — "Publication
// trends" is last since it's the least novel of these figures (a plain year count).
const PAPER_FIGURE_GROUP_ORDER = [
  'Research areas & geography',
  'Study population',
  'Chamber protocol',
  'Reproducibility & data sharing',
  'Software & data processing',
  'Publication trends',
];

/* =================================================================
   Visualize: map
================================================================= */
let worldSvgLoadPromise = null;
let worldPathData = null; // cached array of { d } for every land path, parsed once
function loadWorldSvg() {
  if (!worldSvgLoadPromise) {
    worldSvgLoadPromise = fetch(WORLD_SVG_URL).then(r => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    }).then(text => {
      const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
      worldPathData = Array.from(doc.documentElement.children)
        .filter(n => n.tagName.toLowerCase() === 'path')
        .map(n => n.getAttribute('d'));
      return text;
    });
  }
  return worldSvgLoadPromise;
}

let mapBubbleEls = {};
let mapCountryCounts = new Map();
let mapRenderToken = 0;
// Captured once, rather than re-queried by id each time: renderMap moves this single shared
// element around the DOM (into whichever container last drew the map) and, in a grouped
// Paper Figures page, renderVisualize briefly detaches it from the document entirely between
// renders — at which point `$('#mapDetail')` (a querySelector) would return null.
const mapDetailEl = $('#mapDetail');

// The map is reachable two ways now (Explore's "Map" chart type, or the Paper Figures
// "Publications by country" entry) — this is the single source of truth for "is it the
// thing currently on screen", used to bail out of the async render if the user navigated
// away while assets/world.svg was still loading.
function isMapActive() {
  if (state.view !== 'visualize') return false;
  // Paper Figures now shows every figure in a group on one page (no single-figure selection),
  // so "active" means: is the map's own group the one currently on screen.
  if (state.vizGroup === 'paper') return state.paperFigureGroup === 'Research areas & geography';
  return state.chartType === 'map';
}

// Trims the far north (Arctic ice, mostly empty ocean above our northernmost country,
// Norway) and the far south (Antarctica — irrelevant to this dataset) off the full world
// outline, so the map takes up less vertical space and the country-detail panel below it
// is visible without scrolling. All 14 mapped countries have comfortable margin inside it.
const WORLD_CROP = { y0: 130, y1: 520 };

async function renderMap(rows, container) {
  const myToken = ++mapRenderToken;
  const canvas = container || $('#vizCanvas');
  canvas.textContent = '';
  const loading = document.createElement('div');
  loading.className = 'viz-empty';
  loading.textContent = 'Loading map…';
  canvas.appendChild(loading);

  try {
    await loadWorldSvg();
  } catch (e) {
    if (myToken !== mapRenderToken) return; // superseded by a newer render
    renderEmpty(canvas, 'Could not load assets/world.svg (' + e.message + '). Make sure the file is present next to index.html.');
    showErrorBanner('Map failed to load: ' + e.message + '. Check that assets/world.svg exists and that you are viewing this page through a local server (not a file:// path).');
    return;
  }
  // A newer renderMap() call (filter change, chart-type switch) supersedes this one.
  if (myToken !== mapRenderToken) return;
  if (!isMapActive()) return;
  canvas.textContent = '';

  try {

  const counts = new Map();
  let unmapped = 0;
  rows.forEach(r => {
    const c = (r['Country'] || '').trim();
    if (!c) return;
    if (COUNTRY_COORDS[c]) counts.set(c, (counts.get(c) || 0) + 1);
    else unmapped++;
  });
  const max = Math.max(0, ...counts.values());

  const titleH = 30, legendH = 40;
  const cropH = WORLD_CROP.y1 - WORLD_CROP.y0;
  const width = CHART_PAD * 2 + WORLD_VIEWBOX.w;
  const height = CHART_PAD * 2 + titleH + cropH + legendH;
  const mapX0 = CHART_PAD, mapY0 = CHART_PAD + titleH;
  const worldY0 = mapY0 - WORLD_CROP.y0; // y-offset for anything in world-outline coordinate space (land, bubbles)

  const svg = newChartSvg(width, height);
  chartTitleText(svg, 'Papers by country', CHART_PAD, CHART_PAD + 12);

  const g = svgEl('g', { transform: 'translate(' + mapX0 + ',' + worldY0 + ')' });
  const landFill = cssVar('--surface-3');
  const landStroke = cssVar('--surface-2');
  (worldPathData || []).forEach(d => {
    g.appendChild(svgEl('path', { d, fill: landFill, stroke: landStroke, 'stroke-width': 0.5 }));
  });
  svg.appendChild(g);

  mapBubbleEls = {};
  const minR = 5, maxR = 26;
  const entries = Object.keys(COUNTRY_COORDS)
    .map(name => ({ name, count: counts.get(name) || 0, coord: COUNTRY_COORDS[name] }))
    .filter(e => e.count > 0)
    .sort((a, b) => b.count - a.count); // largest first -> drawn first -> smaller stay on top for clicking

  entries.forEach(({ name, count, coord }) => {
    const r = minR + (maxR - minR) * Math.sqrt(count / max);
    const hex = seqColor(max > 0 ? count / max : 0);
    const circle = svgEl('circle', {
      cx: mapX0 + coord.cx, cy: worldY0 + coord.cy, r,
      fill: hex, 'fill-opacity': 0.85, stroke: cssVar('--surface-1'), 'stroke-width': 1.5,
      class: 'map-bubble',
    });
    circle.setAttribute('tabindex', '0');
    circle.setAttribute('role', 'button');
    circle.setAttribute('aria-label', name + ': ' + count + (count === 1 ? ' paper' : ' papers'));
    const titleEl = svgEl('title');
    titleEl.textContent = name + ': ' + count + (count === 1 ? ' paper' : ' papers');
    circle.appendChild(titleEl);
    svg.appendChild(circle);
    mapBubbleEls[name] = circle;

    if (r >= 13) {
      const label = svgEl('text', {
        x: mapX0 + coord.cx, y: worldY0 + coord.cy + 4, 'font-size': 11, 'text-anchor': 'middle',
        fill: relativeLuminance(hex) > 0.45 ? '#0b0b0b' : '#ffffff', style: 'pointer-events:none', 'font-variant-numeric': 'tabular-nums',
      });
      label.textContent = String(count);
      svg.appendChild(label);
    }

    const onEnter = (evt) => showTooltip(evt, count + (count === 1 ? ' paper' : ' papers'), name);
    circle.addEventListener('pointermove', onEnter);
    circle.addEventListener('pointerenter', onEnter);
    circle.addEventListener('pointerleave', hideTooltip);
    circle.addEventListener('focus', () => showTooltipFromRect({}, circle, count + (count === 1 ? ' paper' : ' papers'), name));
    circle.addEventListener('blur', hideTooltip);
    circle.addEventListener('click', () => selectMapCountry(name));
    circle.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectMapCountry(name); } });
  });

  const legendY = mapY0 + cropH + 28;
  const rampX0 = CHART_PAD;
  const swatchW = 16;
  const lowText = svgEl('text', { x: rampX0, y: legendY + 4, 'font-size': 11, fill: cssVar('--text-muted') });
  lowText.textContent = '0';
  svg.appendChild(lowText);
  SEQ_STEPS.forEach((step, i) => {
    svg.appendChild(svgEl('rect', { x: rampX0 + 18 + i * swatchW, y: legendY - 8, width: swatchW, height: 10, fill: cssVar(step) }));
  });
  const highText = svgEl('text', { x: rampX0 + 18 + SEQ_STEPS.length * swatchW + 8, y: legendY + 4, 'font-size': 11, fill: cssVar('--text-muted') });
  highText.textContent = max + (max === 1 ? ' paper' : ' papers') + ' — bubble size & color both encode count';
  svg.appendChild(highText);

  canvas.appendChild(svg);

  const caption = document.createElement('div');
  caption.className = 'viz-caption';
  let note = 'Click a bubble (or a row in the list below) for that country’s cities, institutions and top ' + dimLabel(state.mapBreakdown).toLowerCase() + '.';
  if (unmapped > 0) note += ' ' + unmapped + ' filtered ' + (unmapped === 1 ? 'paper has' : 'papers have') + ' no mappable country and are excluded from the map.';
  caption.textContent = note;
  canvas.appendChild(caption);

  mapCountryCounts = counts;
  // The detail panel is a single shared element (it has live selection state) — move it to
  // sit right after whichever container the map itself just rendered into, whether that's
  // the Explore canvas or this figure's own panel in a grouped Paper Figures page.
  canvas.insertAdjacentElement('afterend', mapDetailEl);
  mapDetailEl.hidden = false;
  renderMapDetail(rows);

  } catch (e) {
    if (myToken !== mapRenderToken) return;
    renderEmpty(canvas, 'The map could not be drawn (' + e.message + ').');
    showErrorBanner('Map rendering failed: ' + e.message);
  }
}

function highlightMapBubble(name) {
  Object.entries(mapBubbleEls).forEach(([n, el]) => {
    el.setAttribute('stroke', n === name ? cssVar('--text-primary') : cssVar('--surface-1'));
    el.setAttribute('stroke-width', n === name ? 2.5 : 1.5);
  });
}

function selectMapCountry(name) {
  state.mapSelectedCountry = name;
  highlightMapBubble(name);
  renderMapDetail(getFiltered());
}

function mapDetailRow(label, count, max, clickable, onClick) {
  const row = document.createElement('div');
  row.className = 'map-detail-row' + (clickable ? ' is-clickable' : '');
  const lbl = document.createElement('div');
  lbl.className = 'map-detail-row-label';
  lbl.textContent = label;
  lbl.title = label;
  const track = document.createElement('div');
  track.className = 'map-detail-row-track';
  const fill = document.createElement('div');
  fill.className = 'map-detail-row-fill';
  fill.style.width = (max > 0 ? (count / max) * 100 : 0) + '%';
  track.appendChild(fill);
  const val = document.createElement('div');
  val.className = 'map-detail-row-value';
  val.textContent = String(count);
  row.append(lbl, track, val);
  if (clickable) row.addEventListener('click', onClick);
  return row;
}

function renderMapBreakdownControl() {
  const row = document.createElement('div');
  row.className = 'map-breakdown-row';
  const label = document.createElement('label');
  label.textContent = 'Breakdown by';
  const sel = document.createElement('select');
  MAP_BREAKDOWN_DIMENSIONS.forEach(d => {
    const opt = document.createElement('option');
    opt.value = d.key;
    opt.textContent = d.label;
    sel.appendChild(opt);
  });
  sel.value = state.mapBreakdown;
  sel.addEventListener('change', () => { state.mapBreakdown = sel.value; renderMapDetail(getFiltered()); });
  label.appendChild(sel);
  row.appendChild(label);
  return row;
}

function renderMapDetail(rows) {
  const panel = mapDetailEl;
  if (!panel || !isMapActive()) return;
  panel.textContent = '';

  const counts = mapCountryCounts;
  const country = state.mapSelectedCountry;
  const mappedRows = rows.filter(r => COUNTRY_COORDS[(r['Country'] || '').trim()]);

  if (!country || !counts.has(country)) {
    panel.appendChild(renderMapBreakdownControl());

    const placeholder = document.createElement('div');
    placeholder.className = 'map-detail-placeholder';
    placeholder.textContent = counts.size
      ? 'Click a country bubble, or a row in the list below, to see that country’s own breakdown and cities.'
      : 'No mapped countries in the current filters.';
    panel.appendChild(placeholder);

    if (counts.size) {
      const columns = document.createElement('div');
      columns.className = 'map-detail-columns';

      const breakdownCol = document.createElement('div');
      const breakdownTitle = document.createElement('div');
      breakdownTitle.className = 'map-detail-section-title';
      breakdownTitle.textContent = dimLabel(state.mapBreakdown) + ' (all mapped countries)';
      breakdownCol.appendChild(breakdownTitle);
      const breakdownList = document.createElement('div');
      breakdownList.className = 'map-detail-list';
      const breakdownEntries = topCategories(mappedRows, state.mapBreakdown);
      if (breakdownEntries.length) {
        const bmax = Math.max(...breakdownEntries.map(e => e[1]));
        breakdownEntries.forEach(([label, count]) => breakdownList.appendChild(
          mapDetailRow(label, count, bmax, true, () => drillDown([state.mapBreakdown, label]))
        ));
      } else {
        const none = document.createElement('div');
        none.className = 'map-detail-placeholder';
        none.textContent = 'No data reported for this field.';
        breakdownList.appendChild(none);
      }
      breakdownCol.appendChild(breakdownList);

      const countryCol = document.createElement('div');
      const listTitle = document.createElement('div');
      listTitle.className = 'map-detail-section-title';
      listTitle.textContent = 'All countries (' + counts.size + ')';
      countryCol.appendChild(listTitle);
      const list = document.createElement('div');
      list.className = 'map-country-list';
      const entries = [...counts.entries()].sort((a, b) => b[1] - a[1]);
      const cmax = entries[0][1];
      entries.forEach(([name, count]) => {
        list.appendChild(mapDetailRow(name, count, cmax, true, () => selectMapCountry(name)));
      });
      countryCol.appendChild(list);

      columns.append(breakdownCol, countryCol);
      panel.appendChild(columns);
    }
    return;
  }

  panel.appendChild(renderMapBreakdownControl());

  const countryRows = rows.filter(r => (r['Country'] || '').trim() === country);

  const header = document.createElement('div');
  header.className = 'map-detail-header';
  const title = document.createElement('div');
  title.className = 'map-detail-title';
  title.textContent = country;
  const countSpan = document.createElement('span');
  countSpan.className = 'count';
  countSpan.textContent = countryRows.length + (countryRows.length === 1 ? ' paper' : ' papers');
  title.appendChild(countSpan);
  header.appendChild(title);

  const actions = document.createElement('div');
  actions.className = 'map-detail-actions';
  const filterBtn = document.createElement('button');
  filterBtn.type = 'button';
  filterBtn.className = 'btn btn-secondary';
  filterBtn.textContent = 'Filter table to ' + country;
  filterBtn.addEventListener('click', () => drillDown(['Country', country]));
  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'link-btn';
  clearBtn.textContent = 'Back to all countries';
  clearBtn.addEventListener('click', () => { state.mapSelectedCountry = null; highlightMapBubble(null); renderMapDetail(getFiltered()); });
  actions.append(filterBtn, clearBtn);
  header.appendChild(actions);
  panel.appendChild(header);

  const columns = document.createElement('div');
  columns.className = 'map-detail-columns';

  const breakdownCol = document.createElement('div');
  const breakdownTitle = document.createElement('div');
  breakdownTitle.className = 'map-detail-section-title';
  breakdownTitle.textContent = dimLabel(state.mapBreakdown);
  breakdownCol.appendChild(breakdownTitle);
  const breakdownList = document.createElement('div');
  breakdownList.className = 'map-detail-list';
  const breakdownEntries = topCategories(countryRows, state.mapBreakdown);
  if (breakdownEntries.length) {
    const bmax = Math.max(...breakdownEntries.map(e => e[1]));
    breakdownEntries.forEach(([label, count]) => breakdownList.appendChild(
      mapDetailRow(label, count, bmax, true, () => drillDown(['Country', country], [state.mapBreakdown, label]))
    ));
  } else {
    const none = document.createElement('div');
    none.className = 'map-detail-placeholder';
    none.textContent = 'No data reported for this field.';
    breakdownList.appendChild(none);
  }
  breakdownCol.appendChild(breakdownList);

  const cityCol = document.createElement('div');
  const cityTitle = document.createElement('div');
  cityTitle.className = 'map-detail-section-title';
  cityTitle.textContent = 'Cities & institutions';
  cityCol.appendChild(cityTitle);
  const cityList = document.createElement('div');
  cityList.className = 'map-detail-list';
  // Tracks which column ('WRIC City' or the 'WRIC Institution' fallback) each label actually
  // came from, so clicking it can drill down on the right field.
  const cityCounts = new Map();
  countryRows.forEach(r => {
    const city = (r['WRIC City'] || '').trim();
    const name = city || (r['WRIC Institution'] || '').trim();
    if (!name) return;
    const key = city ? 'WRIC City' : 'WRIC Institution';
    const entry = cityCounts.get(name) || { count: 0, key };
    entry.count++;
    cityCounts.set(name, entry);
  });
  const cityEntries = [...cityCounts.entries()].sort((a, b) => b[1].count - a[1].count);
  if (cityEntries.length) {
    const cmax = Math.max(...cityEntries.map(e => e[1].count));
    cityEntries.forEach(([label, info]) => cityList.appendChild(
      mapDetailRow(label, info.count, cmax, true, () => drillDown(['Country', country], [info.key, label]))
    ));
  } else {
    const none = document.createElement('div');
    none.className = 'map-detail-placeholder';
    none.textContent = 'No city or institution reported.';
    cityList.appendChild(none);
  }
  cityCol.appendChild(cityList);

  columns.append(breakdownCol, cityCol);
  panel.appendChild(columns);
}

function dimLabel(key) {
  const found = CATEGORICAL_DIMENSIONS.find(d => d.key === key);
  if (found) return found.label;
  // Columns that drive a drill-down chip (e.g. the sample-size brush) without being a
  // selectable chart dimension still want a short, friendly label.
  return SHORT_LABELS[key] || key;
}

// Paper Figures: every figure in the selected group, each in its own panel, on one page —
// far fewer clicks than picking one figure at a time from a dropdown. Each panel gets its
// own tiny export buttons since there's no longer a single "current chart" for the shared
// toolbar to export.
function figurePanelId(figId) { return 'figure-panel-' + figId; }

// The jump nav mirrors the grid's figures as pill links, so clicking one scrolls straight to
// that figure's panel instead of hunting for it — most useful once a group has several figures.
function renderPaperFigureJumpNav(figs) {
  const nav = $('#paperFigureJumpNav');
  nav.textContent = '';

  const label = document.createElement('div');
  label.className = 'paper-figure-jumpnav-label';
  label.textContent = 'Figures in ' + state.paperFigureGroup;
  nav.appendChild(label);

  const pills = document.createElement('div');
  pills.className = 'paper-figure-jumpnav-pills';
  figs.forEach(fig => {
    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'figure-jump-link';
    link.textContent = fig.label;
    link.addEventListener('click', () => {
      const target = document.getElementById(figurePanelId(fig.id));
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    pills.appendChild(link);
  });
  nav.appendChild(pills);

  nav.hidden = false;
}

function renderPaperFigureGroup(rows) {
  const canvas = $('#vizCanvas');
  canvas.textContent = '';

  const figs = PAPER_FIGURES.filter(f => f.group === state.paperFigureGroup);
  renderPaperFigureJumpNav(figs);
  const gridEl = document.createElement('div');
  gridEl.className = 'paper-figures-grid';

  figs.forEach(fig => {
    const panel = document.createElement('div');
    panel.className = 'paper-figure-panel';
    panel.id = figurePanelId(fig.id);

    const header = document.createElement('div');
    header.className = 'paper-figure-panel-header';
    const title = document.createElement('span');
    title.className = 'paper-figure-panel-title';
    title.textContent = fig.label;
    header.appendChild(title);

    const actions = document.createElement('div');
    actions.className = 'paper-figure-panel-actions';
    const svgBtn = document.createElement('button');
    svgBtn.type = 'button'; svgBtn.className = 'panel-export-btn'; svgBtn.title = 'Export as SVG (vector)';
    svgBtn.textContent = 'SVG';
    const pngBtn = document.createElement('button');
    pngBtn.type = 'button'; pngBtn.className = 'panel-export-btn'; pngBtn.title = 'Export as PNG image';
    pngBtn.textContent = 'PNG';
    actions.append(svgBtn, pngBtn);
    header.appendChild(actions);
    panel.appendChild(header);

    const figureCanvas = document.createElement('div');
    figureCanvas.className = 'figure-canvas';
    panel.appendChild(figureCanvas);
    gridEl.appendChild(panel);

    svgBtn.addEventListener('click', () => exportSVGFrom(figureCanvas, fig.id));
    pngBtn.addEventListener('click', () => exportPNGFrom(figureCanvas, fig.id));

    // Several figures now render in one synchronous pass — one throwing shouldn't blank out
    // every figure after it in the group.
    try {
      fig.render(rows, figureCanvas);
    } catch (e) {
      renderEmpty(figureCanvas, 'This figure could not be drawn (' + e.message + ').');
      showErrorBanner('"' + fig.label + '" failed to render: ' + e.message);
    }
  });

  canvas.appendChild(gridEl);
}

function renderVisualize() {
  hideTooltip(); // whatever mark was hovered a moment ago no longer exists once we re-render
  const rows = getFiltered();
  // mapDetailEl is a single shared element that renderMap moves next to wherever it last drew
  // the map (which, in a grouped Paper Figures page, is nested inside #vizCanvas) — detach it
  // first so the clear-and-rebuild below can't destroy it outright, only hide it.
  if (mapDetailEl.parentNode) mapDetailEl.parentNode.removeChild(mapDetailEl);
  mapDetailEl.hidden = true; // shown again by renderMap itself, if and when it actually renders

  if (state.vizGroup === 'paper') {
    renderPaperFigureGroup(rows);
    return;
  }

  if (state.chartType === 'heatmap') renderHeatmap(rows);
  else if (state.chartType === 'bar') renderBarChart(rows);
  else renderMap(rows);
}

function populateDimensionSelect(sel, dims, value) {
  sel.textContent = '';
  dims.forEach(d => {
    const opt = document.createElement('option');
    opt.value = d.key;
    opt.textContent = d.label;
    sel.appendChild(opt);
  });
  sel.value = value;
}

function setupVizControls() {
  const heatmapY = $('#heatmapY'), heatmapX = $('#heatmapX'), barDim = $('#barDim');
  populateDimensionSelect(heatmapY, HEATMAP_DIMENSIONS, state.heatmapY);
  populateDimensionSelect(heatmapX, HEATMAP_DIMENSIONS, state.heatmapX);
  populateDimensionSelect(barDim, BAR_DIMENSIONS, state.barDim);

  heatmapY.addEventListener('change', () => { state.heatmapY = heatmapY.value; renderVisualize(); });
  heatmapX.addEventListener('change', () => { state.heatmapX = heatmapX.value; renderVisualize(); });
  barDim.addEventListener('change', () => { state.barDim = barDim.value; renderVisualize(); });

  const dimsPanels = { heatmap: '#heatmapDims', bar: '#barDims' };

  function selectChartType(btn) {
    $$('#chartTypeSwitch .seg-btn').forEach(b => b.classList.remove('is-active'));
    btn.classList.add('is-active');
    state.chartType = btn.dataset.chart;
    Object.values(dimsPanels).forEach(sel => { $(sel).hidden = true; });
    if (dimsPanels[state.chartType]) $(dimsPanels[state.chartType]).hidden = false;
    renderVisualize();
  }

  $$('#chartTypeSwitch .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => selectChartType(btn));
  });

  // Paper figures: a segmented group switch (same idiom as Explore's chart-type switch).
  // Picking a group shows every figure in it as its own panel on one page — see
  // renderPaperFigureGroup — instead of picking a single figure from a dropdown.
  const groupSwitch = $('#paperGroupSwitch');
  if (!state.paperFigureGroup) state.paperFigureGroup = PAPER_FIGURE_GROUP_ORDER[0];
  PAPER_FIGURE_GROUP_ORDER.forEach(groupName => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'seg-btn' + (groupName === state.paperFigureGroup ? ' is-active' : '');
    btn.textContent = groupName;
    btn.dataset.group = groupName;
    btn.addEventListener('click', () => {
      if (state.paperFigureGroup === groupName) return;
      state.paperFigureGroup = groupName;
      $$('#paperGroupSwitch .seg-btn').forEach(b => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      renderVisualize();
    });
    groupSwitch.appendChild(btn);
  });

  const VIZ_GROUP_HINTS = {
    explore: 'Pick your own rows, columns and breakdowns to explore the data freely.',
    paper: 'Every figure from the paper and supplement, grouped by topic — filterable, but not reconfigurable.',
  };

  $$('#vizSubtabs .viz-subtab').forEach(tab => {
    tab.addEventListener('click', () => {
      const group = tab.dataset.group;
      if (group === state.vizGroup) return;
      state.vizGroup = group;
      $$('#vizSubtabs .viz-subtab').forEach(t => t.classList.remove('is-active'));
      tab.classList.add('is-active');
      $('#vizSubtabHint').textContent = VIZ_GROUP_HINTS[group] || '';
      $('#chartTypeSwitch').hidden = group !== 'explore';
      $('#paperGroupSwitch').hidden = group !== 'paper';
      $('#paperFigureJumpNav').hidden = group !== 'paper';
      $('#exportDropdown').hidden = group !== 'explore';
      if (group === 'explore') {
        Object.values(dimsPanels).forEach(sel => { $(sel).hidden = true; });
        if (dimsPanels[state.chartType]) $(dimsPanels[state.chartType]).hidden = false;
      } else {
        $('#heatmapDims').hidden = true;
        $('#barDims').hidden = true;
      }
      renderVisualize();
    });
  });
}

/* =================================================================
   Export
================================================================= */
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function timestamp() { return new Date().toISOString().slice(0, 10); }

function csvField(v) {
  v = v == null ? '' : String(v);
  if (/[",\n\r]/.test(v)) return '"' + v.replace(/"/g, '""') + '"';
  return v;
}

function exportTableCSV() {
  try {
    const cols = currentColumns();
    if (!cols.length) { showErrorBanner('Export CSV: no columns are visible — enable at least one column first.'); return; }
    const lines = [cols.map(csvField).join(',')];
    lastFiltered.forEach(row => {
      lines.push(cols.map(c => csvField((row[c] || '').trim())).join(','));
    });
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    downloadBlob(blob, 'wric-papers-' + timestamp() + '.csv');
  } catch (e) {
    showErrorBanner('CSV export failed: ' + e.message);
  }
}

// Generalized so each Paper Figures panel can export just its own chart (there's no single
// "current chart" any more now that a whole group of figures shows on one page at once).
// Explore's shared toolbar export buttons are thin wrappers around these, scoped to #vizCanvas.
function exportSVGFrom(containerEl, filenameBase) {
  try {
    const svg = containerEl ? containerEl.querySelector('svg') : null;
    if (!svg) { showErrorBanner('Export SVG: no chart is currently rendered. Wait for it to finish loading and try again.'); return; }
    const clone = svg.cloneNode(true);
    clone.setAttribute('xmlns', SVG_NS);
    const xml = '<?xml version="1.0" standalone="no"?>\r\n' + new XMLSerializer().serializeToString(clone);
    downloadBlob(new Blob([xml], { type: 'image/svg+xml' }), 'wric-' + filenameBase + '-' + timestamp() + '.svg');
  } catch (e) {
    showErrorBanner('SVG export failed: ' + e.message);
  }
}

function exportPNGFrom(containerEl, filenameBase) {
  try {
    const svg = containerEl ? containerEl.querySelector('svg') : null;
    if (!svg) { showErrorBanner('Export PNG: no chart is currently rendered. Wait for it to finish loading and try again.'); return; }
    const w = parseFloat(svg.getAttribute('width'));
    const h = parseFloat(svg.getAttribute('height'));
    const clone = svg.cloneNode(true);
    clone.setAttribute('xmlns', SVG_NS);
    const xml = new XMLSerializer().serializeToString(clone);
    const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = 2;
        const canvas = document.createElement('canvas');
        canvas.width = w * scale;
        canvas.height = h * scale;
        const ctx = canvas.getContext('2d');
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        canvas.toBlob(blob => {
          if (!blob) { showErrorBanner('PNG export failed: the browser could not encode the image. Try the SVG export instead.'); return; }
          downloadBlob(blob, 'wric-' + filenameBase + '-' + timestamp() + '.png');
        }, 'image/png');
      } catch (e) {
        URL.revokeObjectURL(url);
        showErrorBanner('PNG export failed: ' + e.message + '. Try the SVG export instead.');
      }
    };
    img.onerror = () => { URL.revokeObjectURL(url); showErrorBanner('PNG export failed: the browser could not render the chart image. Try the SVG export instead.'); };
    img.src = url;
  } catch (e) {
    showErrorBanner('PNG export failed: ' + e.message);
  }
}

function exportChartSVG() { exportSVGFrom($('#vizCanvas'), state.chartType); }
function exportChartPNG() { exportPNGFrom($('#vizCanvas'), state.chartType); }

function setupDropdowns() {
  $$('.dropdown').forEach(dropdown => {
    const toggle = dropdown.querySelector(':scope > button');
    if (!toggle) return;
    toggle.addEventListener('click', e => {
      e.stopPropagation();
      const willOpen = !dropdown.classList.contains('is-open');
      $$('.dropdown').forEach(d => d.classList.remove('is-open'));
      dropdown.classList.toggle('is-open', willOpen);
    });
  });
  document.addEventListener('click', e => {
    $$('.dropdown').forEach(d => { if (!d.contains(e.target)) d.classList.remove('is-open'); });
  });
}

function setupExportButtons() {
  $('#exportCsvBtn').addEventListener('click', exportTableCSV);
  $('#exportPngBtn').addEventListener('click', () => { exportChartPNG(); $('#exportDropdown').classList.remove('is-open'); });
  $('#exportSvgBtn').addEventListener('click', () => { exportChartSVG(); $('#exportDropdown').classList.remove('is-open'); });
}

/* =================================================================
   View tabs (table / visualize)
================================================================= */
function setupViewTabs() {
  $$('.view-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      hideTooltip();
      $$('.view-tab').forEach(t => { t.classList.remove('is-active'); t.setAttribute('aria-selected', 'false'); });
      tab.classList.add('is-active');
      tab.setAttribute('aria-selected', 'true');
      state.view = tab.dataset.view;
      $('#view-table').hidden = state.view !== 'table';
      $('#view-visualize').hidden = state.view !== 'visualize';
      if (state.view === 'visualize') {
        // A chart-driven drill-down only makes sense while looking at the table it
        // produced; going back to Visualize drops it rather than silently scoping charts.
        if (state.drillDown.length) { state.drillDown = []; renderDrillDownChip(); }
        renderVisualize();
      }
    });
  });
}

/* =================================================================
   Theme
================================================================= */
function initTheme() {
  let saved = null;
  try { saved = localStorage.getItem('wric-theme'); } catch (e) {}
  if (saved === 'dark' || saved === 'light') document.documentElement.setAttribute('data-theme', saved);

  $('#themeToggle').addEventListener('click', () => {
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const current = document.documentElement.getAttribute('data-theme') || (prefersDark ? 'dark' : 'light');
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('wric-theme', next); } catch (e) {}
    renderTable();
    if (state.view === 'visualize') renderVisualize();
  });
}

/* =================================================================
   Mobile sidebar
================================================================= */
function setupSidebarMobile() {
  const sidebar = $('#sidebar'), scrim = $('#sidebarScrim');
  const open = () => { sidebar.classList.add('is-open'); scrim.classList.add('is-open'); };
  const close = () => { sidebar.classList.remove('is-open'); scrim.classList.remove('is-open'); };
  $('#sidebarToggle').addEventListener('click', () => {
    sidebar.classList.contains('is-open') ? close() : open();
  });
  scrim.addEventListener('click', close);
}

/* =================================================================
   Misc buttons
================================================================= */
const PAPER_CITATION = 'Ziegenbein N, Hohwü Voigt J, Fogh Rubenius SE, Maleckar MM, Løkke Funck K, Piaggi P, Chen KY, Hulman A, Jessen N. '
  + 'Mapping Whole-Room Indirect Calorimetry Research and Reporting Practices, 2016–2026: A Systematic Scoping Review. '
  + 'Zenodo; 2026. Preprint. doi:10.5281/zenodo.25384568';

function setupMiscButtons() {
  $('#resetFilters').addEventListener('click', resetFilters);
  $('#emptyReset').addEventListener('click', resetFilters);

  const copyBtn = $('#copyCitationBtn');
  copyBtn.addEventListener('click', async () => {
    const label = copyBtn.querySelector('span:last-child');
    const original = label.textContent;
    try {
      await navigator.clipboard.writeText(PAPER_CITATION);
      copyBtn.classList.add('is-copied');
      label.textContent = 'Copied!';
    } catch (e) {
      showErrorBanner('Could not copy automatically — please select and copy the citation text manually.');
    }
    setTimeout(() => { copyBtn.classList.remove('is-copied'); label.textContent = original; }, 1600);
  });
}

/* =================================================================
   Error state
================================================================= */
function showLoadError(err) {
  const shell = document.querySelector('.app-shell');
  shell.textContent = '';
  const wrap = document.createElement('div');
  wrap.style.cssText = 'max-width:560px;margin:80px auto;padding:32px;text-align:center;color:var(--text-secondary);';
  const h = document.createElement('h2');
  h.style.cssText = 'color:var(--text-primary);margin-bottom:12px;';
  h.textContent = 'Could not load ' + DATA_URL.split('?')[0];
  const p1 = document.createElement('p');
  p1.textContent = 'This page loads data with fetch(), which browsers block on a plain file:// path. Serve this folder with a local static server, then reload.';
  const pre = document.createElement('pre');
  pre.style.cssText = 'text-align:left;background:var(--surface-3);padding:14px 16px;border-radius:8px;overflow-x:auto;';
  pre.textContent = 'cd "' + '<project folder>' + '"\npython3 -m http.server 8000\n# then open http://localhost:8000';
  const p2 = document.createElement('p');
  p2.style.cssText = 'font-size:12px;color:var(--text-muted);margin-top:16px;';
  p2.textContent = String(err && err.message ? err.message : err);
  wrap.append(h, p1, pre, p2);
  shell.appendChild(wrap);
}

/* =================================================================
   Init
================================================================= */
function update() {
  renderDynamicFilters();
  renderDrillDownChip();
  renderTable();
  if (state.view === 'visualize') renderVisualize();
}

async function init() {
  initTheme();
  loadPersistedColumns();

  // no-store: the CSV changes independently of BUILD_VERSION (editing the data file doesn't
  // bump the app's cache-busting query string), so a normal cached fetch can silently keep
  // serving an old copy of the data after it's been updated on disk. Always get the latest.
  const res = await fetch(DATA_URL, { cache: 'no-store' });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' while fetching ' + DATA_URL);
  const text = await res.text();
  const parsed = parseCSV(text);
  const header = parsed[0];
  data = parsed.slice(1).map(r => {
    const obj = {};
    header.forEach((h, i) => { if (h === '') return; obj[h] = (r[i] || '').trim(); });
    return obj;
  });

  $('#totalCount').textContent = data.length.toLocaleString();

  loadPersistedActiveFilters();
  initFilterValues();

  setupYearSlider();
  setupSearch();
  setupColumnsPanel();
  setupTableToolbar();
  setupTableScrollMirror();
  setupVizControls();
  setupViewTabs();
  setupSidebarMobile();
  setupMiscButtons();
  setupDropdowns();
  setupColumnFilterPopover();
  setupExportButtons();

  update();
}

init().catch(showLoadError);
