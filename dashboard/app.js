// Token Launch Radar — Dashboard App
// Reads window.RADAR (written by main.ts) and renders the board, filters, detail drawer, methodology.
// No network: all data is local in data.js.

(function () {
  'use strict';

  const DATA = window.RADAR;
  if (!DATA) return;

  const app = document.getElementById('board');
  const state = {
    q: '',
    category: 'all',
    chain: 'all',
    minTvl: 0,
    watchlistOnly: false,
    sort: 'implied',
    dir: -1,
    selected: null,
    view: 'pre-token'
  };

  // Formatters
  const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (n >= 1e12) return '$' + (n / 1e12).toFixed(2) + 'T';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return '—';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return days + 'd';
  }
  function fmtTvlShort(n) {
    if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return Math.round(n / 1e3) + 'K';
    return String(n);
  }

  // Element factory
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    if (attrs) {
      Object.entries(attrs).forEach(([k, v]) => {
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'html') node.innerHTML = v;
        else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
        else if (v !== null && v !== undefined) node.setAttribute(k, v);
      });
    }
    children.flat().forEach(child => {
      if (child === null || child === undefined) return;
      if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else if (Array.isArray(child)) child.forEach(c => c && node.appendChild(c));
      else node.appendChild(child);
    });
    return node;
  }

  // Hash routing for shareable state
  function readHash() {
    const hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    const params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('minTvl')) state.minTvl = parseFloat(params.get('minTvl')) || 0;
    if (params.get('watchlist') === 'true') state.watchlistOnly = true;
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('view')) state.view = params.get('view');
  }
  function writeHash() {
    const params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.minTvl > 0) params.set('minTvl', String(state.minTvl));
    if (state.watchlistOnly) params.set('watchlist', 'true');
    if (state.selected) params.set('p', state.selected);
    if (state.view !== 'pre-token') params.set('view', state.view);
    const next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  // Data accessors
  function allChains() {
    const set = new Set();
    DATA.rows.forEach(r => r.chains.forEach(c => set.add(c)));
    return Array.from(set).sort();
  }
  function allCategories() {
    return Array.from(new Set(DATA.rows.map(r => r.category || 'Other'))).sort();
  }
  function filteredRows() {
    const q = state.q.trim().toLowerCase();
    return DATA.rows.filter(r => {
      if (state.watchlistOnly && !DATA.watchlist.includes(r.slug)) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && !r.chains.includes(state.chain)) return false;
      if (state.minTvl > 0 && r.tvl_usd < state.minTvl) return false;
      if (q) {
        const hay = [r.name, r.slug, r.category || '', ...r.chains].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }
  function sortedRows(list) {
    return list.slice().sort((a, b) => {
      let av, bv;
      switch (state.sort) {
        case 'name': av = a.name.toLowerCase(); bv = b.name.toLowerCase(); break;
        case 'tvl': av = a.tvl_usd; bv = b.tvl_usd; break;
        case 'growth': av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; break;
        case 'age': av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; break;
        case 'confidence': {
          const order = { high: 3, medium: 2, low: 1 };
          av = order[a.confidence] || 0; bv = order[b.confidence] || 0; break;
        }
        default: av = a.implied_value_usd; bv = b.implied_value_usd;
      }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }
  function getRow(slug) {
    return DATA.rows.find(r => r.slug === slug);
  }
  function maxImplied(rows) {
    return rows.length ? Math.max(...rows.map(r => r.implied_value_usd)) : 1;
  }

  // Confidence badge
  function confidenceBadge(conf) {
    const labels = { high: 'High', medium: 'Med', low: 'Low' };
    const cls = { high: 'conf-high', medium: 'conf-medium', low: 'conf-low' };
    return el('span', { class: 'chip ' + cls[conf] }, labels[conf]);
  }

  // Growth chip
  function growthChip(pct) {
    if (pct === null || pct === undefined) return el('span', { class: 'chip chip-gray' }, '—');
    return el('span', { class: 'chip ' + (pct >= 0 ? 'chip-green' : 'chip-red') }, fmtPct(pct));
  }

  // Header
  function renderHeader() {
    return el('header', { class: 'header' },
      el('div', { class: 'brand' },
        el('span', { class: 'brand-mark' }),
        el('span', { class: 'brand-name', text: 'Token Launch Radar' })
      ),
      el('div', { class: 'header-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama Protocol Index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  // Hero / Summary
  function renderHero() {
    const maxImp = maxImplied(DATA.rows);
    const top = DATA.rows[0];
    return el('section', { class: 'hero' },
      el('div', null,
        el('h1', { class: 'hero-title', text: DATA.watchlist_size + ' Watchlist Protocols Ranked by Implied Value' }),
        el('p', { class: 'hero-desc', text: 'The watchlist is the floor: every protocol with ≥$' + (DATA.floor_usd / 1e6).toFixed(0) + 'M TVL and no token on record. The early radar adds ' + DATA.early_size + ' pre-token protocols below that floor. Implied value is a peer-multiple model, not a price target.' })
      ),
      el('div', { class: 'stats' },
        el('div', { class: 'stat' }, el('span', { class: 'stat-label', text: 'Protocols Scanned' }), el('span', { class: 'stat-value', text: String(DATA.rows.length) })),
        el('div', { class: 'stat' }, el('span', { class: 'stat-label', text: 'Pre-Token Found' }), el('span', { class: 'stat-value', text: String(DATA.board_size) })),
        el('div', { class: 'stat' }, el('span', { class: 'stat-label', text: 'Watchlist Coverage' }), el('span', { class: 'stat-value accent', text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'stat' }, el('span', { class: 'stat-label', text: 'Aggregate Implied Value' }), el('span', { class: 'stat-value', text: fmtUsd(DATA.rows.reduce((s, r) => s + r.implied_value_usd, 0)) })),
        el('div', { class: 'stat' }, el('span', { class: 'stat-label', text: 'Top Pick' }), el('span', { class: 'stat-value', text: top ? top.name : '—' }))
      )
    );
  }

  // Controls
  function renderControls() {
    const categories = allCategories();
    const chains = allChains();

    const search = el('input', { type: 'search', id: 'q', class: 'control-input', placeholder: 'Search name, category, chain…', value: state.q, 'aria-label': 'Search protocols' });
    search.addEventListener('input', () => { state.q = search.value; writeHash(); render(); });

    const catSelect = el('select', { id: 'category', class: 'control-select', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All Categories' }),
      categories.map(c => el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }))
    );
    catSelect.addEventListener('change', () => { state.category = catSelect.value; writeHash(); render(); });

    const chainSelect = el('select', { id: 'chain', class: 'control-select', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All Chains' }),
      chains.map(c => el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }))
    );
    chainSelect.addEventListener('change', () => { state.chain = chainSelect.value; writeHash(); render(); });

    const minTvlInput = el('input', { type: 'number', id: 'minTvl', class: 'control-input', placeholder: 'Min TVL (USD)', value: state.minTvl || '', min: '0', step: '1000000', 'aria-label': 'Minimum TVL' });
    minTvlInput.addEventListener('input', () => { state.minTvl = parseFloat(minTvlInput.value) || 0; writeHash(); render(); });

    const watchlistToggle = el('input', { type: 'checkbox', id: 'watchlistOnly', checked: state.watchlistOnly });
    watchlistToggle.addEventListener('change', () => { state.watchlistOnly = watchlistToggle.checked; writeHash(); render(); });

    const preTab = el('button', { type: 'button', class: 'tab-btn', 'aria-selected': state.view === 'pre-token', text: 'Pre-Token', onclick: () => { state.view = 'pre-token'; state.selected = null; writeHash(); render(); } });
    const liveTab = el('button', { type: 'button', class: 'tab-btn', 'aria-selected': state.view === 'live', text: 'Live Token', onclick: () => { state.view = 'live'; state.selected = null; writeHash(); render(); } });

    const clearFilters = el('button', { type: 'button', class: 'tab-btn', style: 'background: var(--border); color: var(--fg);', text: 'Clear Filters', onclick: () => { state.q = ''; state.category = 'all'; state.chain = 'all'; state.minTvl = 0; state.watchlistOnly = false; writeHash(); render(); } });

    const rows = filteredRows();
    const sorted = sortedRows(rows);
    const count = state.view === 'pre-token' ? sorted.length : DATA.live.length;

    return el('div', { class: 'controls' },
      el('div', { class: 'control-group' }, el('label', { class: 'control-label', for: 'q', text: 'Search' }), search),
      el('div', { class: 'control-group' }, el('label', { class: 'control-label', for: 'category', text: 'Category' }), catSelect),
      el('div', { class: 'control-group' }, el('label', { class: 'control-label', for: 'chain', text: 'Chain' }), chainSelect),
      el('div', { class: 'control-group' }, el('label', { class: 'control-label', for: 'minTvl', text: 'Min TVL' }), minTvlInput),
      el('div', { class: 'control-group' }, el('label', { class: 'control-label', for: 'watchlistOnly', text: 'Watchlist Only' }), watchlistToggle),
      el('div', { class: 'control-group' }, el('span', { class: 'control-label', text: 'View' }), el('div', { class: 'tabs' }, preTab, liveTab)),
      el('div', { class: 'control-group' }, clearFilters),
      el('span', { class: 'badge' }, state.view === 'pre-token' ? el('span', null, 'Showing ', el('strong', { text: String(count) }), ' of ', String(rows.length), ' rows') : el('span', null, el('strong', { text: String(DATA.live.length) }), ' live-token protocols') )
    );
  }

  // Sort header
  function sortHeader(key, label) {
    const active = state.sort === key;
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: () => { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        active ? el('span', { class: 'sort-icon active', 'aria-hidden': 'true', text: state.dir < 0 ? ' ▼' : ' ▲' }) : el('span', { class: 'sort-icon', 'aria-hidden': 'true', text: ' ↕' })
      )
    );
  }

  // Board table
  function renderBoard() {
    const rows = filteredRows();
    const sorted = sortedRows(rows);
    const maxImp = maxImplied(sorted);

    if (sorted.length === 0) {
      return el('div', { class: 'panel' },
        el('div', { class: 'empty' },
          el('h3', { text: 'No protocols match your filters' }),
          el('p', { text: 'Try clearing the search, expanding the category, or lowering the minimum TVL.' }),
          el('button', { class: 'tab-btn', style: 'margin-top: 8px; background: var(--accent); color: var(--bg); border-radius: var(--radius-sm);', type: 'button', text: 'Clear All Filters', onclick: () => { state.q = ''; state.category = 'all'; state.chain = 'all'; state.minTvl = 0; state.watchlistOnly = false; writeHash(); render(); } })
        )
      );
    }

    const tbody = el('tbody');
    sorted.forEach(r => {
      const isSelected = state.selected === r.slug;
      const barWidth = Math.max(3, Math.round((r.implied_value_usd / maxImp) * 100));
      const growthCls = r.change_7d === null ? '' : r.change_7d >= 0 ? '' : 'negative';
      const tr = el('tr', {
        'data-selected': isSelected ? 'true' : 'false',
        class: isSelected ? 'selected' : '',
        tabindex: '0',
        onclick: () => openDetail(r.slug),
        onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', { class: 'name-cell' },
          el('div', { class: 'name-info' },
            el('span', { class: 'name-main', text: r.name }),
            el('span', { class: 'name-meta', text: (r.category || 'Other') + ' • ' + (r.chains.slice(0, 3).join(', ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '')) })
          )
        ),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num' + (growthCls ? ' ' + growthCls : ''), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null,
          el('div', { class: 'implied-cell' },
            el('div', { class: 'value-bar' }, el('div', { class: 'value-bar-fill', style: 'width:' + barWidth + '%' })),
            el('span', { class: 'value-text', text: fmtUsd(r.implied_value_usd) })
          )
        ),
        el('td', null, confidenceBadge(r.confidence))
      );
      tbody.appendChild(tr);
    });

    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'name-meta', text: 'Pre-token protocols — strongest implied value first. Click a row for model details and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d Change'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied Value'),
            el('th', { scope: 'col', text: 'Confidence' })
          )),
          tbody
        )
      )
    );
  }

  // Live token table
  function renderLiveTable() {
    const tbody = el('tbody');
    DATA.live.forEach((r, i) => {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: String(i + 1) }),
        el('td', { class: 'name-cell' },
          el('div', { class: 'name-info' },
            el('span', { class: 'name-main', text: r.name }),
            el('span', { class: 'name-meta', text: (r.category || 'Other') + ' • ' + (r.chains.slice(0, 3).join(', ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '')) })
          )
        ),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? '' : 'negative'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'chip chip-green', text: 'Trading' }))
      ));
    });

    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'name-meta', text: 'Live-token protocols — already trading, market cap shown. Set aside from pre-token ranking.' }),
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: '#' }),
            el('th', { scope: 'col', text: 'Protocol' }),
            el('th', { scope: 'col', text: 'TVL' }),
            el('th', { scope: 'col', text: '7d' }),
            el('th', { scope: 'col', text: 'Market Cap' }),
            el('th', { scope: 'col', text: 'Status' })
          )),
          tbody
        )
      )
    );
  }

  // Methodology section
  function renderMethodology() {
    const m = DATA.model;
    return el('section', { class: 'methodology' },
      el('h2', { text: 'How Implied Value Is Computed' }),
      el('div', { class: 'methodology-body' },
        el('p', { text: 'Every pre-token protocol is scored by the same function using only figures from this DefiLlama snapshot. No protocol name is special-cased.' }),
        el('p', { text: '1. Peer Multiple: For each category, the median market-cap/TVL ratio of token-bearing protocols in that category. If fewer than ' + m.min_peers_for_category_median + ' peers exist, the global median (' + m.min_peers_for_category_median + ' peers minimum) is used instead.' }),
        el('p', { text: '2. Base Implied FDV = TVL × Category Median Multiple.' }),
        el('p', { text: '3. Momentum: 7-day TVL change clamped at ±' + m.momentum_cap_pct + '%, applied as a multiplier (1 + change/100).' }),
        el('p', { text: '4. Maturity: Days since listed_at with no token. Linear from ' + (m.maturity_floor * 100).toFixed(0) + '% to ' + (m.maturity_ceiling * 100).toFixed(0) + '% over ' + m.maturity_cap_days + ' days (capped). Unknown age uses ' + m.unknown_age_days + ' days.' }),
        el('p', { text: '5. Breadth: Number of unique chains. Each chain adds ' + (m.breadth_per_chain * 100).toFixed(0) + '%, capped at ' + (m.breadth_ceiling * 100).toFixed(0) + '% total.' }),
        el('p', { text: '6. Final Implied Value = Base × Momentum × Maturity × Breadth, bounded to $' + m.implied_value_min.toLocaleString() + '–$' + (m.implied_value_max / 1e12).toFixed(0) + 'T.' }),
        el('p', { text: 'Confidence: High (≥5 peers + known age + category), Medium (≥3 peers + age or category), Low (otherwise).' })
      ),
      el('div', { class: 'methodology-formula', text:
        'implied = clamp( tvl × median_mcap_tvl\n' +
        '  × (1 + clamp(change_7d, -' + m.momentum_cap_pct + ', ' + m.momentum_cap_pct + ') / 100)\n' +
        '  × (maturity_floor + min(age_days, ' + m.maturity_cap_days + ') / ' + m.maturity_cap_days + ' × (maturity_ceiling - maturity_floor))\n' +
        '  × min(1 + chains × ' + m.breadth_per_chain + ', ' + m.breadth_ceiling + ')\n' +
        ', ' + m.implied_value_min + ', ' + m.implied_value_max + ' )'
      })
    );
  }

  // Detail drawer
  const detailEl = el('div', { class: 'detail', id: 'detail', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'detail-title' });
  const overlayEl = el('div', { class: 'detail-overlay' });
  detailEl.addEventListener('click', (e) => { if (e.target === detailEl) closeDetail(); });
  overlayEl.addEventListener('click', closeDetail);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && detailEl.classList.contains('open')) closeDetail(); });

  function openDetail(slug) {
    const row = getRow(slug);
    if (!row) return;
    state.selected = slug;
    writeHash();
    detailEl.innerHTML = '';
    detailEl.appendChild(renderDetailHeader(row));
    detailEl.appendChild(renderDetailModel(row));
    detailEl.appendChild(renderDetailFarmPlan(row));
    detailEl.appendChild(renderDetailPeers(row));
    if (!detailEl.isConnected) document.body.appendChild(detailEl);
    if (!overlayEl.isConnected) document.body.appendChild(overlayEl);
    // Force reflow then add open class for transition
    detailEl.offsetHeight; // eslint-disable-line no-unused-expressions
    overlayEl.offsetHeight;
    detailEl.classList.add('open');
    overlayEl.classList.add('open');
  }

  function closeDetail() {
    state.selected = null;
    writeHash();
    detailEl.classList.remove('open');
    overlayEl.classList.remove('open');
  }

  function renderDetailHeader(row) {
    return el('div', { class: 'detail-header' },
      el('div', { class: 'detail-header-left' },
        el('span', { class: 'detail-badge', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'detail-sub', text: (row.category || 'Other') + ' • ' + row.chains.join(', ') })
      ),
      el('button', { class: 'detail-close', type: 'button', 'aria-label': 'Close details', text: '✕', onclick: closeDetail })
    );
  }

  function renderDetailModel(row) {
    // Compute base implied FDV: implied / (momentum * maturity * breadth)
    const baseImpliedFdv = row.implied_value_usd / (row.momentum_multiplier * row.maturity_multiplier * row.breadth_multiplier);
    return el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied Value Breakdown' }),
      el('div', { class: 'equation' },
        el('div', { class: 'equation-row' }, el('span', { class: 'equation-label', text: 'TVL' }), el('span', { class: 'equation-value', text: fmtUsd(row.tvl_usd) })),
        el('div', { class: 'equation-row' }, el('span', { class: 'equation-label', text: 'Category Median Multiple' }), el('span', { class: 'equation-value', text: row.category_median_multiple.toFixed(4) + 'x' })),
        el('div', { class: 'equation-row' }, el('span', { class: 'equation-label', text: 'Peer Count' }), el('span', { class: 'equation-value', text: String(row.peer_count) })),
        el('div', { class: 'equation-row' }, el('span', { class: 'equation-label', text: 'Base Implied FDV' }), el('span', { class: 'equation-value', text: fmtUsd(Math.round(baseImpliedFdv)) })),
        el('div', { class: 'equation-row' }, el('span', { class: 'equation-label', text: '7d TVL Change' }), el('span', { class: 'equation-value ' + (row.change_7d >= 0 ? 'positive' : 'negative'), text: fmtPct(row.change_7d) })),
        el('div', { class: 'equation-row' }, el('span', { class: 'equation-label', text: 'Momentum Multiplier' }), el('span', { class: 'equation-value', text: row.momentum_multiplier.toFixed(4) + 'x' })),
        el('div', { class: 'equation-row' }, el('span', { class: 'equation-label', text: 'Age (days since listed)' }), el('span', { class: 'equation-value', text: row.age_days === null ? 'Unknown' : String(row.age_days) + 'd' })),
        el('div', { class: 'equation-row' }, el('span', { class: 'equation-label', text: 'Maturity Multiplier' }), el('span', { class: 'equation-value', text: row.maturity_multiplier.toFixed(4) + 'x' })),
        el('div', { class: 'equation-row' }, el('span', { class: 'equation-label', text: 'Chain Count' }), el('span', { class: 'equation-value', text: String(row.chain_count) })),
        el('div', { class: 'equation-row' }, el('span', { class: 'equation-label', text: 'Breadth Multiplier' }), el('span', { class: 'equation-value', text: row.breadth_multiplier.toFixed(4) + 'x' })),
        el('div', { class: 'equation-row' }, el('span', { class: 'equation-label', text: 'Implied Value' }), el('span', { class: 'equation-value accent', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'name-meta', style: 'margin-top: 12px;', text: 'Thesis: ' + row.thesis })
    );
  }

  function renderDetailFarmPlan(row) {
    return el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm Plan' }),
      el('p', { class: 'name-meta', text: 'Concrete steps with estimated costs and time. Adjust capital to your risk tolerance.' }),
      el('ol', { class: 'steps' },
        row.farm_steps.map((s, i) => {
          // Parse the step text into action, cost, time
          const costIdx = s.indexOf(' Cost: ');
          const timeIdx = s.indexOf(' Time: ');
          const action = costIdx >= 0 ? s.slice(0, costIdx) : s;
          const cost = costIdx >= 0 && timeIdx >= 0 ? s.slice(costIdx + 7, timeIdx) : '';
          const time = timeIdx >= 0 ? s.slice(timeIdx + 7).replace(/\.$/, '') : '';
          return el('li', { class: 'step' },
            el('span', { class: 'step-num', text: String(i + 1) }),
            el('span', { class: 'step-action', text: action }),
            el('div', { class: 'step-meta' },
              cost ? el('span', { class: 'cost', text: '$' + cost }) : null,
              time ? el('span', { class: 'time', text: '⏱ ' + time }) : null
            )
          );
        })
      )
    );
  }

  function renderDetailPeers(row) {
    const cat = row.category;
    if (!cat) return null;
    const peers = DATA.rows
      .filter(r => r.category === cat && r.slug !== row.slug)
      .sort((a, b) => b.implied_value_usd - a.implied_value_usd)
      .slice(0, 8);
    if (peers.length === 0) return null;

    return el('section', { class: 'detail-section' },
      el('h3', { text: 'Category Peers (' + cat + ')' }),
      el('div', { class: 'peers' },
        el('div', { class: 'peer-row head' }, el('span', { text: 'Protocol' }), el('span', { class: 'peer-tvl', text: 'TVL' }), el('span', { class: 'peer-implied', text: 'Implied Value' }), el('span', { class: 'peer-rank', text: 'Rank' })),
        peers.map((p, i) => el('div', { class: 'peer-row' },
          el('span', { class: 'peer-name', text: p.name + (p.slug === row.slug ? ' (this)' : '') }),
          el('span', { class: 'peer-tvl', text: fmtUsd(p.tvl_usd) }),
          el('span', { class: 'peer-implied' + (p.implied_value_usd > row.implied_value_usd ? ' accent' : ''), text: fmtUsd(p.implied_value_usd) }),
          el('span', { class: 'peer-rank', text: '#' + p.rank })
        ))
      )
    );
  }

  // Main render
  function render() {
    app.textContent = '';
    const shell = el('div', { class: 'shell' });
    shell.appendChild(renderHeader());
    shell.appendChild(renderHero());
    shell.appendChild(renderControls());
    shell.appendChild(state.view === 'pre-token' ? renderBoard() : renderLiveTable());
    if (state.view === 'pre-token') shell.appendChild(renderMethodology());
    shell.appendChild(el('footer', { class: 'footer' }, 'Token Launch Radar • ' + DATA.model_version + ' model • Data from DefiLlama snapshot ' + DATA.as_of));
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');

    if (state.selected) openDetail(state.selected);
  }

  // Init
  readHash();
  render();
  window.addEventListener('popstate', () => { readHash(); render(); });
})();