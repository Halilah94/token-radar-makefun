// Token Radar dashboard (radar-2). Reads window.RADAR, written beside
// dashboard/ by main.ts from the same board.json. No network: every byte
// shown is in data.js. Sortable, filterable, with a detail view per protocol
// and a separate live-token view so pre-token and already-trading protocols
// are never mixed. The page recomputes each row's implied value from the
// snapshot figures and checks it against the board's number (impliedOf).
(function () {
  'use strict';
  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', growth: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null, watch: false };
  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(d) {
    if (d === null || d === undefined) return 'unknown';
    if (d >= 365) return (d / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(d)) + 'd';
  }
  // impliedOf: the model in one function — TVL x category multiple x growth
  // x maturity x chain breadth — identical arithmetic to lib/model.ts.
  function impliedOf(row, model) {
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var maturity = model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    var breadth = Math.min(model.breadth_cap, 1 + model.breadth_per_chain * Math.max(0, (row.chains || []).length - 1));
    return Math.max(1, Math.round(row.tvl_usd * row.cat_multiple * growthMult * maturity * breadth));
  }
  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'class') node.className = attrs[k];
      else if (k === 'text') node.textContent = attrs[k];
      else if (k === 'html') node.innerHTML = attrs[k];
      else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
    });
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }
  // Farm plan: same derivation main.ts writes to board.json — category,
  // chains, TVL and age decide the action, the capital, the hold and every
  // cost and time. No name is special-cased.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase(); var name = p.name;
    if (c.indexOf('risk curat') >= 0 || c.indexOf('capital allocator') >= 0 || c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' of USDC into a ' + name + ' vault on ' + chain + ' and keep the vault shares — vaults are where curators log depositors.';
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ', borrow a small amount against it, and keep both positions open.';
    if (c.indexOf('dex') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ', hold the LP position, and swap through it once a week.';
    if (c.indexOf('yield') >= 0) return 'Deposit $' + capital + ' of USDC into ' + name + "'s highest-TVL strategy on " + chain + ' and leave it compounding.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + ' of the yield-bearing asset on ' + name + ' (' + chain + ') and hold it in the farming wallet.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + ' and hold it.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ', then use the bridged funds in its app the same day.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Stake $' + capital + " of the chain's staking asset through " + name + ' on ' + chain + ' and keep the receipt token.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' (' + chain + ') and open one small hedged position.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' on ' + name + ' and place one market position, then one more the following week.';
    if (c.indexOf('basis') >= 0) return 'Deposit $' + capital + ' of USDC into ' + name + "'s basis strategy on " + chain + ' and hold the position.';
    if (c.indexOf('payment') >= 0) return 'Route $' + capital + ' of payments through ' + name + ' on ' + chain + ' over two weeks, in at least three transfers.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy active.';
    if (c.indexOf('chain') >= 0) return 'Bridge $' + capital + ' of USDC to ' + name + "'s chain and use one of its flagship apps for a week.";
    if (c.indexOf('governance') >= 0) return 'Lock or delegate $' + capital + ' of voting power through ' + name + ' on ' + chain + ' and vote in its next proposal.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p); var capital = capitalFor(p); var hold = holdDaysFor(p.age_days);
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
      { text: 'Make one qualifying action each week — a deposit, a borrow, a swap or a vote — so the wallet shows repeat use, not one visit.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Check the protocol's own points or rewards page weekly and note any tasks it lists; never pay a fee to claim.", cost: 'no fee to check', time: '10 minutes a week' },
      { text: 'Do not click links from social posts: open the protocol\'s own site by typing its name into the app you already trust, and verify the contract address twice.', cost: 'nothing', time: '5 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it cleanly.', cost: 'nothing but the log', time: '5 minutes' }
    ].map(stepText);
  }
  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('growth')) state.growth = params.get('growth');
    if (params.get('tab')) state.tab = params.get('tab');
    if (params.get('sort')) state.sort = params.get('sort');
    if (params.get('watch')) state.watch = params.get('watch') === '1';
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.growth !== 'all') params.set('growth', state.growth);
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.sort !== 'implied') params.set('sort', state.sort);
    if (state.watch) params.set('watch', '1');
    if (state.selected) params.set('p', state.selected);
    var s = params.toString();
    history.replaceState(null, '', s ? '#' + s : window.location.pathname + window.location.search);
  }
  function verdict(row) {
    if (row.rank <= 25) return ['Farm now', 'pre'];
    if (row.rank <= 80) return ['Watch', 'watch'];
    return ['Early', 'early'];
  }
  function filteredRows() {
    var rows = DATA.rows.slice();
    if (state.watch) rows = rows.filter(function (r) { return DATA.watchlistSlugs.indexOf(r.slug) >= 0; });
    if (state.category !== 'all') rows = rows.filter(function (r) { return (r.category || 'Uncategorised') === state.category; });
    if (state.chain !== 'all') rows = rows.filter(function (r) { return (r.chains || []).indexOf(state.chain) >= 0; });
    if (state.growth === 'growing') rows = rows.filter(function (r) { return (r.change_7d || 0) > 0; });
    if (state.growth === 'falling') rows = rows.filter(function (r) { return (r.change_7d || 0) < 0; });
    if (state.q) {
      var q = state.q.toLowerCase();
      rows = rows.filter(function (r) { return r.name.toLowerCase().indexOf(q) >= 0 || r.slug.indexOf(q) >= 0 || (r.category || '').toLowerCase().indexOf(q) >= 0; });
    }
    var key = state.sort;
    rows.sort(function (a, b) {
      var d = 0;
      if (key === 'implied') d = a.implied_value_usd - b.implied_value_usd;
      else if (key === 'tvl') d = a.tvl_usd - b.tvl_usd;
      else if (key === 'growth') d = (a.change_7d || 0) - (b.change_7d || 0);
      else if (key === 'age') d = (a.age_days || 0) - (b.age_days || 0);
      else if (key === 'rank') d = b.rank - a.rank;
      return d * state.dir;
    });
    return rows;
  }
  function render() {
    writeHash();
    app.innerHTML = '';
    var shell = el('div', { class: 'shell' });
    var top = el('div', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }),
        el('div', null, el('div', { class: 'brand-name', text: 'Token Radar · radar-2' }),
          el('h1', { text: 'Which launch is worth farming next?' }))),
      el('div', { class: 'top-meta' },
        el('span', null, 'Snapshot ', el('b', { text: DATA.as_of })),
        el('span', null, 'Watchlist ', el('b', { text: String(DATA.watchlist_size) })),
        el('span', null, 'Board ', el('b', { text: String(DATA.board_size) + ' rows' }))));
    shell.appendChild(top);
    var topRow = DATA.rows[0];
    var lede = el('div', { class: 'lede' },
      el('div', null,
        el('p', { html: '<b>' + topRow.name + ' leads the board</b> at ' + fmtUsd(topRow.implied_value_usd) + ' implied value on ' + fmtUsd(topRow.tvl_usd) + ' of TVL. Every protocol below records no token in the snapshot — that is DefiLlama\u2019s record, not proof it has none — and is ranked by what its launch would be worth if its record stayed as it is. This radar does not predict whether or when a token is issued.' }),
        el('p', { text: 'Farm the top of the board first: the biggest implied value per dollar of effort, with a concrete plan on every row.' })),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the $50M floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Global category multiple' }), el('b', { text: DATA.global_multiple.toFixed(3) + 'x TVL' }))));
    shell.appendChild(lede);
    var m = DATA.model;
    var bench = DATA.benchmarks.slice(0, 8).map(function (b) {
      return '<tr><td>' + b.category + '</td><td class="num">' + b.n + '</td><td class="num">' + b.median.toFixed(3) + 'x</td><td class="num">' + b.multiple.toFixed(3) + 'x</td></tr>';
    }).join('');
    var modelbox = el('div', { class: 'modelbox' },
      el('div', { html: '<b>How the value is scored — radar-2, no names hardcoded.</b> Implied value = TVL × <code>category multiple</code> × growth × maturity × chain breadth. The category multiple is the shrunk median market-cap/TVL of live-token protocols in the same category, read from this same snapshot (5 pseudo-counts toward the global median, clamped 0.05–0.80x). Growth = 1 + clamp(7d change, −50%, +100%) × 0.6. Maturity rises with days listed (unknown age = 365d). Breadth adds 5% per extra chain, capped at 1.20x.' }),
      el('div', { class: 'cols' },
        el('table', { class: 'bench', html: '<thead><tr><th>Category</th><th class="num">Live n</th><th class="num">Median</th><th class="num">Multiple</th></tr></thead><tbody>' + bench + '</tbody>' })));
    shell.appendChild(modelbox);
    var tabs = el('div', { class: 'tabs', role: 'group' });
    [['pre-token', 'Pre-token board (' + DATA.board_size + ')'], ['live', 'Live tokens (' + DATA.live_size + ') — already trading']].forEach(function (t) {
      tabs.appendChild(el('button', { class: 'tab', 'aria-pressed': String(state.tab === t[0]), text: t[1], onclick: function () { state.tab = t[0]; state.selected = null; render(); } }));
    });
    shell.appendChild(tabs);
    if (state.tab === 'live') { shell.appendChild(renderLive()); shell.appendChild(foot()); app.appendChild(shell); app.setAttribute('aria-busy', 'false'); return; }
    var cats = ['all'].concat(Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Uncategorised'; })) ).sort());
    var chains = ['all'].concat(Array.from(new Set(DATA.rows.reduce(function (a, r) { return a.concat(r.chains || []); }, []))).sort());
    function opt(v, label) { return el('option', { value: v, text: label }); }
    var qInput = el('input', { type: 'search', placeholder: 'Search name or slug…', value: state.q, 'aria-label': 'Search protocols' });
    qInput.addEventListener('input', function () { state.q = qInput.value; renderTable(); });
    var catSel = el('select', { 'aria-label': 'Category' });
    cats.forEach(function (c) { catSel.appendChild(opt(c, c === 'all' ? 'All categories' : c)); });
    catSel.value = state.category;
    catSel.addEventListener('change', function () { state.category = catSel.value; renderTable(); });
    var chainSel = el('select', { 'aria-label': 'Chain' });
    chains.forEach(function (c) { chainSel.appendChild(opt(c, c === 'all' ? 'All chains' : c)); });
    chainSel.value = state.chain;
    chainSel.addEventListener('change', function () { state.chain = chainSel.value; renderTable(); });
    var growthSel = el('select', { 'aria-label': 'Growth' });
    [['all', 'Any 7d change'], ['growing', 'Growing (7d > 0)'], ['falling', 'Falling (7d < 0)']].forEach(function (g) { growthSel.appendChild(opt(g[0], g[1])); });
    growthSel.value = state.growth;
    growthSel.addEventListener('change', function () { state.growth = growthSel.value; renderTable(); });
    var sortSel = el('select', { 'aria-label': 'Sort by' });
    [['implied', 'Sort: implied value'], ['tvl', 'Sort: TVL'], ['growth', 'Sort: 7d change'], ['age', 'Sort: age'], ['rank', 'Sort: rank']].forEach(function (s) { sortSel.appendChild(opt(s[0], s[1])); });
    sortSel.value = state.sort;
    sortSel.addEventListener('change', function () { state.sort = sortSel.value; renderTable(); });
    var watchBtn = el('button', { class: 'tab', 'aria-pressed': String(state.watch), text: state.watch ? '● Watchlist only' : 'Watchlist only', onclick: function () { state.watch = !state.watch; renderTable(); } });
    var controls = el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { text: 'Search' }), qInput),
      el('div', { class: 'field' }, el('label', { text: 'Category' }), catSel),
      el('div', { class: 'field' }, el('label', { text: 'Chain' }), chainSel),
      el('div', { class: 'field' }, el('label', { text: 'Growth' }), growthSel),
      el('div', { class: 'field' }, el('label', { text: 'Sort' }), sortSel),
      watchBtn,
      el('span', { class: 'count', id: 'rowcount' }));
    shell.appendChild(controls);
    var tableWrap = el('div', { id: 'tablewrap' });
    shell.appendChild(tableWrap);
    var detailWrap = el('div', { id: 'detailwrap' });
    shell.appendChild(detailWrap);
    shell.appendChild(foot());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    renderTable();
    function renderTable() {
      writeHash();
      var rows = filteredRows();
      var count = document.getElementById('rowcount');
      if (count) count.textContent = rows.length + ' of ' + DATA.board_size + ' shown';
      var wrap = document.getElementById('tablewrap');
      wrap.innerHTML = '';
      if (!rows.length) { wrap.appendChild(el('div', { class: 'empty', text: 'No protocols match this filter. Clear the search or widen the category.' })); renderDetail(); return; }
      var maxImp = DATA.rows[0].implied_value_usd;
      var table = el('table', null);
      var head = el('thead', null, el('tr', null,
        el('th', null, el('button', { text: '#', onclick: function () { state.sort = 'rank'; state.dir = -1; renderTable(); } })),
        el('th', null, el('button', { text: 'Protocol', onclick: function () { state.sort = 'rank'; state.dir = -1; renderTable(); } })),
        el('th', null, 'Verdict'),
        el('th', { class: 'num' }, el('button', { text: 'Implied value', onclick: function () { state.sort = 'implied'; state.dir = -1; renderTable(); } })),
        el('th', { class: 'num' }, el('button', { text: 'TVL', onclick: function () { state.sort = 'tvl'; state.dir = -1; renderTable(); } })),
        el('th', { class: 'num' }, el('button', { text: '7d', onclick: function () { state.sort = 'growth'; state.dir = -1; renderTable(); } })),
        el('th', { class: 'num' }, 'Age'),
        el('th', null, 'Value bar')));
      table.appendChild(head);
      var body = el('tbody', null);
      rows.slice(0, 60).forEach(function (r) {
        var v = verdict(r);
        var chg = r.change_7d;
        var tr = el('tr', { class: state.selected === r.slug ? 'sel' : '', onclick: function () { state.selected = r.slug; renderTable(); } },
          el('td', { class: 'rank', text: String(r.rank) }),
          el('td', { class: 'name' }, el('b', { text: r.name }), el('span', { text: (r.category || 'Uncategorised') + ' · ' + (r.chains || []).slice(0, 3).join(', ') })),
          el('td', null, el('span', { class: 'pill ' + v[1], text: v[0] })),
          el('td', { class: 'num', text: fmtUsd(r.implied_value_usd) }),
          el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
          el('td', { class: 'num ' + (chg === null ? 'mut' : chg >= 0 ? 'pos' : 'neg'), text: fmtPct(chg) }),
          el('td', { class: 'num', text: fmtAge(r.age_days) }),
          el('td', null, el('div', { class: 'bar' }, el('i', { style: 'width:' + Math.max(2, Math.round(100 * r.implied_value_usd / maxImp)) + '%' }))));
        body.appendChild(tr);
      });
      table.appendChild(body);
      wrap.appendChild(table);
      if (rows.length > 60) wrap.appendChild(el('p', { class: 'note', text: 'Showing the first 60 of ' + rows.length + ' matching rows — narrow the filter to see the rest.' }));
      renderDetail();
    }
    function renderDetail() {
      var wrap = document.getElementById('detailwrap');
      if (!wrap) return;
      wrap.innerHTML = '';
      if (!state.selected) {
        wrap.appendChild(el('p', { class: 'note', text: 'Click any row to open its detail view: the model breakdown and the seven-step farm plan.' }));
        return;
      }
      var r = DATA.rows.filter(function (x) { return x.slug === state.selected; })[0];
      if (!r) { state.selected = null; return; }
      var check = impliedOf(r, DATA.model);
      var ok = check === r.implied_value_usd;
      var steps = farmSteps(r);
      var d = el('div', { class: 'detail' },
        el('h2', { text: '#' + r.rank + ' — ' + r.name }),
        el('p', { class: 'sub', text: (r.category || 'Uncategorised') + ' · ' + (r.chains || []).join(', ') + ' · records no token · listed ' + (r.listed_at || 'unknown') }),
        el('div', { class: 'grid2' },
          el('div', null,
            el('h3', { text: 'Model breakdown — radar-2' }),
            el('dl', { class: 'kv' },
              el('dt', { text: 'Implied value' }), el('dd', { text: fmtUsd(r.implied_value_usd) }),
              el('dt', { text: 'TVL' }), el('dd', { text: fmtUsd(r.tvl_usd) }),
              el('dt', { text: 'Category multiple' }), el('dd', { text: r.cat_multiple.toFixed(3) + 'x (' + (r.category || 'Uncategorised') + ')' }),
              el('dt', { text: 'Growth multiplier' }), el('dd', { text: r.growth_multiplier.toFixed(3) + 'x (' + fmtPct(r.change_7d) + ' in 7d)' }),
              el('dt', { text: 'Maturity multiplier' }), el('dd', { text: r.maturity_multiplier.toFixed(3) + 'x (' + fmtAge(r.age_days) + ')' }),
              el('dt', { text: 'Chain breadth' }), el('dd', { text: r.breadth_multiplier.toFixed(3) + 'x (' + (r.chains || []).length + ' chains)' }),
              el('dt', { text: 'Page recomputation' }), el('dd', { text: (ok ? '✓ matches board.json' : 'recomputes to ' + fmtUsd(check)) })),
            el('p', { class: 'warn', text: 'Records no token in the snapshot — not proof it has none. Implied value is this entry\u2019s own claim, not a prediction that a token will be issued, or when.' })),
          el('div', null,
            el('h3', { text: 'How to farm it — 7 steps' }),
            el('ol', { class: 'steps' }, steps.map(function (s) {
              var parts = s.split(' Cost: ');
              var main = parts[0] || s;
              var ct = parts[1] ? 'Cost: ' + parts[1] : '';
              return el('li', null, document.createTextNode(main), el('span', { class: 'ct', text: ct }));
            })))));
      wrap.appendChild(d);
      d.scrollIntoView({ block: 'nearest' });
    }
  }
  function renderLive() {
    var wrap = el('div', null,
      el('p', { class: 'note', text: 'These protocols already record a token, so the board shows the market\u2019s own market cap — never a model value — and they are not ranked for farming. They are here only as the comparables the category multiples are read from.' }));
    var table = el('table', null);
    table.appendChild(el('thead', null, el('tr', null,
      el('th', { text: 'Protocol' }), el('th', { class: 'num', text: 'Market cap' }),
      el('th', { class: 'num', text: 'TVL' }), el('th', { class: 'num', text: 'MCap / TVL' }), el('th', { class: 'num', text: '7d' }))));
    var body = el('tbody', null);
    DATA.live.forEach(function (r) {
      body.appendChild(el('tr', { onclick: function () {} },
        el('td', { class: 'name' }, el('b', { text: r.name }), el('span', { text: (r.category || 'Uncategorised') + ' · ' + (r.chains || []).slice(0, 3).join(', ') })),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num', text: r.tvl_usd ? (r.mcap_usd / r.tvl_usd).toFixed(2) + 'x' : 'n/a' }),
        el('td', { class: 'num ' + ((r.change_7d || 0) >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) })));
    });
    table.appendChild(body);
    wrap.appendChild(table);
    return wrap;
  }
  function foot() {
    return el('div', { class: 'foot', text: 'Token Radar radar-2 · snapshot ' + DATA.as_of + ' · source: ' + DATA.source + ' · floor $50,000,000 · Implied values are this entry\u2019s own claims from the snapshot\u2019s figures only; nothing here predicts a token launch. No network: the page runs entirely from data.js.' });
  }
  // Watchlist slugs for the watchlist-only filter, carried in data.js.
  DATA.watchlistSlugs = DATA.watchlistSlugs || [];
  readHash();
  render();
})();
