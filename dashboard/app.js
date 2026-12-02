(function () {
  'use strict';

  var DATA = window.RADAR_DATA;
  if (!DATA) return;
  var root = document.getElementById('app');

  var state = {
    view: 'board',
    scope: 'all',
    category: 'all',
    chain: 'all',
    q: '',
    sort: 'implied',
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
    return days >= 365 ? (days / 365).toFixed(1) + 'y' : Math.round(days) + 'd';
  }

  function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }
  function tdR(v, c) { return '<td class="num right' + (c ? ' ' + c : '') + '">' + v + '</td>'; }
  function svgLine(x1, y1, x2, y2, stroke, dash, w, op) {
    return '<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" stroke="' + stroke + '"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + (w ? ' stroke-width="' + w + '"' : '') + (op ? ' opacity="' + op + '"' : '') + '/>';
  }
  function svgTxt(x, y, txt, anchor, fill, size, mono, bold) {
    return '<text x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" text-anchor="' + anchor + '" fill="' + fill + '" font-size="' + size + '"' + (mono ? ' font-family="monospace"' : '') + (bold ? ' font-weight="600"' : '') + '>' + esc(txt) + '</text>';
  }

  // Mirrors lib/model.ts Huber-Ridge + Category EB model exactly for 100% client parity.
  function recomputeImpliedValue(row, cal) {
    var ageEff = row.age_days === null ? cal.unknown_age_days : row.age_days;
    var xTvl = Math.log(Math.max(1, row.tvl_usd) / DATA.floor_usd);
    var xGrowth = Math.tanh((row.change_7d === null ? 0 : row.change_7d) / cal.growth_scale_pct);
    var xAge = Math.log(1 + ageEff / 365);
    var xChains = Math.log(Math.max(1, row.chains ? row.chains.length : 1));
    var logPred = cal.intercept + cal.beta_tvl * xTvl + cal.beta_growth * xGrowth + cal.beta_age * xAge + cal.beta_chains * xChains + row.model.cat_eb_adj;
    return Math.max(1, Math.round(Math.exp(logPred)));
  }

  var ULTRA_LOW_FEE = { Solana: 1, Sui: 1, Aptos: 1, Sei: 1, Stellar: 1, Algorand: 1, Noble: 1, Tron: 1, Ripple: 1, 'Hyperliquid L1': 1, TON: 1 };
  var HIGH_FEE = { Ethereum: 1, Bitcoin: 1 };

  function selectAuthenticGasProfile(chains) {
    if (!chains || chains.length === 0) {
      return { execChain: 'Primary EVM', secondaryChain: null, setupGasLabel: '$0.40-$1.00', txGasLabel: '$0.20-$0.50', weeklyGasUsd: 0.35, gas30dUsd: 2.1 };
    }
    var primary = chains[0], top3Low = null;
    for (var i = 0; i < Math.min(3, chains.length); i++) {
      if (!HIGH_FEE[chains[i]]) { top3Low = chains[i]; break; }
    }
    var execChain = (primary === 'Ethereum' && top3Low) ? top3Low : primary;
    var alt = null;
    for (var k = 0; k < chains.length; k++) if (chains[k] !== execChain) { alt = chains[k]; break; }
    if (ULTRA_LOW_FEE[execChain]) return { execChain: execChain, secondaryChain: alt, setupGasLabel: '$0.02-$0.06', txGasLabel: '$0.01-$0.04', weeklyGasUsd: 0.03, gas30dUsd: 0.20 };
    if (HIGH_FEE[execChain]) return { execChain: execChain, secondaryChain: alt, setupGasLabel: '$8-$20', txGasLabel: '$5-$14', weeklyGasUsd: 8, gas30dUsd: 46 };
    return { execChain: execChain, secondaryChain: alt, setupGasLabel: '$0.25-$0.90', txGasLabel: '$0.15-$0.45', weeklyGasUsd: 0.30, gas30dUsd: 2.05 };
  }

  function capitalBandFor(tvlUsd) {
    if (tvlUsd >= 1e9) return { capital: 2500, rangeLabel: '$1,500-$5,000' };
    if (tvlUsd >= 150e6) return { capital: 1000, rangeLabel: '$500-$2,500' };
    if (tvlUsd >= 35e6) return { capital: 500, rangeLabel: '$300-$1,000' };
    return { capital: 250, rangeLabel: '$150-$500' };
  }

  function holdDaysFor(ageDaysVal, change7d) {
    if (change7d !== null && change7d >= 15) return 60;
    if (ageDaysVal === null) return 45;
    if (ageDaysVal < 180) return 60;
    if (ageDaysVal < 540) return 45;
    return 30;
  }

  function categoryPlaybookSpec(r) {
    var c = (r.category || '').toLowerCase(), n = r.name;
    var specs = [
      [['curator', 'allocator'], "Deposit into " + n + "'s highest-TVL curated vault and hold unstaked vault shares", 'Compound or rotate 10-20% across a secondary curated market vault', 'curator whitelist caps, underlying lending utilization, and >35% 7d vault outflow'],
      [['lend', 'cdp', 'collateral'], 'Supply USDC collateral on ' + n + ' and borrow 25-30% LTV against it for dual points', 'Repay/re-borrow 10% of debt and claim accrued supply incentives', 'borrow health factor (>=2.0), oracle lag, and pool utilization (>92% exit trigger)'],
      [['dex', 'liquidity'], "Provide tight-range stable/major LP in " + n + "'s deepest pool + 2 organic swaps", 'Execute 2-3 swaps ($50-$150 notional) and rebalance LP range if out of bounds', 'impermanent loss bounds (0.5%-1.0% range) and fee-to-TVL depth'],
      [['derivative', 'basis'], 'Post USDC margin on ' + n + ' and open a delta-neutral maker hedge ($500-$2k notional)', 'Trade 3-5 maker limit legs weekly to build consistent taker/maker fee volume', 'margin maintenance ratio (>=25%), funding-rate inversion, and OI cap'],
      [['prediction'], 'Fund USDC on ' + n + ' and place 3-5 near-term liquid market tickets ($25-$60 each)', 'Resolve settled positions and rotate proceeds into 2 active weekly markets', 'bid-ask spread (<2c), resolution ambiguity, and per-market ticket sizing'],
      [['rwa', 'stable'], "Mint or acquire " + n + "'s yield-bearing RWA/stable receipt (check KYC eligibility)", 'Verify NAV accrual or route receipt into an integrated money market if supported', 'custodian attestation, redemption queue depth, and secondary-market peg discount'],
      [['yield', 'farm'], "Allocate capital into " + n + "'s primary PT/YT or auto-compounding yield vault", 'Roll maturing PT/YT epochs or claim boosted pool yield weekly', 'YT implied-yield decay, smart-contract audit scope, and pool liquidity'],
      [['staking', 'restak', 'btc'], 'Delegate native/BTC collateral via ' + n + ' and keep receipt tokens intact', 'Verify active validator delegation and restake/compound epoch rewards', 'validator slashing history, unbonding cooldown window, and receipt peg']
    ];
    for (var i = 0; i < specs.length; i++) {
      var keys = specs[i][0];
      for (var k = 0; k < keys.length; k++) {
        if (c.indexOf(keys[k]) >= 0) return { entryVerb: specs[i][1], weeklyVerb: specs[i][2], riskMetric: specs[i][3] };
      }
    }
    return {
      entryVerb: "Deploy capital into " + n + "'s primary pool and confirm the on-chain position receipt",
      weeklyVerb: 'Complete 1 qualifying interaction weekly (deposit top-up, rebalance, or claim)',
      riskMetric: 'smart-contract audit coverage, oracle dependencies, and 7d TVL retention'
    };
  }

  function buildCategoryFarmPlan(r) {
    var gas = selectAuthenticGasProfile(r.chains);
    var cap = capitalBandFor(r.tvl_usd);
    var holdDays = holdDaysFor(r.age_days, r.change_7d);
    var spec = categoryPlaybookSpec(r);
    var chainNote = gas.secondaryChain !== null ? ' Optionally mirror 1 position on ' + gas.secondaryChain + ' (' + r.chains.length + '-chain footprint).' : '';
    var flowStr = r.change_7d === null ? 'unreported 7d flow' : (r.change_7d >= 0 ? '+' : '') + r.change_7d.toFixed(1) + '% 7d TVL';
    var steps = [
      '1. Core Entry (' + gas.execChain + '): ' + spec.entryVerb + ' using ' + cap.rangeLabel + ' capital. Cost: ' + cap.rangeLabel + ' + ' + gas.setupGasLabel + ' gas. Time: 15 min.',
      '2. Active Cadence: ' + spec.weeklyVerb + ' once every 7 days.' + chainNote + ' Cost: ' + gas.txGasLabel + '/wk. Time: 10 min/wk.',
      '3. Epoch Hold: Maintain continuous TVL for >=' + holdDays + ' days across snapshots (' + flowStr + '; est. ~$' + r.yield_per_10k_usd + '/$10k TVL). Cost: $0 extra fee. Time: ' + holdDays + ' days.',
      '4. Risk Guardrail: Monitor ' + spec.riskMetric + ' bi-weekly; unwind immediately if threshold breaches. Cost: $0 monitor (' + gas.txGasLabel + ' exit). Time: 8 min/2 wks.',
      '5. Audit & Claim: Log tx hashes and snapshot balances; claim TGE rewards strictly from verified docs and revoke approvals. Cost: ' + gas.txGasLabel + ' revoke. Time: 10 min.'
    ];
    return steps.map(function (s) { return s.length <= 340 ? s : s.slice(0, 336) + '...'; });
  }

  function computeRoiProjection(r, depositUsd) {
    var gas = selectAuthenticGasProfile(r.chains);
    var holdDays = holdDaysFor(r.age_days, r.change_7d);
    var share = depositUsd / Math.max(1, r.tvl_usd);
    var basePayout = r.airdrop_pool_usd * share;
    var bearPayout = basePayout * (r.bear_value_usd / Math.max(1, r.implied_value_usd));
    var bullPayout = basePayout * (r.bull_value_usd / Math.max(1, r.implied_value_usd));
    var netBase = basePayout - gas.gas30dUsd;
    return { holdDays: holdDays, gas30d: gas.gas30dUsd, bearPayout: bearPayout, basePayout: basePayout, bullPayout: bullPayout, netBase: netBase, execChain: gas.execChain };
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
    var W = 640, H = 136, PL = 46, PR = 16, PT = 10, PB = 22, minX = 6.5, maxX = 9.7, minY = 5.7, maxY = 8.6;
    function sx(v) { return PL + ((clamp(Math.log10(Math.max(1, v)), minX, maxX) - minX) / (maxX - minX)) * (W - PL - PR); }
    function sy(v) { return H - PB - ((clamp(Math.log10(Math.max(1, v)), minY, maxY) - minY) / (maxY - minY)) * (H - PT - PB); }

    var grid = '';
    [7, 8, 9].forEach(function (lx) {
      var x = sx(Math.pow(10, lx));
      grid += svgLine(x, PT, x, H - PB, '#E2DFD7', '2,3') + svgTxt(x, H - 6, lx === 7 ? '$10M' : lx === 8 ? '$100M' : '$1B', 'middle', '#6B7280', 9.5, 1);
    });
    [6, 7, 8].forEach(function (ly) {
      var y = sy(Math.pow(10, ly));
      grid += svgLine(PL, y, W - PR, y, '#E2DFD7', '2,3') + svgTxt(PL - 5, y + 3, ly === 6 ? '$1M' : ly === 7 ? '$10M' : '$100M', 'end', '#6B7280', 9.5, 1);
    });
    var fx = sx(DATA.floor_usd);
    grid += svgLine(fx, PT, fx, H - PB, '#B45309', '4,3') + svgTxt(fx + 4, PT + 9, '$50M floor', 'start', '#B45309', 9, 1);

    var x1 = 5e6, x2 = 3e9;
    var y1 = Math.exp(cal.intercept + cal.beta_tvl * Math.log(x1 / DATA.floor_usd));
    var y2 = Math.exp(cal.intercept + cal.beta_tvl * Math.log(x2 / DATA.floor_usd));
    var regLine = svgLine(sx(x1), sy(y1), sx(x2), sy(y2), '#111827', '5,4', 1.2, 0.55);

    var specMap = {};
    if (rows[0]) specMap[rows[0].slug] = { dx: -8, dy: -7, anchor: 'end', lbl: rows[0].name.split(' ')[0] };
    if (rows[3]) specMap[rows[3].slug] = { dx: -7, dy: -6, anchor: 'end', lbl: 'Polymarket' };
    var onreRow = rows.filter(function (r) { return r.slug === 'onre'; })[0];
    if (onreRow) specMap[onreRow.slug] = { dx: 6, dy: 11, anchor: 'start', lbl: 'OnRe' };
    var topEarly = rows.filter(function (r) { return r.tier === 'early_pre_token'; }).sort(function (a, b) { return b.early_score - a.early_score; })[0];
    if (topEarly) specMap[topEarly.slug] = { dx: 0, dy: -8, anchor: 'middle', lbl: topEarly.name.split(' ')[0] };

    var dots = '', labels = '';
    rows.forEach(function (r) {
      var cx = sx(r.tvl_usd), cy = sy(r.implied_value_usd);
      var fill = r.tier === 'watchlist' ? '#0F766E' : r.tier === 'sub_protocol_large' ? '#1D4ED8' : '#D97706';
      dots += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + (r.rank <= 10 ? 4 : 3) + '" fill="' + fill + '" fill-opacity="0.8" stroke="#FFF" stroke-width="0.7"><title>' + esc(r.name + ' (' + fmtUsd(r.tvl_usd) + ' / ' + fmtUsd(r.implied_value_usd) + ')') + '</title></circle>';
      var sp = specMap[r.slug];
      if (sp) labels += svgTxt(cx + sp.dx, cy + sp.dy, sp.lbl, sp.anchor, '#111827', 9.5, 0, 1);
    });
    return '<div class="svg-box"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Implied FDV vs TVL Log Scatter">' + grid + regLine + dots + labels + '</svg></div>';
  }

  function renderCategoryChart(categories) {
    var list = categories.filter(function (c) { return c.pre_token_count >= 2 && c.peer_count >= 1; }).slice(0, 7);
    var W = 490, H = 136, PL = 160, PR = 54, PT = 4, PB = 6, maxM = 2.2, rowH = (H - PT - PB) / Math.max(1, list.length), bars = '';
    list.forEach(function (c, i) {
      var y = PT + i * rowH + 2, bh = Math.max(10, rowH - 6), bw = (clamp(c.eb_mult, 0, maxM) / maxM) * (W - PL - PR);
      var name = c.category === 'Onchain Capital Allocator' ? 'Onchain Cap. Allocator' : c.category;
      bars += svgTxt(PL - 8, y + bh * 0.78, name + ' (' + c.peer_count + ')', 'end', '#374151', 10.5) +
        '<rect x="' + PL + '" y="' + y.toFixed(1) + '" width="' + (W - PL - PR) + '" height="' + bh.toFixed(1) + '" rx="3" fill="#F0EEE7"/>' +
        '<rect x="' + PL + '" y="' + y.toFixed(1) + '" width="' + Math.max(4, bw).toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="3" fill="#0F766E" opacity="0.88"/>' +
        svgTxt(PL + Math.max(4, bw) + 6, y + bh * 0.78, c.eb_mult.toFixed(2) + 'x', 'start', '#111827', 10, 1, 1);
    });
    return '<div class="svg-box"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Category EB Residual Multipliers">' + bars + '</svg></div>';
  }

  function renderPeerScatter(cal) {
    var pts = cal.calibration_points || [], W = 620, H = 172, PL = 48, PR = 18, PT = 12, PB = 26, minV = 5.0, maxV = 9.8;
    function sc(v) { return clamp(Math.log10(Math.max(1e5, v)), minV, maxV); }
    function sx(v) { return PL + ((sc(v) - minV) / (maxV - minV)) * (W - PL - PR); }
    function sy(v) { return H - PB - ((sc(v) - minV) / (maxV - minV)) * (H - PT - PB); }
    var grid = '';
    [6, 7, 8, 9].forEach(function (lg) {
      var v = Math.pow(10, lg), lbl = lg === 6 ? '$1M' : lg === 7 ? '$10M' : lg === 8 ? '$100M' : '$1B', x = sx(v), y = sy(v);
      grid += svgLine(x, PT, x, H - PB, '#E2DFD7', '2,3') + svgLine(PL, y, W - PR, y, '#E2DFD7', '2,3') + svgTxt(x, H - 7, lbl, 'middle', '#6B7280', 9.5, 1) + svgTxt(PL - 5, y + 3, lbl, 'end', '#6B7280', 9.5, 1);
    });
    var diag = svgLine(sx(1e5), sy(1e5), sx(6e9), sy(6e9), '#0F766E', '', 1.3);
    var up2 = svgLine(sx(1e5), sy(2e5), sx(3e9), sy(6e9), '#9CA3AF', '4,3');
    var dn2 = svgLine(sx(2e5), sy(1e5), sx(6e9), sy(3e9), '#9CA3AF', '4,3');
    var dots = '';
    pts.forEach(function (pt) {
      var ratio = pt.predicted_mcap / Math.max(1, pt.actual_mcap), col = (ratio >= 0.5 && ratio <= 2.0) ? '#0F766E' : '#1D4ED8';
      dots += '<circle cx="' + sx(pt.actual_mcap).toFixed(1) + '" cy="' + sy(pt.predicted_mcap).toFixed(1) + '" r="2.8" fill="' + col + '" fill-opacity="0.72"><title>' + esc(pt.name + ': ' + fmtUsd(pt.actual_mcap) + ' vs ' + fmtUsd(pt.predicted_mcap)) + '</title></circle>';
    });
    return '<div class="svg-box"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Predicted vs Actual Peer MCap">' + grid + up2 + dn2 + diag + dots + '</svg></div>' +
      '<div class="legend-row"><span class="legend-item"><i class="dot" style="background:#0F766E"></i>Within 2x (' + cal.in_sample.within_2x_pct + '%)</span><span class="legend-item"><i class="dot" style="background:#1D4ED8"></i>Outside 2x</span><span class="legend-item">— y=x parity · -- 2x band</span></div>';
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
      '<div class="brand"><div class="brand-mark">TR</div><div><div class="brand-title">Token Launch Radar</div><div class="brand-sub">Huber-Ridge Peer Valuation &amp; DeFi Farm Desk · ' + esc(DATA.model_version) + '</div></div></div>' +
      '<div class="nav-tabs" role="tablist">' +
      '<button type="button" data-nav="board" aria-pressed="' + (onBoard ? 'true' : 'false') + '">Radar Board (' + DATA.audit.board_count + ')</button>' +
      '<button type="button" data-nav="early" aria-pressed="' + (onEarly ? 'true' : 'false') + '">Early Gems (' + DATA.audit.early_pre_token_count + ')</button>' +
      '<button type="button" data-nav="live" aria-pressed="' + (state.view === 'live' ? 'true' : 'false') + '">Live Peers (' + DATA.calibration.peer_count + ')</button>' +
      '<button type="button" data-nav="model" aria-pressed="' + (state.view === 'model' ? 'true' : 'false') + '">Model &amp; Audit</button>' +
      '</div>' +
      '<div class="meta-strip"><span class="meta-pill">As of ' + esc(DATA.as_of) + '</span><span class="meta-pill">Offline · ' + DATA.audit.total_protocols + ' indexed</span></div></header>';
  }

  function renderKpis(rows) {
    var totalFdv = 0, totalPool = 0;
    rows.forEach(function (r) { totalFdv += r.implied_value_usd; totalPool += r.airdrop_pool_usd; });
    var isFilt = rows.length !== DATA.rows.length;
    var c = DATA.calibration;
    function kpi(lbl, val, foot, cls) {
      return '<div class="kpi-card"><span class="kpi-label">' + lbl + '</span><span class="kpi-value' + (cls ? ' ' + cls : '') + '">' + val + '</span><span class="kpi-foot">' + foot + '</span></div>';
    }
    return '<section class="kpi-grid">' +
      kpi('Watchlist Coverage', DATA.audit.watchlist_count + ' / ' + DATA.audit.watchlist_count + ' (100%)', 'Clean &gt;=$50M + ' + DATA.audit.sub_protocol_large_count + ' sub-arms') +
      kpi('Clean Pre-Token Radar', DATA.audit.board_count + ' <small style="font-size:11px;color:#6B7280">of ' + DATA.audit.total_protocols + '</small>', DATA.audit.early_pre_token_count + ' early &lt;$50M · ' + DATA.audit.excluded_total + ' excluded') +
      kpi(isFilt ? 'Cohort Implied FDV (' + rows.length + ')' : 'Implied FDV Universe', fmtUsd(totalFdv), 'Ridge beta_tvl=' + c.beta_tvl.toFixed(2) + ' · R2=' + c.in_sample.r2.toFixed(2) + ' (n=' + c.peer_count + ')') +
      kpi(isFilt ? 'Cohort Airdrop Pool' : 'Est. Airdrop Pool', fmtUsd(totalPool), 'MedAPE ' + c.in_sample.med_ape_pct + '% vs ' + c.baseline_starter.med_ape_pct + '% starter', 'pos') +
      '</section>';
  }

  function renderBoardView() {
    var filtered = applyFiltersAndSort();
    var cats = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Uncategorized'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();
    var catOpts = '<option value="all">All categories (' + cats.length + ')</option>' + cats.map(function (c) { return '<option value="' + esc(c) + '"' + (c === state.category ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('');
    var chainOpts = '<option value="all">All chains (' + chains.length + ')</option>' + chains.map(function (c) { return '<option value="' + esc(c) + '"' + (c === state.chain ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('');

    var charts = '<section class="charts-grid">' +
      '<div class="card"><div class="card-head"><h2>Implied FDV vs TVL Calibration (Log Scale)</h2><span>' + DATA.rows.length + ' pre-token · Ridge beta_tvl=' + DATA.calibration.beta_tvl.toFixed(2) + '</span></div>' +
      renderScatterChart(DATA.rows, DATA.calibration) +
      '<div class="legend-row"><span class="legend-item"><i class="dot" style="background:#0F766E"></i>Watchlist (&gt;=$50M)</span><span class="legend-item"><i class="dot" style="background:#1D4ED8"></i>Sub-Protocol (&gt;=$50M)</span><span class="legend-item"><i class="dot" style="background:#D97706"></i>Early (&lt;$50M)</span><span class="legend-item">-- Ridge Trend</span></div></div>' +
      '<div class="card"><div class="card-head"><h2>Category Empirical-Bayes Multipliers</h2><span>Residual adj exp(EB) · k=' + DATA.calibration.shrink_k + ' (peers)</span></div>' +
      renderCategoryChart(DATA.calibration.categories) +
      '<div class="legend-row"><span class="legend-item">Estimated from ' + DATA.calibration.peer_count + ' live peers · LOO Within-3x: ' + DATA.calibration.loo_cv.within_3x_pct + '%</span></div></div></section>';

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
      banner = '<div class="cohort-banner"><div><b>Early Discovery (&lt;$50M TVL):</b> ' + filtered.length + ' clean pre-token protocols sorted by ' + esc(state.sort === 'growth' ? '7d TVL flow' : state.sort) + '. Bridges, LSTs, CEXs &amp; siblings excluded.</div><span>Click any row for peer comps &amp; farm plan</span></div>';
    } else if (state.scope === 'momentum') {
      banner = '<div class="cohort-banner"><div><b>Momentum Breakout (&gt;+10% 7d TVL):</b> ' + filtered.length + ' surging pre-token protocols.</div><span>Smooth tanh cap prevents outlier spikes</span></div>';
    }

    function thSort(key, label, right) {
      var arrow = state.sort === key ? (state.dir < 0 ? ' &#9662;' : ' &#9652;') : '';
      return '<th class="' + (right ? 'right' : '') + '"><button type="button" class="' + (state.sort === key ? 'active' : '') + '" data-sort="' + key + '">' + label + arrow + '</button></th>';
    }

    function tdR(v, c) { return '<td class="num right' + (c ? ' ' + c : '') + '">' + v + '</td>'; }
    var bodyHtml = '';
    if (filtered.length === 0) {
      bodyHtml = '<div class="empty-state"><h3>No clean pre-token protocol matches these filters</h3><button type="button" class="reset-btn" id="reset-filters">Reset filters</button></div>';
    } else {
      var rowsHtml = filtered.map(function (r) {
        var gCls = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
        var ch = (r.chains || []).slice(0, 2).join(', ') + ((r.chains && r.chains.length > 2) ? ' +' + (r.chains.length - 2) : '');
        var fs = r.farm_summary;
        return '<tr data-slug="' + esc(r.slug) + '" class="' + (state.selected === r.slug ? 'selected' : '') + '" tabindex="0">' +
          '<td class="num"><b>#' + r.rank + '</b></td>' +
          '<td><div class="proto-cell"><div class="proto-top"><span class="proto-name">' + esc(r.name) + '</span>' + tierBadge(r.tier) + '</div><span class="proto-sub">' + esc(r.category || 'Other') + ' · ' + esc(ch || 'Multi-chain') + '</span></div></td>' +
          tdR(fmtUsd(r.tvl_usd)) + tdR(fmtPct(r.change_7d), gCls) +
          tdR('<b>' + fmtUsd(r.implied_value_usd) + '</b><span class="range-sub">' + fmtUsd(r.bear_value_usd) + '–' + fmtUsd(r.bull_value_usd) + '</span>') +
          tdR(fmtUsd(r.airdrop_pool_usd) + '<span class="range-sub">' + Math.round(r.model.airdrop_pct * 100) + '% pool</span>') +
          tdR('$' + r.yield_per_10k_usd, 'pos') +
          '<td class="farm-cell"><b>' + esc(fs.action_label) + '</b> · ' + fmtUsd(fs.capital_usd) + '<span class="range-sub">' + esc(fs.exec_chain) + ' · ~$' + fs.gas_30d_usd.toFixed(2) + ' · ' + fs.time_30d_min + 'm/mo</span></td>' +
          '<td><div class="score-pill"><div class="score-bar"><i style="width:' + r.early_score + '%"></i></div><span>' + r.early_score + '</span></div></td>' +
          '<td class="num">' + fmtAge(r.age_days) + '</td><td>' + convBadge(r.conviction) + '</td></tr>';
      }).join('');

      bodyHtml = '<div class="table-wrap"><table><thead><tr>' +
        thSort('implied', 'Rank', 0) + '<th>Protocol &amp; Chains</th>' +
        thSort('tvl', 'TVL', 1) + thSort('growth', '7d Flow', 1) +
        thSort('implied', 'Base FDV (Bear–Bull)', 1) + thSort('airdrop', 'Est. Pool', 1) +
        thSort('yield10k', 'Yield/$10k', 1) + '<th>Farm Action / 30d Cost</th>' +
        thSort('early_score', 'Early', 0) + thSort('age', 'Age', 0) + '<th>Conviction</th>' +
        '</tr></thead><tbody>' + rowsHtml + '</tbody></table></div>';
    }

    return renderKpis(filtered) + charts + toolbar + banner +
      '<section class="table-panel"><div class="table-caption"><span>Status: Every row records no token in DefiLlama (not proof none exists). Select a row for peer comps &amp; 5-step playbook.</span><span>Sorted by ' + esc(state.sort) + '</span></div>' + bodyHtml + '</section>';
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
    return '<section class="table-panel" style="margin-top:10px"><div class="table-caption"><span><b>Live-Token Benchmarks (Separated):</b> Top ' + DATA.live_peers.length + ' of ' + DATA.audit.excluded_live_token + ' tokened peers used to fit Huber-Ridge.</span><span>Market fact, never ranked</span></div>' +
      '<div class="table-wrap"><table><thead><tr><th>#</th><th>Protocol</th><th class="right">TVL</th><th class="right">MCap</th><th class="right">MCap/TVL</th><th class="right">7d Flow</th></tr></thead><tbody>' + rows + '</tbody></table></div></section>';
  }

  function renderModelAuditView() {
    var c = DATA.calibration, a = DATA.audit;
    var catRows = c.categories.slice(0, 14).map(function (cat) {
      var raw = cat.raw_median_mult !== null ? cat.raw_median_mult.toFixed(3) + 'x' : 'prior';
      var iqr = cat.q25_mult !== null && cat.q75_mult !== null ? cat.q25_mult.toFixed(2) + 'x–' + cat.q75_mult.toFixed(2) + 'x' : 'global';
      return '<tr><td><b>' + esc(cat.category) + '</b></td>' + tdR(cat.peer_count) + tdR(raw) + tdR(iqr) + tdR(cat.eb_mult.toFixed(3) + 'x', 'pos') + tdR(cat.pre_token_count) + '</tr>';
    }).join('');
    var exclRows = DATA.excluded_samples.slice(0, 6).map(function (e) {
      return '<tr><td><b>' + esc(e.name) + '</b><span class="proto-sub"> (' + esc(e.slug) + ')</span></td><td>' + esc(e.category || 'Other') + '</td>' + tdR(fmtUsd(e.tvl_usd)) + '<td><span class="badge b-spec">' + esc(e.reason) + '</span></td></tr>';
    }).join('');
    function barRow(lbl, cnt, col) {
      return '<div class="audit-bar-row"><span>' + lbl + '</span><div class="audit-track"><div class="audit-fill" style="width:' + Math.max(2, Math.round((cnt / a.total_protocols) * 100)) + '%;background:' + col + '"></div></div><b class="num right">' + cnt + '</b></div>';
    }
    function scBox(t, m, cls) {
      return '<div class="sc-box"><span>' + t + ' (' + m.peer_count + ')</span><b class="' + (cls || '') + '">R2 ' + m.r2.toFixed(3) + '</b><span class="range-sub">MedAPE ' + m.med_ape_pct + '% · 2x ' + m.within_2x_pct + '%</span></div>';
    }
    return '<section class="audit-grid">' +
      '<div class="card"><div class="card-head"><h2>Multivariate Huber-Ridge Model &amp; Live Backtest</h2><span>' + c.peer_count + ' tokened peers</span></div>' +
      '<div class="formula-block">ln(MCap) = ' + c.intercept.toFixed(3) + ' + ' + c.beta_tvl.toFixed(3) + '*ln(TVL/$50M) + ' + c.beta_growth.toFixed(3) + '*tanh(7d/50) + ' + c.beta_age.toFixed(3) + '*ln(1+ageY) + ' + c.beta_chains.toFixed(3) + '*ln(chains) + Cat_EB<br>' +
      'Raw Huber fit: b_tvl=' + c.beta_tvl_raw.toFixed(3) + ', b_growth=' + c.beta_growth_raw.toFixed(3) + ', b_age=' + c.beta_age_raw.toFixed(3) + ', b_chains=' + c.beta_chains_raw.toFixed(3) + ' (sign-bounded)</div>' +
      '<div class="scorecard-grid">' + scBox('In-Sample', c.in_sample, 'pos') + scBox('Live LOO-CV', c.loo_cv) + scBox('Starter 0.25*TVL', c.baseline_starter, 'neg') + '</div></div>' +
      '<div class="card"><div class="card-head"><h2>Predicted vs Actual MCap (' + c.peer_count + ' Live Peers)</h2><span>Log-scale calibration</span></div>' + renderPeerScatter(c) + '</div></section>' +
      '<section class="audit-grid">' +
      '<div class="table-panel" style="margin-top:0"><div class="table-caption"><span><b>Category EB Calibration</b> (k=' + c.shrink_k + ')</span><span>Top 14</span></div>' +
      '<div class="table-wrap"><table><thead><tr><th>Category</th><th class="right">Peers</th><th class="right">Raw Med</th><th class="right">IQR</th><th class="right">EB Mult</th><th class="right">Board</th></tr></thead><tbody>' + catRows + '</tbody></table></div></div>' +
      '<div class="card" style="padding:9px 12px"><div class="card-head"><h2>758-Protocol Zero-Leakage Reconciliation</h2><span>' + a.board_count + ' clean / ' + a.excluded_total + ' excluded</span></div>' +
      '<div class="audit-bars">' +
      barRow('Watchlist (&gt;=$50M clean)', a.watchlist_count, '#0F766E') +
      barRow('Clean Sub-Protocols (&gt;=$50M)', a.sub_protocol_large_count, '#1D4ED8') +
      barRow('Clean Early Gems (&lt;$50M)', a.early_pre_token_count, '#D97706') +
      barRow('Excluded: Live Token Recorded', a.excluded_live_token, '#6B7280') +
      barRow('Excluded: Bridge / LST / Restaked', a.excluded_bridge_or_lst, '#9CA3AF') +
      barRow('Excluded: CEX / Version / Wrap / Sib', a.excluded_cex + a.excluded_versioned + a.excluded_wrapped_staked_exch + a.excluded_tokened_sibling, '#DC2626') +
      '</div><div class="table-wrap" style="margin-top:7px"><table><thead><tr><th>Excluded Sample</th><th>Category</th><th class="right">TVL</th><th>Reason</th></tr></thead><tbody>' + exclRows + '</tbody></table></div></div>' +
      '</section>';
  }

  function renderDetailDrawer() {
    if (!state.selected) return '<div class="backdrop" id="backdrop" hidden></div>';
    var row = null;
    for (var i = 0; i < DATA.rows.length; i++) if (DATA.rows[i].slug === state.selected) { row = DATA.rows[i]; break; }
    if (!row) return '<div class="backdrop" id="backdrop" hidden></div>';

    var fs = row.farm_summary;
    var deposit = state.roiCap !== null ? state.roiCap : fs.capital_usd;
    var roi = computeRoiProjection(row, deposit);
    var recomputed = recomputeImpliedValue(row, DATA.calibration);
    var steps = buildCategoryFarmPlan(row);
    var peerNoun = row.model.peer_count === 1 ? '1 peer' : row.model.peer_count + ' peers';

    var compsHtml = (row.peer_comps || []).map(function (pc) {
      var tag = pc.same_category ? '' : ' <span class="range-sub" style="display:inline">[DeFi]</span>';
      return '<tr><td><b>' + esc(pc.name) + '</b> <span class="badge b-spec">' + esc(pc.symbol || 'TKN') + '</span>' + tag + '</td><td class="num right">' + fmtUsd(pc.tvl_usd) + '</td><td class="num right">' + fmtUsd(pc.mcap_usd) + '</td><td class="num right pos">' + pc.mcap_tvl_ratio.toFixed(2) + 'x</td></tr>';
    }).join('');

    var stepsHtml = steps.map(function (txt, idx) {
      var key = row.slug + ':' + idx;
      var checked = state.checkedSteps[key] ? ' checked' : '';
      var costIdx = txt.indexOf(' Cost: ');
      var mainTxt = costIdx >= 0 ? txt.slice(0, costIdx) : txt;
      var metaTxt = costIdx >= 0 ? txt.slice(costIdx + 1) : '';
      return '<li class="farm-item"><input type="checkbox" data-step="' + esc(key) + '"' + checked + '><div><span>' + esc(mainTxt) + '</span><span class="farm-meta">' + esc(metaTxt) + '</span></div></li>';
    }).join('');

    function wfRow(lbl, val) { return '<div class="wf-row"><span>' + lbl + '</span><b>' + val + '</b></div>'; }
    return '<div class="backdrop" id="backdrop"><aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="d-title">' +
      '<div class="drawer-head"><div><div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap"><span class="brand-sub">RANK #' + row.rank + ' OF ' + DATA.audit.board_count + '</span>' + tierBadge(row.tier) + convBadge(row.conviction) + '</div>' +
      '<h2 id="d-title">' + esc(row.name) + '</h2><p class="proto-sub">' + esc(row.category || 'Uncategorized') + ' · ' + esc((row.chains || []).slice(0, 6).join(', ')) + ' · Records no token in DefiLlama</p></div>' +
      '<button type="button" class="close-btn" id="close-drawer">Close (Esc)</button></div>' +

      '<div class="band-grid">' +
      '<div class="band-box"><span>Bear FDV (IQR)</span><b>' + fmtUsd(row.bear_value_usd) + '</b></div>' +
      '<div class="band-box base"><span>Base Implied FDV</span><b class="pos">' + fmtUsd(row.implied_value_usd) + '</b></div>' +
      '<div class="band-box"><span>Bull FDV (IQR)</span><b>' + fmtUsd(row.bull_value_usd) + '</b></div></div>' +

      '<div class="budget-strip">' +
      '<div><span>30d Rec. Capital</span><b>' + esc(fs.capital_range) + '</b></div>' +
      '<div><span>30d Est. Gas</span><b>~$' + fs.gas_30d_usd.toFixed(2) + ' (' + esc(fs.exec_chain) + ')</b></div>' +
      '<div><span>30d Time Effort</span><b>' + fs.time_30d_min + ' min/mo</b></div>' +
      '<div><span>Est. Net Base ROI</span><b class="pos">' + fmtUsd(roi.netBase) + ' (' + Math.round((roi.netBase / Math.max(1, deposit)) * 100) + '%)</b></div></div>' +

      '<div class="drawer-cols">' +
      '<div class="drawer-sec" style="margin-top:0"><h3>Multivariate Ridge Waterfall</h3><div class="waterfall">' +
      wfRow('$50M Pivot Base', fmtUsd(row.model.base_pivot_usd)) +
      wfRow('TVL Scale (' + fmtUsd(row.tvl_usd) + ', b=' + DATA.calibration.beta_tvl.toFixed(2) + ')', row.model.scale_mult.toFixed(3) + 'x') +
      wfRow('7d Momentum (' + fmtPct(row.change_7d) + ')', row.model.growth_mult.toFixed(3) + 'x') +
      wfRow('Age &amp; Chains (' + fmtAge(row.age_days) + ', ' + row.chains.length + 'ch)', row.model.age_mult.toFixed(2) + 'x * ' + row.model.chains_mult.toFixed(2) + 'x') +
      wfRow('Category EB (' + peerNoun + ')', row.model.cat_eb_mult.toFixed(3) + 'x') +
      '</div><div class="parity-note">recomputeImpliedValue(): ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ' (exact parity)' : ' (mismatch)') + '</div></div>' +

      '<div class="drawer-sec" style="margin-top:0"><h3>Named Tokened Peer Comps</h3>' +
      '<table class="comps-table"><thead><tr><th>Peer</th><th class="right">TVL</th><th class="right">MCap</th><th class="right">Ratio</th></tr></thead><tbody>' + compsHtml + '</tbody></table></div></div>' +

      '<div class="roi-box"><div class="roi-controls"><label for="roi-input">Simulate Capital on <b>' + esc(roi.execChain) + '</b> (Pool ' + Math.round(row.model.airdrop_pct * 100) + '% · $' + row.yield_per_10k_usd + '/$10k):</label>' +
      '<input id="roi-input" type="number" min="50" max="500000" step="50" value="' + deposit + '"></div>' +
      '<div class="roi-metrics"><div><span>Bear Airdrop</span><b>' + fmtUsd(roi.bearPayout) + '</b></div><div><span>Base Airdrop</span><b class="pos">' + fmtUsd(roi.basePayout) + '</b></div><div><span>Bull Airdrop</span><b>' + fmtUsd(roi.bullPayout) + '</b></div><div><span>Hold / Gas</span><b>' + roi.holdDays + 'd · ~$' + roi.gas30d.toFixed(2) + '</b></div></div></div>' +

      '<section class="drawer-sec"><h3>Category-Authentic Farm Playbook (5 Steps)</h3>' +
      '<ol class="farm-list">' + stepsHtml + '</ol></section>' +
      '</aside></div>';
  }

  function render() {
    var main = state.view === 'model' ? renderModelAuditView() : state.view === 'live' ? renderLiveView() : renderBoardView();
    var footer = '<footer class="foot-note"><span>Source: ' + esc(DATA.source) + '</span><span>Empirical peer estimates from frozen snapshot; not financial advice or token guarantees.</span></footer>';
    root.innerHTML = '<div class="shell">' + renderHeader() + main + footer + '</div>' + renderDetailDrawer();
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
      btn.addEventListener('click', function () { state.scope = btn.getAttribute('data-scope'); render(); });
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
        var nxt = document.getElementById('f-q');
        if (nxt) { nxt.focus(); if (pos !== null) nxt.setSelectionRange(pos, pos); }
      });
    }
    var catEl = document.getElementById('f-cat');
    if (catEl) catEl.addEventListener('change', function () { state.category = catEl.value; render(); });
    var chEl = document.getElementById('f-chain');
    if (chEl) chEl.addEventListener('change', function () { state.chain = chEl.value; render(); });
    var rst = document.getElementById('reset-filters');
    if (rst) rst.addEventListener('click', function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.scope = 'all'; render(); });

    root.querySelectorAll('tbody tr[data-slug]').forEach(function (tr) {
      tr.addEventListener('click', function () { state.selected = tr.getAttribute('data-slug'); state.roiCap = null; render(); });
      tr.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); state.selected = tr.getAttribute('data-slug'); state.roiCap = null; render(); } });
    });
    var cls = document.getElementById('close-drawer');
    if (cls) cls.addEventListener('click', function () { state.selected = null; render(); });
    var bkd = document.getElementById('backdrop');
    if (bkd) bkd.addEventListener('click', function (e) { if (e.target === bkd) { state.selected = null; render(); } });
    var roiIn = document.getElementById('roi-input');
    if (roiIn) {
      roiIn.addEventListener('input', function () {
        var val = Number(roiIn.value);
        if (isFinite(val) && val > 0) { state.roiCap = val; render(); var n = document.getElementById('roi-input'); if (n) n.focus(); }
      });
    }
    root.querySelectorAll('[data-step]').forEach(function (cb) {
      cb.addEventListener('change', function () { state.checkedSteps[cb.getAttribute('data-step')] = cb.checked; });
    });
  }

  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && state.selected) { state.selected = null; render(); } });

  parseRouteParams();
  render();
})();
