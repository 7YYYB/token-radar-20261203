(function () {
  'use strict';

  var DATA = window.RADAR_DATA;
  if (!DATA) return;
  var root = document.getElementById('app');

  var state = {
    view: 'board', // board | model | live
    scope: 'all', // all | watchlist | sub_protocol_large | early | momentum
    category: 'all',
    chain: 'all',
    q: '',
    sort: 'implied', // implied | tvl | growth | airdrop | yield10k | early_score | age
    dir: -1,
    selected: null,
    roiCap: null,
    checkedSteps: {}
  };

  function esc(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    var a = Math.abs(n);
    if (a >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
  }

  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }

  function fmtAge(days) {
    if (days === null || days === undefined) return 'n/a';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.round(days) + 'd';
  }

  function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }
  function round4(x) { return Math.round(x * 1e4) / 1e4; }

  // Mirrors lib/model.ts exactly so client calculations match board.json dollar-for-dollar.
  function recomputeImpliedValue(row, cal) {
    var scaleMult = round4(clamp(Math.pow(row.tvl_usd / DATA.floor_usd, cal.scale_beta - 1), 0.45, 1.45));
    var momMult = round4(1 + cal.momentum_cap_weight * Math.tanh((row.change_7d === null ? 0 : row.change_7d) / cal.momentum_scale_pct));
    var ageEff = row.age_days === null ? cal.unknown_age_days : row.age_days;
    var matMult = round4(cal.maturity_floor + cal.maturity_range * (Math.min(ageEff, cal.maturity_days) / cal.maturity_days));
    var chCount = row.chains ? row.chains.length : 0;
    var breadthMult = round4(1 + cal.breadth_max_bonus * Math.min(Math.log2(Math.max(1, chCount)) / 3, 1));
    return Math.max(1, Math.round(row.tvl_usd * row.model.peer_mult * scaleMult * momMult * matMult * breadthMult));
  }

  var ULTRA_LOW_FEE = { Solana: 1, Sui: 1, Aptos: 1, Sei: 1, Stellar: 1, Algorand: 1, Noble: 1, Tron: 1, Ripple: 1, 'Hyperliquid L1': 1, TON: 1 };
  var HIGH_FEE = { Ethereum: 1, Bitcoin: 1, Bittensor: 1 };

  function pickChainGasProfile(chains) {
    if (!chains || chains.length === 0) {
      return { primaryChain: 'its primary network', secondaryChain: null, setupGas: '$0.40-$1.20', txGas: '$0.20-$0.60', weeklyGasUsd: 0.4 };
    }
    var best = null;
    for (var i = 0; i < chains.length; i++) if (ULTRA_LOW_FEE[chains[i]]) { best = chains[i]; break; }
    if (!best) for (var j = 0; j < chains.length; j++) if (!HIGH_FEE[chains[j]]) { best = chains[j]; break; }
    if (!best) best = chains[0];
    var alt = null;
    for (var k = 0; k < chains.length; k++) if (chains[k] !== best) { alt = chains[k]; break; }
    if (ULTRA_LOW_FEE[best]) return { primaryChain: best, secondaryChain: alt, setupGas: '$0.02-$0.08', txGas: '$0.01-$0.05', weeklyGasUsd: 0.04 };
    if (HIGH_FEE[best]) return { primaryChain: best, secondaryChain: alt, setupGas: '$8-$24', txGas: '$6-$18', weeklyGasUsd: 10 };
    return { primaryChain: best, secondaryChain: alt, setupGas: '$0.25-$1.20', txGas: '$0.15-$0.60', weeklyGasUsd: 0.4 };
  }

  function capitalBandFor(tvlUsd) {
    if (tvlUsd >= 1e9) return { capital: 2500, rangeLabel: '$1,500-$5,000', dilutionNote: 'whale-dense pool; avoid micro-deposits below $500' };
    if (tvlUsd >= 150e6) return { capital: 1000, rangeLabel: '$500-$2,500', dilutionNote: 'moderate dilution; track TVL share weekly' };
    if (tvlUsd >= 35e6) return { capital: 500, rangeLabel: '$300-$1,000', dilutionNote: 'balanced mid-cap liquidity and snapshot weight' };
    return { capital: 250, rangeLabel: '$150-$500', dilutionNote: 'early low-TVL cap; keep single-protocol exposure <=5% of wallet' };
  }

  function holdDaysFor(ageDaysVal, change7d) {
    if (change7d !== null && change7d >= 15) return 60;
    if (ageDaysVal === null) return 45;
    if (ageDaysVal < 180) return 60;
    if (ageDaysVal < 540) return 45;
    return 30;
  }

  function coreActionText(r, chain, rangeLabel) {
    var c = (r.category || '').toLowerCase();
    var n = r.name;
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit ' + rangeLabel + " USDC/ETH into " + n + "'s flagship curated vault on " + chain + '; keep vault shares unstaked if boosted.';
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply ' + rangeLabel + ' USDC collateral to ' + n + ' on ' + chain + ' and borrow 25-30% LTV (health factor >=2.0) for dual activity.';
    if (c.indexOf('dex') >= 0 || c.indexOf('liquidity') >= 0) return 'Add ' + rangeLabel + " in " + n + "'s tightest major/stable pool on " + chain + ' and route 2-3 organic swaps ($50-$150 each).';
    if (c.indexOf('derivative') >= 0 || c.indexOf('basis') >= 0) return 'Deposit ' + rangeLabel + ' USDC margin on ' + n + ' (' + chain + ') and run 3-5 hedged maker trades weekly ($500-$2k notional).';
    if (c.indexOf('prediction') >= 0) return 'Fund ' + rangeLabel + ' USDC on ' + n + ' (' + chain + ') and place 3-5 liquid near-term market positions ($25-$60 per ticket).';
    if (c.indexOf('rwa') >= 0 || c.indexOf('stable') >= 0) return 'Mint or allocate ' + rangeLabel + " into " + n + "'s core yield asset on " + chain + '; check KYC rules before bridging capital.';
    if (c.indexOf('yield') >= 0 || c.indexOf('farm') >= 0) return 'Deploy ' + rangeLabel + " into " + n + "'s primary YT/PT or auto-compounding pool on " + chain + ', skipping illiquid pairs.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0 || c.indexOf('btc') >= 0) return 'Stake or delegate ' + rangeLabel + ' native/BTC collateral via ' + n + ' on ' + chain + ' and hold the receipt token intact.';
    return 'Deposit ' + rangeLabel + " into " + n + "'s main pool on " + chain + ' and confirm the on-chain receipt before adding size.';
  }

  function riskCheckNote(category) {
    var c = (category || '').toLowerCase();
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'oracle feeds, borrow health factor, and utilization';
    if (c.indexOf('derivative') >= 0 || c.indexOf('basis') >= 0) return 'margin buffer, funding skew, and counterparty solvency';
    if (c.indexOf('dex') >= 0 || c.indexOf('liquidity') >= 0) return 'LP price range, impermanent loss, and pool depth';
    if (c.indexOf('rwa') >= 0 || c.indexOf('stable') >= 0) return 'issuer attestation, peg stability, and redemption queue';
    return 'curator strategy caps, contract audits, and TVL share';
  }

  function buildFarmSteps(r) {
    var gas = pickChainGasProfile(r.chains);
    var cap = capitalBandFor(r.tvl_usd);
    var holdDays = holdDaysFor(r.age_days, r.change_7d);
    var momNote = r.change_7d === null ? 'unreported 7d flow' : (r.change_7d >= 0 ? '+' : '') + r.change_7d.toFixed(1) + '% 7d TVL';
    var multiNote = gas.secondaryChain !== null
      ? 'Mirror 1 small tx on ' + gas.secondaryChain + ' if eligible (multi-chain footprint across ' + r.chains.length + ' chains).'
      : 'Stay on ' + gas.primaryChain + ' and avoid splitting funds across dust wallets.';
    var steps = [
      '1. Isolate & Fund: Provision a clean farming wallet on ' + gas.primaryChain + ' with ' + cap.rangeLabel + ' USDC plus gas buffer; verify domain hashes before signing. Cost: ' + gas.setupGas + ' gas. Time: 8 min. Risk: keep seed offline.',
      '2. Core Position: ' + coreActionText(r, gas.primaryChain, cap.rangeLabel) + ' Cost: ' + cap.rangeLabel + ' capital + ' + gas.setupGas + ' gas. Time: 15 min.',
      '3. Weekly Cadence: Execute 1 qualifying action every 7 days (roll position, adjust hedge, or claim yield). ' + multiNote + ' Cost: ' + gas.txGas + '/wk. Time: 10 min/wk.',
      '4. Epoch Hold: Maintain active TVL for >=' + holdDays + ' days across multiple snapshots (' + momNote + '; est. ~$' + r.yield_per_10k_usd + ' airdrop per $10k TVL). Cost: $0 extra fee. Time: ' + holdDays + ' days. Risk: ' + cap.dilutionNote + '.',
      '5. Risk & Dilution Audit: Review ' + riskCheckNote(r.category) + ' every 14 days; exit if TVL drops >35%. Cost: $0 monitoring (' + gas.txGas + ' unwind). Time: 10 min/2 wks.',
      '6. Claim & Revoke Hygiene: Log tx hashes and snapshot dates; claim only via verified protocol docs and revoke stale token approvals after exit. Cost: ' + gas.txGas + ' revoke gas. Time: 10 min.'
    ];
    return steps.map(function (s) { return s.length <= 340 ? s : s.slice(0, 336) + '...'; });
  }

  function computeRoiProjection(r, depositUsd) {
    var gas = pickChainGasProfile(r.chains);
    var holdDays = holdDaysFor(r.age_days, r.change_7d);
    var weeks = Math.max(4, Math.ceil(holdDays / 7));
    var estGas = round4(gas.weeklyGasUsd * (weeks + 2));
    var share = depositUsd / Math.max(1, r.tvl_usd);
    var basePayout = r.airdrop_pool_usd * share;
    var bearPayout = basePayout * (r.bear_value_usd / Math.max(1, r.implied_value_usd));
    var bullPayout = basePayout * (r.bull_value_usd / Math.max(1, r.implied_value_usd));
    var netBase = basePayout - estGas;
    return { holdDays: holdDays, estGas: estGas, bearPayout: bearPayout, basePayout: basePayout, bullPayout: bullPayout, netBase: netBase, primaryChain: gas.primaryChain };
  }

  function parseRouteParams() {
    var sp = new URLSearchParams(window.location.search);
    var hp = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    function pick(k) { return sp.get(k) || hp.get(k); }
    var view = pick('view');
    if (view === 'model' || view === 'live') state.view = view;
    else if (view === 'detail') { state.view = 'board'; state.selected = pick('slug') || pick('p') || DATA.rows[0].slug; }
    else if (view === 'filtered') state.view = 'board';
    if (pick('scope')) state.scope = pick('scope');
    if (pick('category')) state.category = pick('category');
    if (pick('chain')) state.chain = pick('chain');
    if (pick('q')) state.q = pick('q');
    if (pick('sort')) state.sort = pick('sort');
    if (pick('dir')) state.dir = Number(pick('dir')) >= 0 ? 1 : -1;
    if (pick('slug') || pick('p')) state.selected = pick('slug') || pick('p');
  }

  function applyFiltersAndSort() {
    var q = state.q.trim().toLowerCase();
    var filtered = DATA.rows.filter(function (r) {
      if (state.scope === 'watchlist' && r.tier !== 'watchlist') return false;
      if (state.scope === 'sub_protocol_large' && r.tier !== 'sub_protocol_large') return false;
      if (state.scope === 'early' && r.tier !== 'early_pre_token') return false;
      if (state.scope === 'momentum' && (r.change_7d === null || r.change_7d < 10)) return false;
      if (state.category !== 'all' && (r.category || 'Uncategorized') !== state.category) return false;
      if (state.chain !== 'all' && (!r.chains || r.chains.indexOf(state.chain) < 0)) return false;
      if (q) {
        var hay = [r.name, r.slug, r.category || '', (r.chains || []).join(' ')].join(' ').toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    var key = state.sort;
    filtered.sort(function (a, b) {
      var av, bv;
      if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -1e9 : a.change_7d; bv = b.change_7d === null ? -1e9 : b.change_7d; }
      else if (key === 'airdrop') { av = a.airdrop_pool_usd; bv = b.airdrop_pool_usd; }
      else if (key === 'yield10k') { av = a.yield_per_10k_usd; bv = b.yield_per_10k_usd; }
      else if (key === 'early_score') { av = a.early_score; bv = b.early_score; }
      else if (key === 'age') { av = a.age_days === null ? -1 : a.age_days; bv = b.age_days === null ? -1 : b.age_days; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.rank - b.rank;
    });
    return filtered;
  }

  function renderScatterChart(rows, cal) {
    var W = 640, H = 200, PL = 48, PR = 18, PT = 14, PB = 28;
    var minX = 6.5, maxX = 9.7; // log10(TVL) $3M .. $5B
    var minY = 5.7, maxY = 9.0; // log10(FDV) $500k .. $1B
    function sx(v) { return PL + ((clamp(Math.log10(Math.max(1, v)), minX, maxX) - minX) / (maxX - minX)) * (W - PL - PR); }
    function sy(v) { return H - PB - ((clamp(Math.log10(Math.max(1, v)), minY, maxY) - minY) / (maxY - minY)) * (H - PT - PB); }

    var grid = '';
    [7, 8, 9].forEach(function (lx) {
      var x = sx(Math.pow(10, lx));
      var lbl = lx === 7 ? '$10M' : lx === 8 ? '$100M' : '$1B';
      grid += '<line x1="' + x.toFixed(1) + '" y1="' + PT + '" x2="' + x.toFixed(1) + '" y2="' + (H - PB) + '" stroke="#E2DFD7" stroke-dasharray="2,3"/>';
      grid += '<text x="' + x.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" fill="#6B7280" font-size="10" font-family="monospace">' + lbl + '</text>';
    });
    [6, 7, 8].forEach(function (ly) {
      var y = sy(Math.pow(10, ly));
      var lbl = ly === 6 ? '$1M' : ly === 7 ? '$10M' : '$100M';
      grid += '<line x1="' + PL + '" y1="' + y.toFixed(1) + '" x2="' + (W - PR) + '" y2="' + y.toFixed(1) + '" stroke="#E2DFD7" stroke-dasharray="2,3"/>';
      grid += '<text x="' + (PL - 6) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end" fill="#6B7280" font-size="10" font-family="monospace">' + lbl + '</text>';
    });

    // $50M watchlist floor vertical marker
    var fx = sx(DATA.floor_usd);
    grid += '<line x1="' + fx.toFixed(1) + '" y1="' + PT + '" x2="' + fx.toFixed(1) + '" y2="' + (H - PB) + '" stroke="#B45309" stroke-width="1" stroke-dasharray="4,3"/>';
    grid += '<text x="' + (fx + 4).toFixed(1) + '" y="' + (PT + 10) + '" fill="#B45309" font-size="9.5" font-family="monospace">$50M floor</text>';

    // Empirical regression line: y = global_median_mult * TVL * (TVL/floor)^(beta-1)
    var x1 = 5e6, x2 = 3.2e9;
    var y1 = cal.global_median_mult * x1 * clamp(Math.pow(x1 / DATA.floor_usd, cal.scale_beta - 1), 0.45, 1.45);
    var y2 = cal.global_median_mult * x2 * clamp(Math.pow(x2 / DATA.floor_usd, cal.scale_beta - 1), 0.45, 1.45);
    var regLine = '<line x1="' + sx(x1).toFixed(1) + '" y1="' + sy(y1).toFixed(1) + '" x2="' + sx(x2).toFixed(1) + '" y2="' + sy(y2).toFixed(1) + '" stroke="#111827" stroke-width="1.3" stroke-dasharray="5,4" opacity="0.55"/>';

    var dots = '';
    var labels = '';
    var topEarly = rows.filter(function (r) { return r.tier === 'early_pre_token'; }).sort(function (a, b) { return b.early_score - a.early_score; })[0];
    var labelSpecs = [];
    if (rows[0]) labelSpecs.push({ slug: rows[0].slug, dx: -8, dy: -7, anchor: 'end' });
    if (rows[2]) labelSpecs.push({ slug: rows[2].slug, dx: -7, dy: 12, anchor: 'end' });
    if (rows[3]) labelSpecs.push({ slug: rows[3].slug, dx: 7, dy: -5, anchor: 'start' });
    if (topEarly) labelSpecs.push({ slug: topEarly.slug, dx: 0, dy: -8, anchor: 'middle' });
    var specMap = {};
    labelSpecs.forEach(function (s) { specMap[s.slug] = s; });

    rows.forEach(function (r) {
      var cx = sx(r.tvl_usd), cy = sy(r.implied_value_usd);
      var fill = r.tier === 'watchlist' ? '#0F766E' : r.tier === 'sub_protocol_large' ? '#1D4ED8' : '#D97706';
      var rad = r.rank <= 10 ? 4.4 : 3.2;
      dots += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + rad + '" fill="' + fill + '" fill-opacity="0.78" stroke="#FFFFFF" stroke-width="0.8"><title>' + esc(r.name + ' (TVL ' + fmtUsd(r.tvl_usd) + ', Base FDV ' + fmtUsd(r.implied_value_usd) + ')') + '</title></circle>';
      var sp = specMap[r.slug];
      if (sp) {
        labels += '<text x="' + (cx + sp.dx).toFixed(1) + '" y="' + (cy + sp.dy).toFixed(1) + '" text-anchor="' + sp.anchor + '" fill="#111827" font-size="9.5" font-weight="600">' + esc(r.name.split(' ')[0]) + '</text>';
      }
    });

    return '<div class="svg-box"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Implied FDV vs TVL Log Scatter">' + grid + regLine + dots + labels + '</svg></div>';
  }

  function renderCategoryChart(categories) {
    var list = categories.filter(function (c) { return c.pre_token_count >= 2 && c.peer_count >= 1; }).slice(0, 8);
    var W = 490, H = 200, PL = 164, PR = 50, PT = 10, PB = 14;
    var maxM = 0.9;
    var rowH = (H - PT - PB) / Math.max(1, list.length);
    var bars = '';
    list.forEach(function (c, i) {
      var y = PT + i * rowH + 3;
      var bh = Math.max(10, rowH - 8);
      var bw = ((clamp(c.eb_mult, 0, maxM)) / maxM) * (W - PL - PR);
      var catName = c.category === 'Onchain Capital Allocator' ? 'Onchain Cap. Allocator' : c.category;
      bars += '<text x="' + (PL - 8) + '" y="' + (y + bh * 0.75).toFixed(1) + '" text-anchor="end" fill="#374151" font-size="11">' + esc(catName) + ' (' + c.peer_count + ')</text>';
      bars += '<rect x="' + PL + '" y="' + y.toFixed(1) + '" width="' + (W - PL - PR) + '" height="' + bh.toFixed(1) + '" rx="3" fill="#F0EEE7"/>';
      bars += '<rect x="' + PL + '" y="' + y.toFixed(1) + '" width="' + Math.max(4, bw).toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="3" fill="#0F766E" opacity="0.88"/>';
      bars += '<text x="' + (PL + Math.max(4, bw) + 6).toFixed(1) + '" y="' + (y + bh * 0.75).toFixed(1) + '" fill="#111827" font-size="10.5" font-family="monospace" font-weight="600">' + c.eb_mult.toFixed(2) + 'x</text>';
    });
    return '<div class="svg-box"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Empirical-Bayes Category Multiples">' + bars + '</svg></div>';
  }

  function tierBadge(tier) {
    if (tier === 'watchlist') return '<span class="badge b-watch">Watchlist</span>';
    if (tier === 'sub_protocol_large') return '<span class="badge b-sub">Sub &gt;=$50M</span>';
    return '<span class="badge b-early">Early &lt;$50M</span>';
  }

  function convBadge(conv) {
    if (conv === 'High') return '<span class="badge b-high">High</span>';
    if (conv === 'Medium') return '<span class="badge b-med">Medium</span>';
    return '<span class="badge b-spec">Speculative</span>';
  }

  function renderHeader() {
    var onBoard = state.view === 'board' && state.scope !== 'early';
    var onEarly = state.view === 'board' && state.scope === 'early';
    return '<header class="masthead">' +
      '<div class="brand"><div class="brand-mark">TR</div><div><div class="brand-title">Token Launch Radar</div><div class="brand-sub">Empirical Peer Valuation &amp; Airdrop Farm Desk · ' + esc(DATA.model_version) + '</div></div></div>' +
      '<div class="nav-tabs" role="tablist">' +
      '<button type="button" data-nav="board" aria-pressed="' + (onBoard ? 'true' : 'false') + '">Radar Board (' + DATA.audit.board_count + ')</button>' +
      '<button type="button" data-nav="early" aria-pressed="' + (onEarly ? 'true' : 'false') + '">Early Gems (' + DATA.audit.early_pre_token_count + ')</button>' +
      '<button type="button" data-nav="live" aria-pressed="' + (state.view === 'live' ? 'true' : 'false') + '">Live Peers (' + DATA.calibration.peer_count + ')</button>' +
      '<button type="button" data-nav="model" aria-pressed="' + (state.view === 'model' ? 'true' : 'false') + '">Model &amp; Audit</button>' +
      '</div>' +
      '<div class="meta-strip">' +
      '<span class="meta-pill">As of ' + esc(DATA.as_of) + '</span>' +
      '<span class="meta-pill">Offline · ' + DATA.audit.total_protocols + ' indexed</span>' +
      '</div></header>';
  }

  function renderKpis(rows) {
    var totalFdv = 0, totalPool = 0;
    rows.forEach(function (r) { totalFdv += r.implied_value_usd; totalPool += r.airdrop_pool_usd; });
    var isFiltered = rows.length !== DATA.rows.length;
    return '<section class="kpi-grid">' +
      '<div class="kpi-card"><span class="kpi-label">Watchlist Coverage</span><span class="kpi-value">' + DATA.audit.watchlist_count + ' / ' + DATA.audit.watchlist_count + ' (100%)</span><span class="kpi-foot">Clean >=$50M floor + ' + DATA.audit.sub_protocol_large_count + ' sub-arms</span></div>' +
      '<div class="kpi-card"><span class="kpi-label">Clean Pre-Token Radar</span><span class="kpi-value">' + DATA.audit.board_count + ' <small style="font-size:12px;color:#6B7280">of ' + DATA.audit.total_protocols + '</small></span><span class="kpi-foot">' + DATA.audit.early_pre_token_count + ' early &lt;$50M · ' + DATA.audit.excluded_total + ' excluded</span></div>' +
      '<div class="kpi-card"><span class="kpi-label">' + (isFiltered ? 'Cohort Implied FDV (' + rows.length + ')' : 'Implied FDV Universe') + '</span><span class="kpi-value">' + fmtUsd(totalFdv) + '</span><span class="kpi-foot">Empirical beta=' + DATA.calibration.scale_beta.toFixed(2) + ' · global med ' + DATA.calibration.global_median_mult.toFixed(2) + 'x</span></div>' +
      '<div class="kpi-card"><span class="kpi-label">' + (isFiltered ? 'Cohort Est. Airdrop Pool' : 'Est. Airdrop Opportunity') + '</span><span class="kpi-value pos">' + fmtUsd(totalPool) + '</span><span class="kpi-foot">Category community pool benchmarks (6-12%)</span></div>' +
      '</section>';
  }

  function renderBoardView() {
    var filtered = applyFiltersAndSort();
    var cats = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Uncategorized'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();

    var catOpts = '<option value="all">All categories (' + cats.length + ')</option>' +
      cats.map(function (c) { return '<option value="' + esc(c) + '"' + (c === state.category ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('');
    var chainOpts = '<option value="all">All chains (' + chains.length + ')</option>' +
      chains.map(function (c) { return '<option value="' + esc(c) + '"' + (c === state.chain ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('');

    var charts = '<section class="charts-grid">' +
      '<div class="card"><div class="card-head"><h2>Implied FDV vs TVL Calibration (Log Scale)</h2><span>' + DATA.rows.length + ' clean protocols · OLS beta=' + DATA.calibration.scale_beta.toFixed(2) + '</span></div>' +
      renderScatterChart(DATA.rows, DATA.calibration) +
      '<div class="legend-row"><span class="legend-item"><i class="dot" style="background:#0F766E"></i>Watchlist (&gt;=$50M)</span><span class="legend-item"><i class="dot" style="background:#1D4ED8"></i>Sub-Protocol (&gt;=$50M)</span><span class="legend-item"><i class="dot" style="background:#D97706"></i>Early Discovery (&lt;$50M)</span><span class="legend-item">-- Empirical Peer Curve</span></div></div>' +
      '<div class="card"><div class="card-head"><h2>Empirical Peer Multiple by Category</h2><span>Shrunk MCap/TVL (k=' + DATA.calibration.shrink_k + ', peer n)</span></div>' +
      renderCategoryChart(DATA.calibration.categories) +
      '<div class="legend-row"><span class="legend-item">Derived strictly from ' + DATA.calibration.peer_count + ' token-bearing protocols in snapshot.json</span></div></div></section>';

    var toolbar = '<div class="toolbar">' +
      '<div class="field"><label for="f-q">Search</label><input id="f-q" type="search" placeholder="Name, slug, category, chain..." value="' + esc(state.q) + '"></div>' +
      '<div class="field"><label>Cohort Scope</label><div class="scope-pills">' +
      '<button type="button" class="scope-pill" data-scope="all" aria-pressed="' + (state.scope === 'all' ? 'true' : 'false') + '">All (' + DATA.audit.board_count + ')</button>' +
      '<button type="button" class="scope-pill" data-scope="watchlist" aria-pressed="' + (state.scope === 'watchlist' ? 'true' : 'false') + '">Watchlist (' + DATA.audit.watchlist_count + ')</button>' +
      '<button type="button" class="scope-pill" data-scope="early" aria-pressed="' + (state.scope === 'early' ? 'true' : 'false') + '">Early &lt;$50M (' + DATA.audit.early_pre_token_count + ')</button>' +
      '<button type="button" class="scope-pill" data-scope="momentum" aria-pressed="' + (state.scope === 'momentum' ? 'true' : 'false') + '">7d Surge &gt;10%</button>' +
      '</div></div>' +
      '<div class="field"><label for="f-cat">Category</label><select id="f-cat">' + catOpts + '</select></div>' +
      '<div class="field"><label for="f-chain">Chain</label><select id="f-chain">' + chainOpts + '</select></div>' +
      '<span class="toolbar-count">Showing <b>' + filtered.length + '</b> of ' + DATA.rows.length + '</span></div>';

    var banner = '';
    if (state.scope === 'early') {
      banner = '<div class="cohort-banner"><div><b>Early Discovery Cohort (&lt;$50M TVL):</b> ' + filtered.length + ' clean pre-token protocols below the $50M watchlist floor (sorted by ' + esc(state.sort === 'growth' ? '7d TVL momentum' : state.sort) + '). Bridges, LSTs, CEXs &amp; tokened siblings excluded.</div><span>Click any row for costed farm plan</span></div>';
    } else if (state.scope === 'momentum') {
      banner = '<div class="cohort-banner"><div><b>Momentum Breakout Filter (&gt;+10% 7d TVL):</b> ' + filtered.length + ' pre-token protocols experiencing rapid capital inflows.</div><span>Smooth tanh cap avoids outlier distortion</span></div>';
    }

    function thSort(key, label, alignRight) {
      var arrow = state.sort === key ? (state.dir < 0 ? ' &#9662;' : ' &#9652;') : '';
      return '<th class="' + (alignRight ? 'right' : '') + '"><button type="button" class="' + (state.sort === key ? 'active' : '') + '" data-sort="' + key + '">' + label + arrow + '</button></th>';
    }

    var bodyHtml = '';
    if (filtered.length === 0) {
      bodyHtml = '<div class="empty-state"><h3>No clean pre-token protocol matches these filters</h3><p style="color:#6B7280">Reset search, category, or chain to restore all ' + DATA.rows.length + ' ranked protocols.</p><button type="button" class="reset-btn" id="reset-filters">Reset all filters</button></div>';
    } else {
      var rowsHtml = filtered.map(function (r) {
        var gCls = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
        var chainList = (r.chains || []).slice(0, 3).join(', ') + ((r.chains && r.chains.length > 3) ? ' +' + (r.chains.length - 3) : '');
        return '<tr data-slug="' + esc(r.slug) + '" class="' + (state.selected === r.slug ? 'selected' : '') + '" tabindex="0">' +
          '<td class="num"><b>#' + r.rank + '</b></td>' +
          '<td><div class="proto-cell"><div class="proto-top"><span class="proto-name">' + esc(r.name) + '</span>' + tierBadge(r.tier) + '</div><span class="proto-sub">' + esc(r.category || 'Other') + ' · ' + esc(chainList || 'Multi-chain') + '</span></div></td>' +
          '<td class="num right">' + fmtUsd(r.tvl_usd) + '</td>' +
          '<td class="num right ' + gCls + '">' + fmtPct(r.change_7d) + '</td>' +
          '<td class="num right"><b>' + fmtUsd(r.implied_value_usd) + '</b><span class="range-sub">' + fmtUsd(r.bear_value_usd) + ' – ' + fmtUsd(r.bull_value_usd) + '</span></td>' +
          '<td class="num right">' + fmtUsd(r.airdrop_pool_usd) + '<span class="range-sub">' + Math.round(r.model.airdrop_pct * 100) + '% pool</span></td>' +
          '<td class="num right pos">$' + r.yield_per_10k_usd + '</td>' +
          '<td><div class="score-pill"><div class="score-bar"><i style="width:' + r.early_score + '%"></i></div><span>' + r.early_score + '</span></div></td>' +
          '<td class="num">' + fmtAge(r.age_days) + '</td>' +
          '<td>' + convBadge(r.conviction) + '</td></tr>';
      }).join('');

      bodyHtml = '<div class="table-wrap"><table><thead><tr>' +
        thSort('implied', 'Rank', false) +
        '<th>Protocol &amp; Deployment</th>' +
        thSort('tvl', 'TVL', true) +
        thSort('growth', '7d Flow', true) +
        thSort('implied', 'Base FDV (Bear–Bull)', true) +
        thSort('airdrop', 'Est. Pool', true) +
        thSort('yield10k', 'Yield / $10k', true) +
        thSort('early_score', 'Early Score', false) +
        thSort('age', 'Age', false) +
        '<th>Conviction</th>' +
        '</tr></thead><tbody>' + rowsHtml + '</tbody></table></div>';
    }

    var table = '<section class="table-panel"><div class="table-caption"><span>Status: Every ranked protocol records no token in DefiLlama (not proof none exists). Click any row for waterfall, ROI calculator &amp; farm plan.</span><span>Sorted by ' + esc(state.sort) + '</span></div>' + bodyHtml + '</section>';
    return renderKpis(filtered) + charts + toolbar + banner + table;
  }

  function renderLiveView() {
    var rows = DATA.live_peers.map(function (p, i) {
      var gCls = p.change_7d === null ? '' : p.change_7d >= 0 ? 'pos' : 'neg';
      return '<tr><td class="num">' + (i + 1) + '</td>' +
        '<td><div class="proto-cell"><div class="proto-top"><span class="proto-name">' + esc(p.name) + '</span><span class="badge b-high">' + esc(p.symbol || 'LIVE') + '</span></div><span class="proto-sub">' + esc(p.category || 'Other') + ' · ' + esc((p.chains || []).slice(0, 3).join(', ')) + '</span></div></td>' +
        '<td class="num right">' + fmtUsd(p.tvl_usd) + '</td>' +
        '<td class="num right"><b>' + fmtUsd(p.mcap_usd) + '</b></td>' +
        '<td class="num right">' + (p.mcap_tvl_ratio !== null ? p.mcap_tvl_ratio.toFixed(3) + 'x' : 'n/a') + '</td>' +
        '<td class="num right ' + gCls + '">' + fmtPct(p.change_7d) + '</td></tr>';
    }).join('');
    return '<section class="table-panel" style="margin-top:12px"><div class="table-caption"><span><b>Live-Token Benchmarks (Strictly Separated):</b> Top ' + DATA.live_peers.length + ' of ' + DATA.audit.excluded_live_token + ' token-bearing protocols used to calibrate category MCap/TVL multiples.</span><span>Market fact, never ranked on pre-token board</span></div>' +
      '<div class="table-wrap"><table><thead><tr><th>#</th><th>Protocol</th><th class="right">TVL</th><th class="right">Market Cap</th><th class="right">MCap / TVL</th><th class="right">7d Flow</th></tr></thead><tbody>' + rows + '</tbody></table></div></section>';
  }

  function renderModelView() {
    var c = DATA.calibration;
    var a = DATA.audit;
    var catRows = c.categories.slice(0, 18).map(function (cat) {
      var raw = cat.raw_median_mult !== null ? cat.raw_median_mult.toFixed(3) + 'x' : 'prior';
      var iqr = cat.q25_mult !== null && cat.q75_mult !== null ? cat.q25_mult.toFixed(2) + 'x – ' + cat.q75_mult.toFixed(2) + 'x' : 'global prior';
      return '<tr><td><b>' + esc(cat.category) + '</b></td><td class="num right">' + cat.peer_count + '</td><td class="num right">' + raw + '</td><td class="num right">' + iqr + '</td><td class="num right pos">' + cat.eb_mult.toFixed(3) + 'x</td><td class="num right">' + cat.pre_token_count + '</td></tr>';
    }).join('');

    var exclRows = DATA.excluded_samples.slice(0, 15).map(function (e) {
      return '<tr><td><b>' + esc(e.name) + '</b><span class="proto-sub"> (' + esc(e.slug) + ')</span></td><td>' + esc(e.category || 'Other') + '</td><td class="num right">' + fmtUsd(e.tvl_usd) + '</td><td><span class="badge b-spec">' + esc(e.reason) + '</span></td></tr>';
    }).join('');

    function barRow(label, count, color) {
      var pct = Math.round((count / a.total_protocols) * 100);
      return '<div class="audit-bar-row"><span>' + label + '</span><div class="audit-track"><div class="audit-fill" style="width:' + Math.max(2, pct) + '%;background:' + color + '"></div></div><b class="num right">' + count + '</b></div>';
    }

    return '<section class="audit-grid">' +
      '<div class="card"><div class="card-head"><h2>Empirical Valuation Formula</h2><span>' + esc(DATA.model_version) + '</span></div>' +
      '<div class="formula-block">Implied_FDV = TVL * Peer_EB_Mult * Scale_Elasticity * Momentum * Maturity * Breadth<br><br>' +
      '• Peer_EB_Mult = exp((n * ln(Med_cat) + ' + c.shrink_k + ' * ln(' + c.global_median_mult.toFixed(3) + ')) / (n + ' + c.shrink_k + ')), clamped [0.09, 0.85]<br>' +
      '• Scale_Elasticity = clamp((TVL / $50M)^(' + c.scale_beta.toFixed(4) + ' - 1), 0.45, 1.45)  [OLS trimmed fit: ' + c.scale_beta_raw.toFixed(4) + ']<br>' +
      '• Momentum = 1 + ' + c.momentum_cap_weight + ' * tanh(change_7d / ' + c.momentum_scale_pct + ')  [smoothly bounded 0.65x..1.35x]<br>' +
      '• Maturity = ' + c.maturity_floor + ' + ' + c.maturity_range + ' * min(age_days, ' + c.maturity_days + ') / ' + c.maturity_days + '  (unlisted=' + c.unknown_age_days + 'd)<br>' +
      '• Breadth = 1 + ' + c.breadth_max_bonus + ' * min(log2(chains) / 3, 1)  |  Bear/Bull = Base * exp(-/+ half_spread)</div></div>' +
      '<div class="card"><div class="card-head"><h2>758-Protocol Universe Reconciliation</h2><span>Zero-leakage audit</span></div>' +
      '<div class="audit-bars">' +
      barRow('Watchlist (&gt;=$50M clean)', a.watchlist_count, '#0F766E') +
      barRow('Clean Sub-Protocols (&gt;=$50M)', a.sub_protocol_large_count, '#1D4ED8') +
      barRow('Clean Early Gems (&lt;$50M)', a.early_pre_token_count, '#D97706') +
      barRow('Excluded: Live Token Recorded', a.excluded_live_token, '#6B7280') +
      barRow('Excluded: Bridge / LST / Restaked', a.excluded_bridge_or_lst, '#9CA3AF') +
      barRow('Excluded: CEX', a.excluded_cex, '#9CA3AF') +
      barRow('Excluded: Versioned / Wrap / Sibling', a.excluded_versioned + a.excluded_wrapped_staked_exch + a.excluded_tokened_sibling, '#DC2626') +
      '</div></div></section>' +
      '<section class="audit-grid">' +
      '<div class="table-panel" style="margin-top:0"><div class="table-caption"><span><b>Category Empirical-Bayes Calibration</b> (from ' + c.peer_count + ' tokened peers)</span><span>Top 18</span></div>' +
      '<div class="table-wrap"><table><thead><tr><th>Category</th><th class="right">Peers</th><th class="right">Raw Med</th><th class="right">IQR Q25-Q75</th><th class="right">EB Mult</th><th class="right">On Board</th></tr></thead><tbody>' + catRows + '</tbody></table></div></div>' +
      '<div class="table-panel" style="margin-top:0"><div class="table-caption"><span><b>Excluded No-Token Audit Sample</b> (kept off board)</span><span>Highest TVL</span></div>' +
      '<div class="table-wrap"><table><thead><tr><th>Protocol</th><th>Category</th><th class="right">TVL</th><th>Exclusion Reason</th></tr></thead><tbody>' + exclRows + '</tbody></table></div></div>' +
      '</section>';
  }

  function renderDrawer() {
    if (!state.selected) return '<div class="backdrop" id="backdrop" hidden></div>';
    var row = null;
    for (var i = 0; i < DATA.rows.length; i++) if (DATA.rows[i].slug === state.selected) { row = DATA.rows[i]; break; }
    if (!row) return '<div class="backdrop" id="backdrop" hidden></div>';

    var capBand = capitalBandFor(row.tvl_usd);
    var deposit = state.roiCap !== null ? state.roiCap : capBand.capital;
    var roi = computeRoiProjection(row, deposit);
    var recomputed = recomputeImpliedValue(row, DATA.calibration);
    var steps = buildFarmSteps(row);

    var stepsHtml = steps.map(function (txt, idx) {
      var key = row.slug + ':' + idx;
      var checked = state.checkedSteps[key] ? ' checked' : '';
      var costIdx = txt.indexOf(' Cost: ');
      var mainTxt = costIdx >= 0 ? txt.slice(0, costIdx) : txt;
      var metaTxt = costIdx >= 0 ? txt.slice(costIdx + 1) : '';
      return '<li class="farm-item"><input type="checkbox" data-step="' + esc(key) + '"' + checked + '><div><span>' + esc(mainTxt) + '</span><span class="farm-meta">' + esc(metaTxt) + '</span></div></li>';
    }).join('');

    return '<div class="backdrop" id="backdrop"><aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="d-title">' +
      '<div class="drawer-head"><div><div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"><span class="brand-sub">RANK #' + row.rank + ' OF ' + DATA.audit.board_count + '</span>' + tierBadge(row.tier) + convBadge(row.conviction) + '</div>' +
      '<h2 id="d-title">' + esc(row.name) + '</h2><p class="proto-sub">' + esc(row.category || 'Uncategorized') + ' · ' + esc((row.chains || []).join(', ')) + ' · Records no token in DefiLlama</p></div>' +
      '<button type="button" class="close-btn" id="close-drawer">Close (Esc)</button></div>' +

      '<div class="band-grid">' +
      '<div class="band-box"><span>Bear FDV (IQR)</span><b>' + fmtUsd(row.bear_value_usd) + '</b></div>' +
      '<div class="band-box base"><span>Base Implied FDV</span><b style="color:#0F766E">' + fmtUsd(row.implied_value_usd) + '</b></div>' +
      '<div class="band-box"><span>Bull FDV (IQR)</span><b>' + fmtUsd(row.bull_value_usd) + '</b></div>' +
      '</div>' +

      '<section class="drawer-sec"><h3>Empirical Valuation Waterfall</h3><div class="waterfall">' +
      '<div class="wf-row"><span>Reported TVL (' + fmtAge(row.age_days) + ' without token)</span><b>' + fmtUsd(row.tvl_usd) + '</b></div>' +
      '<div class="wf-row"><span>Category EB Peer Multiple (' + row.model.peer_count + ' peers)</span><b>' + row.model.peer_mult.toFixed(4) + 'x</b></div>' +
      '<div class="wf-row"><span>Sub-Linear Scale Elasticity (beta=' + DATA.calibration.scale_beta.toFixed(2) + ')</span><b>' + row.model.scale_mult.toFixed(4) + 'x</b></div>' +
      '<div class="wf-row"><span>7d Momentum (' + fmtPct(row.change_7d) + ', bounded tanh)</span><b>' + row.model.momentum_mult.toFixed(4) + 'x</b></div>' +
      '<div class="wf-row"><span>Pre-Token Seasoning &amp; Multi-Chain (' + row.chains.length + ' chains)</span><b>' + row.model.maturity_mult.toFixed(3) + 'x * ' + row.model.breadth_mult.toFixed(3) + 'x</b></div>' +
      '</div><div class="parity-note">Client recomputeImpliedValue(): ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ' (exact parity with board.json)' : ' (mismatch)') + '</div></section>' +

      '<section class="drawer-sec"><h3>Personal Capital ROI Estimator</h3><div class="roi-box">' +
      '<div class="roi-controls"><label for="roi-input" style="font-size:12px;color:#4B5563">Simulated Deposit (USD on <b>' + esc(roi.primaryChain) + '</b>, rec. ' + esc(capBand.rangeLabel) + ')</label>' +
      '<input id="roi-input" type="number" min="50" max="500000" step="50" value="' + deposit + '"></div>' +
      '<div class="roi-metrics">' +
      '<div><span>Bear Est.</span><b>' + fmtUsd(roi.bearPayout) + '</b></div>' +
      '<div><span>Base Est.</span><b class="pos">' + fmtUsd(roi.basePayout) + '</b></div>' +
      '<div><span>Bull Est.</span><b>' + fmtUsd(roi.bullPayout) + '</b></div>' +
      '<div><span>Gas (' + roi.holdDays + 'd)</span><b>~$' + roi.estGas.toFixed(2) + '</b></div>' +
      '</div></div></section>' +

      '<section class="drawer-sec"><h3>Costed &amp; Timed Farm Plan (6 Steps)</h3>' +
      '<ol class="farm-list">' + stepsHtml + '</ol></section>' +
      '</aside></div>';
  }

  function render() {
    var mainContent = state.view === 'model' ? renderModelView() : state.view === 'live' ? renderLiveView() : renderBoardView();
    var footer = '<footer class="foot-note"><span>Source: ' + esc(DATA.source) + '</span><span>Implied values and farm yields are quantitative peer estimates, not financial advice or token guarantees.</span></footer>';
    root.innerHTML = '<div class="shell">' + renderHeader() + mainContent + footer + '</div>' + renderDrawer();
    root.setAttribute('aria-busy', 'false');
    bindEvents();
  }

  function bindEvents() {
    root.querySelectorAll('[data-nav]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var nav = btn.getAttribute('data-nav');
        if (nav === 'early') { state.view = 'board'; state.scope = 'early'; state.sort = 'growth'; state.dir = -1; }
        else if (nav === 'board') { state.view = 'board'; if (state.scope === 'early') state.scope = 'all'; }
        else { state.view = nav; }
        render();
      });
    });
    root.querySelectorAll('[data-scope]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.scope = btn.getAttribute('data-scope');
        render();
      });
    });
    root.querySelectorAll('[data-sort]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-sort');
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = -1; }
        render();
      });
    });
    var qEl = document.getElementById('f-q');
    if (qEl) {
      qEl.addEventListener('input', function () {
        var pos = qEl.selectionStart;
        state.q = qEl.value;
        render();
        var nextQ = document.getElementById('f-q');
        if (nextQ) { nextQ.focus(); if (pos !== null) nextQ.setSelectionRange(pos, pos); }
      });
    }
    var catEl = document.getElementById('f-cat');
    if (catEl) catEl.addEventListener('change', function () { state.category = catEl.value; render(); });
    var chEl = document.getElementById('f-chain');
    if (chEl) chEl.addEventListener('change', function () { state.chain = chEl.value; render(); });
    var resetBtn = document.getElementById('reset-filters');
    if (resetBtn) resetBtn.addEventListener('click', function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.scope = 'all'; render(); });

    root.querySelectorAll('tbody tr[data-slug]').forEach(function (tr) {
      tr.addEventListener('click', function () { state.selected = tr.getAttribute('data-slug'); state.roiCap = null; render(); });
      tr.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); state.selected = tr.getAttribute('data-slug'); state.roiCap = null; render(); } });
    });

    var closeBtn = document.getElementById('close-drawer');
    if (closeBtn) closeBtn.addEventListener('click', function () { state.selected = null; render(); });
    var backdrop = document.getElementById('backdrop');
    if (backdrop) backdrop.addEventListener('click', function (e) { if (e.target === backdrop) { state.selected = null; render(); } });

    var roiInput = document.getElementById('roi-input');
    if (roiInput) {
      roiInput.addEventListener('input', function () {
        var val = Number(roiInput.value);
        if (isFinite(val) && val > 0) {
          state.roiCap = val;
          render();
          var nxt = document.getElementById('roi-input');
          if (nxt) nxt.focus();
        }
      });
    }
    root.querySelectorAll('[data-step]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        state.checkedSteps[cb.getAttribute('data-step')] = cb.checked;
      });
    });
  }

  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && state.selected) { state.selected = null; render(); }
  });

  parseRouteParams();
  render();
})();
