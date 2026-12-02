(function () {
  'use strict';

  var DATA = window.RADAR_DATA;
  if (!DATA) return;
  var root = document.getElementById('app');

  var state = {
    view: 'board', // board | live | excluded | model
    scope: 'all', // all | watchlist | early_lt50 | strong | momentum
    category: 'all',
    chain: 'all',
    q: '',
    sort: 'implied', // implied | cond_fdv | prob | tvl | growth | per_hr | early_score | age
    dir: -1,
    selected: null,
    roiCap: null
  };

  function esc(v) {
    return String(v === null || v === undefined ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    var a = Math.abs(n), s = n < 0 ? '-' : '';
    if (a >= 1e9) return s + '$' + (a / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return s + '$' + (a / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return s + '$' + (a / 1e3).toFixed(1) + 'K';
    return s + '$' + Math.round(a);
  }
  function fmtPct(n) { return (n === null || n === undefined || !isFinite(n)) ? 'n/a' : (n > 0 ? '+' : '') + n.toFixed(1) + '%'; }
  function fmtAge(d) { return (d === null || d === undefined) ? 'n/a' : d >= 365 ? (d / 365).toFixed(1) + 'y' : Math.round(d) + 'd'; }
  function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }
  function round2(x) { return Math.round(x * 100) / 100; }
  function round4(x) { return Math.round(x * 1e4) / 1e4; }
  function tdR(v, c) { return '<td class="num right' + (c ? ' ' + c : '') + '">' + v + '</td>'; }
  function wfRow(lbl, val) { return '<div class="wf-row"><span>' + lbl + '</span><b>' + val + '</b></div>'; }
  function badge(c, t) { return '<span class="badge ' + c + '">' + t + '</span>'; }
  function card(head, sub, body) { return '<div class="card"><div class="card-head"><h2>' + head + '</h2><span>' + sub + '</span></div>' + body + '</div>'; }
  function svgLine(x1, y1, x2, y2, st, dash, w, op) {
    return '<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" stroke="' + st + '"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + (w ? ' stroke-width="' + w + '"' : '') + (op ? ' opacity="' + op + '"' : '') + '/>';
  }
  function svgTxt(x, y, txt, anchor, fill, sz, mono, bold) {
    return '<text x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" text-anchor="' + anchor + '" fill="' + fill + '" font-size="' + sz + '"' + (mono ? ' font-family="monospace"' : '') + (bold ? ' font-weight="600"' : '') + '>' + esc(txt) + '</text>';
  }

  // Exact Model A * Model B recomputation mirroring lib/model.ts
  function recomputeRow(row, cal) {
    var ageEff = row.age_days === null ? cal.unknown_age_days : row.age_days;
    var xTvl = Math.log(Math.max(1, row.tvl_usd) / DATA.floor_usd);
    var condFdv = Math.max(1, Math.round(Math.exp(cal.val_intercept + cal.val_beta_tvl * xTvl)));
    var zOdds = cal.odds_intercept + cal.odds_beta_age * Math.log(1 + ageEff / 365) + cal.odds_beta_cat * row.model.cat_eb_log_odds + cal.odds_beta_tvl * xTvl + cal.odds_beta_growth * Math.tanh((row.change_7d === null ? 0 : row.change_7d) / cal.growth_scale_pct);
    var prob = round4(1 / (1 + Math.exp(-clamp(zOdds, -20, 20))));
    return { condFdv: condFdv, prob: prob, ev: Math.max(1, Math.round(condFdv * prob)) };
  }

  // Live runtime integrity check across all 758 protocols and 191 ranked rows
  function runIntegrityAudit() {
    var a = DATA.audit, seen = {}, overlap = 0;
    function addList(arr) {
      for (var i = 0; i < arr.length; i++) {
        var s = arr[i].slug;
        if (seen[s]) overlap++;
        seen[s] = 1;
      }
    }
    addList(DATA.rows);
    addList(DATA.live_lane || []);
    addList(DATA.excluded_lane || []);
    var mismatches = 0, monoOk = true, watchCount = 0;
    for (var i = 0; i < DATA.rows.length; i++) {
      var r = DATA.rows[i], rec = recomputeRow(r, DATA.calibration);
      if (rec.ev !== r.implied_value_usd) mismatches++;
      if (r.rank !== i + 1 || (i > 0 && r.implied_value_usd > DATA.rows[i - 1].implied_value_usd)) monoOk = false;
      if (r.lane === 'watchlist') watchCount++;
    }
    var sum = a.watchlist_count + a.early_clean_count + a.live_token_count + a.excluded_set_aside_count;
    var ok = (watchCount === a.watchlist_count) && (sum === a.total_protocols) && (overlap === 0) && (mismatches === 0) && monoOk;
    return { ok: ok, watchCount: watchCount, sum: sum, overlap: overlap, mismatches: mismatches, monoOk: monoOk };
  }

  var ULTRA = { Solana: 1, Sui: 1, Aptos: 1, Sei: 1, Stellar: 1, Algorand: 1, Noble: 1, Tron: 1, Ripple: 1, 'Hyperliquid L1': 1, TON: 1 };
  var HIGH = { Ethereum: 1, Bitcoin: 1 };
  function selectAuthenticGasProfile(chains) {
    if (!chains || chains.length === 0) return { execChain: 'Primary EVM', secondaryChain: null, gas30dUsd: 2.1, txGasUsd: 0.35, setupGasUsd: 0.7 };
    var p = chains[0], top3Low = null;
    for (var i = 0; i < Math.min(3, chains.length); i++) if (!HIGH[chains[i]]) { top3Low = chains[i]; break; }
    var exec = (p === 'Ethereum' && top3Low) ? top3Low : p, alt = null;
    for (var k = 0; k < chains.length; k++) if (chains[k] !== exec) { alt = chains[k]; break; }
    if (ULTRA[exec]) return { execChain: exec, secondaryChain: alt, gas30dUsd: 0.25, txGasUsd: 0.03, setupGasUsd: 0.05 };
    if (HIGH[exec]) return { execChain: exec, secondaryChain: alt, gas30dUsd: 46.0, txGasUsd: 7.5, setupGasUsd: 16.0 };
    return { execChain: exec, secondaryChain: alt, gas30dUsd: 2.1, txGasUsd: 0.35, setupGasUsd: 0.7 };
  }

  function computeNetFarmVerdict(r, capitalUsd) {
    var f = r.farm, cap = capitalUsd || f.rec_capital_usd;
    var totalGas = round2(f.gas_30d_usd * (f.hold_days / 30));
    var oppCost = round2(cap * 0.045 * (f.hold_days / 365));
    var grossEv = round2(r.airdrop_pool_usd * (cap / Math.max(1, r.tvl_usd)));
    var netEv = round2(grossEv - totalGas - oppCost);
    var netHr = round2(netEv / (f.time_total_min / 60));
    var verdict = (netEv > 0 && netHr >= 40) ? 'STRONG FARM' : (netEv > 0 ? 'SELECTIVE' : 'SKIP');
    return { cap: cap, grossEv: grossEv, totalGas: totalGas, oppCost: oppCost, netEv: netEv, netHr: netHr, verdict: verdict };
  }

  var PLAYBOOKS = {
    lend: ['Bridge USDC + native gas and verify {n} market caps/oracle feed', 'Supply USDC collateral on {n} and borrow 25% LTV (HF >=2.0) for dual points', 'Repay 10% debt and re-borrow to register active epoch interest on {n}', 'Audit borrow HF (>=2.0) and pool utilization (<90%) on {n}', 'Claim accrued supply rewards or rotate 15% to secondary {n} market', 'Record Day-30 snapshot share and verify {n} points leaderboard rank', 'Top up collateral or switch borrow asset to maintain active streak', 'Repay remaining debt, withdraw USDC collateral, revoke approvals'],
    dex: ['Acquire paired blue-chip/stable tokens for {n} top fee pool', "Provide concentrated 0.5% LP in {n}'s deepest pool + 2 swaps", 'Route 3 organic swaps ($100+ each) across {n} pairs', 'Check IL drift and fee-to-TVL APR; tighten LP range if needed', 'Collect accrued LP fees and execute 2 limit/swap legs on {n}', 'Log Day-30 LP volume + fee tier and confirm {n} epoch weight', 'Rebalance LP position around spot price to keep active liquidity', 'Exit LP to single-sided USDC and revoke router allowances'],
    deriv: ['Stage USDC margin and check {n} funding rates & OI caps', 'Deposit USDC margin on {n} and post hedged maker limit order', 'Execute 3-5 delta-neutral maker legs ($1k+ weekly notional) on {n}', 'Audit margin buffer (>=25%) and funding skew across open legs', 'Rotate hedge pair on {n} to build cross-market volume history', 'Verify Day-30 maker fee rebate and {n} points accrual', 'Maintain weekly maker volume cadence without directional leverage', 'Close open perp legs, settle PnL, withdraw margin, revoke'],
    curator: ['Inspect {n} vault curator caps, APY source, and withdrawal queue', "Deposit USDC into {n}'s flagship curated vault; hold shares unstaked", 'Check vault share price accrual and verify points multiplier on {n}', 'Audit curator allocation changes and underlying utilization (<90%)', 'Rotate 15% into a secondary {n} curated vault for breadth', 'Record Day-30 vault share balance and snapshot participation', 'Rebalance across {n} vaults if TVL concentration spikes', 'Queue vault share redemption to USDC and revoke stale approvals'],
    rwa: ['Verify KYC/jurisdiction rules and secondary liquidity for {n}', "Mint or acquire {n}'s yield-bearing RWA/stable token", 'Route {n} yield receipt into an integrated money market if eligible', 'Check custodian attestation and secondary peg discount (<0.3%)', 'Compound or rotate yield accrual into {n} base position', 'Verify Day-30 RWA balance and protocol epoch credit', 'Confirm redemption window liquidity before final epoch hold', 'Redeem {n} receipt at NAV (or swap on deep DEX) and revoke'],
    pred: ['Fund USDC and screen {n} markets with <2c spread', 'Place 4 near-term liquid market tickets ($50-$150 each) on {n}', 'Settle resolved tickets and deploy into 3 active weekly markets', 'Audit open probability exposure and avoid illiquid long-dated books', 'Provide limit liquidity near mid-price on {n} top volume market', 'Log Day-30 realized volume & PnL across {n} market categories', 'Keep weekly resolved-market turnover steady through snapshot', 'Settle final open positions, withdraw USDC, revoke allowances'],
    core: ['Inspect {n} pool audits, TVL depth, and reward schedule', "Deploy capital into {n}'s primary pool and hold receipt token", 'Claim or compound week-1 yield and verify {n} epoch tracking', 'Audit contract TVL retention (>65% 7d) and oracle health', 'Execute 1 qualifying rebalance or top-up transaction on {n}', 'Log Day-30 on-chain receipt ID and snapshot weight', 'Roll maturing epoch/vault shares on {n} into next cycle', 'Withdraw principal + accrued yield and revoke token approvals']
  };

  function playbookSpecFor(r) {
    var c = (r.category || '').toLowerCase();
    var k = /lend|cdp|collateral/.test(c) ? 'lend' : /dex|liquidity/.test(c) ? 'dex' : /derivative|basis/.test(c) ? 'deriv' : /curator|allocator/.test(c) ? 'curator' : /rwa|stable/.test(c) ? 'rwa' : c.indexOf('prediction') >= 0 ? 'pred' : 'core';
    return PLAYBOOKS[k].map(function (t) { return t.replace(/\{n\}/g, r.name); });
  }

  function buildChronologicalFarmPlan(r) {
    var gas = selectAuthenticGasProfile(r.chains), t = playbookSpecFor(r), f = r.farm;
    var capFmt = '$' + f.rec_capital_usd.toLocaleString('en-US'), gSetup = '$' + gas.setupGasUsd.toFixed(2), gTx = '$' + gas.txGasUsd.toFixed(2);
    var multi = gas.secondaryChain ? ' (+mirror on ' + gas.secondaryChain + ')' : '';
    var d = f.hold_days === 30 ? [0, 1, 5, 10, 15, 22, 27, 30] : f.hold_days === 45 ? [0, 1, 7, 14, 21, 30, 38, 45] : [0, 1, 7, 14, 21, 30, 45, 60];
    var netLbl = f.net_ev_usd >= 0 ? '+$' + f.net_ev_usd.toFixed(0) : '-$' + Math.abs(f.net_ev_usd).toFixed(0);
    return [
      'Day ' + d[0] + ' | ' + t[0] + ' on ' + gas.execChain + ' | Cap: $0 | Gas: $0.00 | Time: 5m | Tx: 0',
      'Day ' + d[1] + ' | ' + t[1] + ' | Cap: ' + capFmt + ' | Gas: ' + gSetup + ' | Time: 10m | Tx: 2',
      'Day ' + d[2] + ' | ' + t[2] + multi + ' | Cap: ' + capFmt + ' | Gas: ' + gTx + ' | Time: 8m | Tx: 2',
      'Day ' + d[3] + ' | ' + t[3] + ' | Cap: ' + capFmt + ' | Gas: $0.00 | Time: 5m | Tx: 0',
      'Day ' + d[4] + ' | ' + t[4] + ' | Cap: ' + capFmt + ' | Gas: ' + gTx + ' | Time: 8m | Tx: 2',
      'Day ' + d[5] + ' | ' + t[5] + ' (net ~' + netLbl + ' EV) | Cap: ' + capFmt + ' | Gas: $0.00 | Time: 5m | Tx: 0',
      'Day ' + d[6] + ' | ' + t[6] + ' | Cap: ' + capFmt + ' | Gas: ' + gTx + ' | Time: 8m | Tx: 1',
      'Day ' + d[7] + ' | ' + t[7] + ' | Cap: $0 | Gas: ' + gTx + ' | Time: 8m | Tx: 2',
      'TGE | Verify Merkle proof via official ' + r.name + ' docs & claim | Cap: $0 | Gas: ' + gTx + ' | Time: 7m | Tx: 1'
    ].map(function (s) { return s.length <= 240 ? s : s.slice(0, 236) + '...'; });
  }

  function parseRouteParams() {
    var sp = new URLSearchParams(window.location.search), hp = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    function pick(k) { return sp.get(k) || hp.get(k); }
    var view = pick('view');
    if (view === 'model' || view === 'live' || view === 'excluded') state.view = view;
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
      if (state.scope === 'watchlist' && r.lane !== 'watchlist') return false;
      if (state.scope === 'early_lt50' && !(r.lane === 'early_clean' && r.tvl_usd < DATA.floor_usd)) return false;
      if (state.scope === 'early' && r.lane !== 'early_clean') return false;
      if (state.scope === 'strong' && r.farm.verdict !== 'STRONG FARM') return false;
      if (state.scope === 'momentum' && (r.change_7d === null || r.change_7d < 10)) return false;
      if (state.category !== 'all' && (r.category || 'Uncategorized') !== state.category) return false;
      if (state.chain !== 'all' && (!r.chains || r.chains.indexOf(state.chain) < 0)) return false;
      if (q && [r.name, r.slug, r.category || '', (r.chains || []).join(' ')].join(' ').toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var key = state.sort;
    filtered.sort(function (a, b) {
      var av, bv;
      if (key === 'cond_fdv') { av = a.cond_fdv_usd; bv = b.cond_fdv_usd; }
      else if (key === 'prob') { av = a.launch_prob; bv = b.launch_prob; }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -1e9 : a.change_7d; bv = b.change_7d === null ? -1e9 : b.change_7d; }
      else if (key === 'per_hr') { av = a.farm.net_per_hr; bv = b.farm.net_per_hr; }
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
    var W = 640, H = 114, PL = 46, PR = 16, PT = 8, PB = 19, minX = 6.5, maxX = 9.7, minY = 5.5, maxY = 8.3;
    function sx(v) { return PL + ((clamp(Math.log10(Math.max(1, v)), minX, maxX) - minX) / (maxX - minX)) * (W - PL - PR); }
    function sy(v) { return H - PB - ((clamp(Math.log10(Math.max(1, v)), minY, maxY) - minY) / (maxY - minY)) * (H - PT - PB); }
    var grid = '';
    [7, 8, 9].forEach(function (lx) {
      var x = sx(Math.pow(10, lx));
      grid += svgLine(x, PT, x, H - PB, '#E2DFD7', '2,3') + svgTxt(x, H - 5, lx === 7 ? '$10M' : lx === 8 ? '$100M' : '$1B', 'middle', '#6B7280', 9, 1);
    });
    [6, 7, 8].forEach(function (ly) {
      var y = sy(Math.pow(10, ly));
      grid += svgLine(PL, y, W - PR, y, '#E2DFD7', '2,3') + svgTxt(PL - 5, y + 3, ly === 6 ? '$1M' : ly === 7 ? '$10M' : '$100M', 'end', '#6B7280', 9, 1);
    });
    var fx = sx(DATA.floor_usd);
    grid += svgLine(fx, PT, fx, H - PB, '#B45309', '4,3') + svgTxt(fx + 4, PT + 8, '$50M floor', 'start', '#B45309', 8.5, 1);
    var x1 = 5e6, x2 = 3e9;
    var y1 = Math.exp(cal.val_intercept + cal.val_beta_tvl * Math.log(x1 / DATA.floor_usd));
    var y2 = Math.exp(cal.val_intercept + cal.val_beta_tvl * Math.log(x2 / DATA.floor_usd));
    var condLine = svgLine(sx(x1), sy(y1), sx(x2), sy(y2), '#111827', '5,4', 1.1, 0.45);
    var specMap = {};
    if (rows[0]) specMap[rows[0].slug] = { dx: -7, dy: -6, anchor: 'end', lbl: rows[0].name.split(' ')[0] };
    var tydroRow = rows.filter(function (r) { return r.slug === 'tydro'; })[0];
    if (tydroRow) specMap[tydroRow.slug] = { dx: 6, dy: -6, anchor: 'start', lbl: 'Tydro' };
    var topStrong = rows.filter(function (r) { return r.farm.verdict === 'STRONG FARM' && r.tvl_usd < DATA.floor_usd; }).sort(function (a, b) { return b.farm.net_per_hr - a.farm.net_per_hr; })[0];
    if (topStrong) specMap[topStrong.slug] = { dx: 0, dy: -7, anchor: 'middle', lbl: topStrong.name.split(' ')[0] };
    var dots = '', labels = '';
    rows.forEach(function (r) {
      var cx = sx(r.tvl_usd), cy = sy(r.implied_value_usd);
      var fill = r.farm.verdict === 'STRONG FARM' ? '#0F766E' : r.farm.verdict === 'SELECTIVE' ? '#1D4ED8' : '#9CA3AF';
      dots += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + (r.farm.verdict === 'STRONG FARM' ? 3.5 : 2.7) + '" fill="' + fill + '" fill-opacity="0.82" stroke="#FFF" stroke-width="0.6"><title>' + esc(r.name + ' EV ' + fmtUsd(r.implied_value_usd) + ' (' + Math.round(r.launch_prob * 100) + '% odds)') + '</title></circle>';
      var sp = specMap[r.slug];
      if (sp) labels += svgTxt(cx + sp.dx, cy + sp.dy, sp.lbl, sp.anchor, '#111827', 9, 0, 1);
    });
    return '<div class="svg-box"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Expected Value vs TVL">' + grid + condLine + dots + labels + '</svg></div>';
  }

  function renderCategoryOddsChart(catOdds) {
    var list = catOdds.filter(function (c) { return c.pre_token_count >= 4; }).slice(0, 6);
    var W = 490, H = 114, PL = 158, PR = 50, PT = 2, PB = 3, rowH = (H - PT - PB) / Math.max(1, list.length), bars = '';
    list.forEach(function (c, i) {
      var y = PT + i * rowH + 2, bh = Math.max(9, rowH - 5), bw = (clamp(c.eb_launch_odds_pct, 0, 100) / 100) * (W - PL - PR);
      var nm = c.category === 'Onchain Capital Allocator' ? 'Onchain Cap. Allocator' : c.category;
      bars += svgTxt(PL - 7, y + bh * 0.78, nm + ' (' + c.tokened_count + '/' + (c.tokened_count + c.pre_token_count) + ')', 'end', '#374151', 10) +
        '<rect x="' + PL + '" y="' + y.toFixed(1) + '" width="' + (W - PL - PR) + '" height="' + bh.toFixed(1) + '" rx="3" fill="#F0EEE7"/>' +
        '<rect x="' + PL + '" y="' + y.toFixed(1) + '" width="' + Math.max(4, bw).toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="3" fill="#1D4ED8" opacity="0.85"/>' +
        svgTxt(PL + Math.max(4, bw) + 6, y + bh * 0.78, c.eb_launch_odds_pct.toFixed(0) + '%', 'start', '#111827', 9.5, 1, 1);
    });
    return '<div class="svg-box"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Token Launch Odds by Category">' + bars + '</svg></div>';
  }

  function renderPeerScatter(cal) {
    var pts = cal.calibration_points || [], W = 620, H = 148, PL = 46, PR = 16, PT = 10, PB = 22, minV = 5.0, maxV = 9.8;
    function sc(v) { return clamp(Math.log10(Math.max(1e5, v)), minV, maxV); }
    function sx(v) { return PL + ((sc(v) - minV) / (maxV - minV)) * (W - PL - PR); }
    function sy(v) { return H - PB - ((sc(v) - minV) / (maxV - minV)) * (H - PT - PB); }
    var grid = '';
    [6, 7, 8, 9].forEach(function (lg) {
      var v = Math.pow(10, lg), lbl = lg === 6 ? '$1M' : lg === 7 ? '$10M' : lg === 8 ? '$100M' : '$1B', x = sx(v), y = sy(v);
      grid += svgLine(x, PT, x, H - PB, '#E2DFD7', '2,3') + svgLine(PL, y, W - PR, y, '#E2DFD7', '2,3') + svgTxt(x, H - 6, lbl, 'middle', '#6B7280', 9, 1) + svgTxt(PL - 5, y + 3, lbl, 'end', '#6B7280', 9, 1);
    });
    var diag = svgLine(sx(1e5), sy(1e5), sx(6e9), sy(6e9), '#0F766E', '', 1.2);
    var up2 = svgLine(sx(1e5), sy(2e5), sx(3e9), sy(6e9), '#9CA3AF', '4,3');
    var dn2 = svgLine(sx(2e5), sy(1e5), sx(6e9), sy(3e9), '#9CA3AF', '4,3');
    var dots = '';
    pts.forEach(function (pt) {
      var ratio = pt.blind_pred_mcap / Math.max(1, pt.actual_mcap), col = (ratio >= 0.5 && ratio <= 2.0) ? '#0F766E' : '#1D4ED8';
      dots += '<circle cx="' + sx(pt.actual_mcap).toFixed(1) + '" cy="' + sy(pt.blind_pred_mcap).toFixed(1) + '" r="2.7" fill="' + col + '" fill-opacity="0.74"><title>' + esc(pt.name + ': Actual ' + fmtUsd(pt.actual_mcap) + ' vs Blind ' + fmtUsd(pt.blind_pred_mcap)) + '</title></circle>';
    });
    return '<div class="svg-box"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Blind Predicted vs Actual MCap">' + grid + up2 + dn2 + diag + dots + '</svg></div>' +
      '<div class="legend-row"><span class="legend-item"><i class="dot" style="background:#0F766E"></i>Within 2x (out-of-fold)</span><span class="legend-item"><i class="dot" style="background:#1D4ED8"></i>Outside 2x</span><span class="legend-item">— y=x parity · -- 2x band</span></div>';
  }

  function laneBadge(lane) { return lane === 'watchlist' ? badge('b-watch', 'Watchlist') : badge('b-sub', 'Early Clean'); }
  function verdictBadge(v) { return v === 'STRONG FARM' ? badge('b-strong', v) : v === 'SELECTIVE' ? badge('b-sel', v) : badge('b-skip', 'SKIP'); }
  function btnAttr(attr, val, lbl, active, cls) { return '<button type="button"' + (cls ? ' class="' + cls + '"' : '') + ' ' + attr + '="' + val + '" aria-pressed="' + (active ? 'true' : 'false') + '">' + lbl + '</button>'; }

  function renderHeader() {
    var a = DATA.audit, onEarly = state.view === 'board' && state.scope === 'early_lt50';
    return '<header class="masthead">' +
      '<div class="brand"><div class="brand-mark">TR</div><div><div class="brand-title">Token Launch Radar</div><div class="brand-sub">Empirical Value × Launch Odds · ' + esc(DATA.model_version) + '</div></div></div>' +
      '<div class="nav-tabs" role="tablist">' +
      btnAttr('data-nav', 'board', 'Radar Board (' + a.board_count + ')', state.view === 'board' && !onEarly) +
      btnAttr('data-nav', 'early', 'Early &lt;$50M (' + a.early_below_floor_count + ')', onEarly) +
      btnAttr('data-nav', 'live', 'Live Peers (' + a.live_token_count + ')', state.view === 'live') +
      btnAttr('data-nav', 'excluded', 'Set Aside (' + a.excluded_set_aside_count + ')', state.view === 'excluded') +
      btnAttr('data-nav', 'model', 'Model &amp; Ablation', state.view === 'model') +
      '</div><div class="meta-strip"><span class="meta-pill">As of ' + esc(DATA.as_of) + '</span><span class="meta-pill">Offline · ' + a.total_protocols + ' protocols</span></div></header>';
  }

  function renderIntegrityStrip() {
    var chk = runIntegrityAudit(), a = DATA.audit, c = DATA.calibration;
    return '<div class="integrity-bar' + (chk.ok ? '' : ' fail') + '"><span><b>' + (chk.ok ? 'SELF-CHECK PASS' : 'SELF-CHECK FAIL') + '</b> · ' + chk.watchCount + '/' + a.watchlist_count + ' Watchlist · ' + chk.sum + '/' + a.total_protocols + ' Disjoint (' + a.watchlist_count + 'W+' + a.early_clean_count + 'E+' + a.live_token_count + 'L+' + a.excluded_set_aside_count + 'X, ' + chk.overlap + ' Overlap) · ' + chk.mismatches + '/' + DATA.rows.length + ' Parity Mismatch · Rank Mono ' + (chk.monoOk ? 'PASS' : 'FAIL') + '</span><span>5F ' + c.val_cv_med_miss.toFixed(2) + 'x / WF ' + c.val_wf_med_miss.toFixed(2) + 'x vs Starter ' + c.starter_cv_med_miss.toFixed(2) + 'x</span></div>';
  }

  function renderKpis(rows) {
    var totEv = 0, nStrong = 0, nSel = 0, nSkip = 0;
    rows.forEach(function (r) { totEv += r.implied_value_usd; if (r.farm.verdict === 'STRONG FARM') nStrong++; else if (r.farm.verdict === 'SELECTIVE') nSel++; else nSkip++; });
    var c = DATA.calibration, a = DATA.audit, isFilt = rows.length !== DATA.rows.length;
    function kpi(lbl, val, foot, cls) { return '<div class="kpi-card"><span class="kpi-label">' + lbl + '</span><span class="kpi-value' + (cls ? ' ' + cls : '') + '">' + val + '</span><span class="kpi-foot">' + foot + '</span></div>'; }
    return '<section class="kpi-grid">' +
      kpi('4-Lane Universe', a.board_count + ' / ' + a.total_protocols + ' clean', a.watchlist_count + ' Watchlist + ' + a.early_clean_count + ' Early · ' + a.excluded_set_aside_count + ' Set Aside') +
      kpi(isFilt ? 'Cohort Expected Value (' + rows.length + ')' : 'Expected Launch Value', fmtUsd(totEv), 'Cond_FDV(TVL) × P(Launch | Age,Cat,TVL,Flow)') +
      kpi('Double Held-Out Proof', c.val_cv_med_miss.toFixed(2) + 'x CV / ' + c.val_wf_med_miss.toFixed(2) + 'x WF', 'Odds AUC ' + c.odds_cv_auc.toFixed(3) + ' CV / ' + c.odds_wf_auc.toFixed(3) + ' WF (vs ' + c.starter_cv_med_miss.toFixed(2) + 'x)') +
      kpi('Net Farm EV Verdicts', nStrong + ' STRONG · ' + nSel + ' SEL', nSkip + ' SKIP (diluted / ETH gas vs 4.5% APR)', 'pos') +
      '</section>';
  }

  function renderBoardView() {
    var filtered = applyFiltersAndSort(), c = DATA.calibration, a = DATA.audit;
    var cats = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Uncategorized'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();
    function opts(arr, cur, allLbl) { return '<option value="all">' + allLbl + ' (' + arr.length + ')</option>' + arr.map(function (v) { return '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join(''); }

    var charts = '<section class="charts-grid">' +
      card('Expected Launch Value vs TVL (Log Scale)', 'Model A Cond_FDV (b=' + c.val_beta_tvl.toFixed(2) + ') × Model B Odds',
        renderScatterChart(DATA.rows, c) + '<div class="legend-row"><span class="legend-item"><i class="dot" style="background:#0F766E"></i>STRONG (&gt;=$40/hr)</span><span class="legend-item"><i class="dot" style="background:#1D4ED8"></i>SELECTIVE (&gt;$0)</span><span class="legend-item"><i class="dot" style="background:#9CA3AF"></i>SKIP</span><span class="legend-item">-- Cond. FDV</span></div>') +
      card('Empirical Token Launch Odds by Category', 'Model B EB Prior (k=' + c.odds_shrink_k + ', tokened/total)',
        renderCategoryOddsChart(c.category_odds) + '<div class="legend-row"><span class="legend-item">5F Brier ' + c.odds_cv_brier.toFixed(3) + ' (vs ' + c.odds_base_cv_brier.toFixed(3) + ' base) · WF AUC ' + c.odds_wf_auc.toFixed(3) + '</span></div>') +
      '</section>';

    var toolbar = '<div class="toolbar">' +
      '<div class="field"><label for="f-q">Search</label><input id="f-q" type="search" placeholder="Name, slug, category, chain..." value="' + esc(state.q) + '"></div>' +
      '<div class="field"><label>Scope &amp; Verdict</label><div class="scope-pills">' +
      btnAttr('data-scope', 'all', 'All (' + a.board_count + ')', state.scope === 'all', 'scope-pill') +
      btnAttr('data-scope', 'watchlist', 'Watchlist (' + a.watchlist_count + ')', state.scope === 'watchlist', 'scope-pill') +
      btnAttr('data-scope', 'early_lt50', 'Early &lt;$50M (' + a.early_below_floor_count + ')', state.scope === 'early_lt50', 'scope-pill') +
      btnAttr('data-scope', 'strong', 'STRONG FARM', state.scope === 'strong', 'scope-pill') +
      btnAttr('data-scope', 'momentum', '7d &gt;10%', state.scope === 'momentum', 'scope-pill') +
      '</div></div>' +
      '<div class="field"><label for="f-cat">Category</label><select id="f-cat">' + opts(cats, state.category, 'All categories') + '</select></div>' +
      '<div class="field"><label for="f-chain">Chain</label><select id="f-chain">' + opts(chains, state.chain, 'All chains') + '</select></div>' +
      '<span class="toolbar-count">Showing <b>' + filtered.length + '</b> of ' + DATA.rows.length + '</span></div>';

    var banner = state.scope === 'early_lt50'
      ? '<div class="cohort-banner"><div><b>Early Discovery (&lt;$50M TVL):</b> ' + filtered.length + ' clean pre-token protocols ranked by ' + esc(state.sort === 'per_hr' ? 'Net Farming $/hr' : state.sort) + '. Bridges, LSTs, CEXs &amp; siblings set aside.</div><span>Click any row for 9-step plan</span></div>'
      : state.scope === 'strong' ? '<div class="cohort-banner"><div><b>STRONG FARM (&gt;=$40/hr Net EV):</b> ' + filtered.length + ' protocols clearing gas + 4.5% APR hurdle.</div><span>Net EV after costs</span></div>' : '';

    function thSort(key, lbl, rgt) {
      var ar = state.sort === key ? (state.dir < 0 ? ' &#9662;' : ' &#9652;') : '';
      return '<th class="' + (rgt ? 'right' : '') + '"><button type="button" class="' + (state.sort === key ? 'active' : '') + '" data-sort="' + key + '">' + lbl + ar + '</button></th>';
    }

    var bodyHtml = filtered.length === 0
      ? '<div class="empty-state"><h3>No clean protocol matches these filters</h3><button type="button" class="reset-btn" id="reset-filters">Reset filters</button></div>'
      : '<div class="table-wrap"><table><thead><tr>' +
        thSort('implied', 'Rank', 0) + '<th>Protocol &amp; Lane</th>' + thSort('tvl', 'TVL', 1) + thSort('growth', '7d', 1) +
        thSort('cond_fdv', 'Cond. FDV', 1) + thSort('prob', 'Odds', 1) + thSort('implied', 'Expected Value', 1) +
        thSort('per_hr', 'Net EV Verdict', 0) + '<th>9-Step Action / Budget</th></tr></thead><tbody>' +
        filtered.map(function (r) {
          var f = r.farm, ch = (r.chains || []).slice(0, 2).join(', ') + (r.chains && r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '');
          return '<tr data-slug="' + esc(r.slug) + '" class="' + (state.selected === r.slug ? 'selected' : '') + '" tabindex="0">' +
            '<td class="num"><b>#' + r.rank + '</b></td>' +
            '<td><div class="proto-cell"><div class="proto-top"><span class="proto-name">' + esc(r.name) + '</span>' + laneBadge(r.lane) + '</div><span class="proto-sub">' + esc(r.category || 'Other') + ' · ' + esc(ch || 'Multi') + ' · ' + fmtAge(r.age_days) + '</span></div></td>' +
            tdR(fmtUsd(r.tvl_usd)) + tdR(fmtPct(r.change_7d), r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg') +
            tdR(fmtUsd(r.cond_fdv_usd)) + tdR(Math.round(r.launch_prob * 100) + '%', r.launch_prob >= 0.65 ? 'pos' : '') +
            tdR('<b>' + fmtUsd(r.implied_value_usd) + '</b><span class="range-sub">' + fmtUsd(r.bear_value_usd) + '–' + fmtUsd(r.bull_value_usd) + '</span>') +
            '<td>' + verdictBadge(f.verdict) + '<span class="range-sub ' + (f.net_ev_usd > 0 ? 'pos' : 'neg') + '">' + fmtUsd(f.net_ev_usd) + ' (' + (f.net_per_hr >= 0 ? '$' + f.net_per_hr.toFixed(0) : '-$' + Math.abs(f.net_per_hr).toFixed(0)) + '/hr)</span></td>' +
            '<td class="farm-cell"><b>' + esc(f.action_label) + '</b> · ' + fmtUsd(f.rec_capital_usd) + '<span class="range-sub">' + esc(f.exec_chain) + ' · $' + f.total_gas_usd.toFixed(2) + ' · ' + f.time_total_min + 'm/' + f.hold_days + 'd</span></td></tr>';
        }).join('') + '</tbody></table></div>';

    return renderKpis(filtered) + charts + toolbar + banner +
      '<section class="table-panel"><div class="table-caption"><span>All ranked rows record no token in DefiLlama (not proof none exists). Expected Value = Cond. FDV × Launch Odds.</span><span>Sorted by ' + esc(state.sort) + '</span></div>' + bodyHtml + '</section>';
  }

  function renderLaneView(mode) {
    if (mode === 'live') {
      var rows = (DATA.live_lane || []).slice(0, 120).map(function (p, i) {
        return '<tr><td class="num">' + (i + 1) + '</td><td><b>' + esc(p.name) + '</b> ' + badge('b-sub', esc(p.symbol || 'TKN')) + '<span class="proto-sub"> · ' + esc(p.category || 'Other') + '</span></td>' + tdR(fmtUsd(p.tvl_usd)) + tdR(fmtUsd(p.mcap_usd)) + tdR(p.mcap_tvl_ratio !== null ? p.mcap_tvl_ratio.toFixed(3) + 'x' : 'n/a') + tdR(fmtPct(p.change_7d), p.change_7d !== null && p.change_7d >= 0 ? 'pos' : 'neg') + '</tr>';
      }).join('');
      return '<section class="table-panel" style="margin-top:8px"><div class="table-caption"><span><b>Lane 3 — Live Token Protocols (' + DATA.audit.live_token_count + '):</b> Separated from pre-token ranking (top 120 by MCap).</span><span>0 overlap</span></div><div class="table-wrap"><table><thead><tr><th>#</th><th>Protocol</th><th class="right">TVL</th><th class="right">Market Cap</th><th class="right">MCap/TVL</th><th class="right">7d</th></tr></thead><tbody>' + rows + '</tbody></table></div></section>';
    }
    var exRows = (DATA.excluded_lane || []).map(function (e, i) {
      return '<tr><td class="num">' + (i + 1) + '</td><td><b>' + esc(e.name) + '</b><span class="proto-sub"> (' + esc(e.slug) + ')</span></td><td>' + esc(e.category || 'Other') + '</td>' + tdR(fmtUsd(e.tvl_usd)) + '<td>' + badge('b-skip', esc(e.reason)) + '</td></tr>';
    }).join('');
    return '<section class="table-panel" style="margin-top:8px"><div class="table-caption"><span><b>Lane 4 — Excluded Set Aside (' + DATA.audit.excluded_set_aside_count + '):</b> Bridges, LSTs, CEXs, versioned &amp; siblings.</span><span>All audited</span></div><div class="table-wrap"><table><thead><tr><th>#</th><th>Protocol</th><th>Category</th><th class="right">TVL</th><th>Exclusion Reason</th></tr></thead><tbody>' + exRows + '</tbody></table></div></section>';
  }

  function renderModelAuditView() {
    var c = DATA.calibration, a = DATA.audit;
    function gateCls(s) { return s === 'KEPT' ? 'b-strong' : s === 'CONTROL' ? 'b-sel' : 'b-drop'; }
    var valRows = c.value_ablation.map(function (r) {
      return '<tr><td><b>' + esc(r.term) + '</b></td>' + tdR(r.cv_med_miss.toFixed(3) + 'x') + tdR(r.wf_med_miss.toFixed(3) + 'x') + '<td>' + badge(gateCls(r.status), r.status) + '</td><td class="proto-sub">' + esc(r.note) + '</td></tr>';
    }).join('');
    var oddsRows = c.odds_ablation.map(function (r) {
      return '<tr><td><b>' + esc(r.term) + '</b></td>' + tdR(r.cv_brier.toFixed(4)) + tdR(r.cv_auc.toFixed(3)) + tdR(r.wf_brier.toFixed(4)) + tdR(r.wf_auc.toFixed(3)) + '<td>' + badge(gateCls(r.status), r.status) + '</td></tr>';
    }).join('');
    function barRow(lbl, cnt, col) { return '<div class="audit-bar-row"><span>' + lbl + '</span><div class="audit-track"><div class="audit-fill" style="width:' + Math.max(2, Math.round((cnt / a.total_protocols) * 100)) + '%;background:' + col + '"></div></div><b class="num right">' + cnt + '</b></div>'; }
    function sc(t, v, sub) { return '<div class="sc-box"><span>' + t + '</span><b class="pos">' + v + '</b><span class="range-sub">' + sub + '</span></div>'; }
    var exSample = (DATA.excluded_lane || []).slice(0, 6).map(function (e) {
      return '<tr><td><b>' + esc(e.name) + '</b></td><td>' + esc(e.category || 'Other') + '</td>' + tdR(fmtUsd(e.tvl_usd)) + '<td>' + badge('b-skip', esc(e.reason)) + '</td></tr>';
    }).join('');

    return '<section class="audit-grid">' +
      card('Double Held-Out Scorecard (No Hardcoded Overrides)', c.peer_count + ' priced · ' + c.clean_universe_count + ' odds',
        '<div class="scorecard-grid">' + sc('Value 5F Blind Miss', c.val_cv_med_miss.toFixed(2) + 'x', 'Starter: ' + c.starter_cv_med_miss.toFixed(2) + 'x') +
        sc('Value Walk-Fwd Miss', c.val_wf_med_miss.toFixed(2) + 'x', 'Starter: ' + c.starter_wf_med_miss.toFixed(2) + 'x') +
        sc('Odds 5F Brier / AUC', c.odds_cv_brier.toFixed(3) + ' / ' + c.odds_cv_auc.toFixed(2), 'Base: ' + c.odds_base_cv_brier.toFixed(3)) +
        sc('Odds WF Brier / AUC', c.odds_wf_brier.toFixed(3) + ' / ' + c.odds_wf_auc.toFixed(2), 'Base: ' + c.odds_base_wf_brier.toFixed(3)) +
        '</div><div class="table-wrap" style="margin-top:6px"><table><thead><tr><th>Model A Term Ablation</th><th class="right">5F Miss</th><th class="right">WF Miss</th><th>Gate</th><th>Reason</th></tr></thead><tbody>' + valRows + '</tbody></table></div>') +
      card('Blind Out-of-Fold Predicted vs Actual MCap', c.peer_count + ' tokened peers (5-Fold CV)', renderPeerScatter(c)) + '</section>' +
      '<section class="audit-grid">' +
      card('Model B Launch Odds Forward Ablation &amp; Noise Control', 'clean n=' + c.clean_universe_count + ' (' + c.tokened_clean_count + ' TGE / ' + c.pre_token_clean_count + ' pre)',
        '<div class="table-wrap"><table><thead><tr><th>Model B Term</th><th class="right">5F Brier</th><th class="right">5F AUC</th><th class="right">WF Brier</th><th class="right">WF AUC</th><th>Gate</th></tr></thead><tbody>' + oddsRows + '</tbody></table></div>') +
      card('758-Protocol 4-Lane Disjoint Ledger', a.total_protocols + ' = ' + a.watchlist_count + ' + ' + a.early_clean_count + ' + ' + a.live_token_count + ' + ' + a.excluded_set_aside_count,
        '<div class="audit-bars">' + barRow('Lane 1: Watchlist (&gt;=$50M)', a.watchlist_count, '#0F766E') +
        barRow('Lane 2: Early Clean (' + a.early_above_floor_count + ' sub + ' + a.early_below_floor_count + ' <$50M)', a.early_clean_count, '#D97706') +
        barRow('Lane 3: Live Token Peers', a.live_token_count, '#1D4ED8') +
        barRow('Lane 4: Set Aside (Bridge/LST/CEX/Sib)', a.excluded_set_aside_count, '#6B7280') +
        '</div><div class="table-wrap" style="margin-top:6px"><table><thead><tr><th>Set-Aside Audit</th><th>Category</th><th class="right">TVL</th><th>Reason</th></tr></thead><tbody>' + exSample + '</tbody></table></div>') + '</section>';
  }

  function renderDetailDrawer() {
    if (!state.selected) return '<div class="backdrop" id="backdrop" hidden></div>';
    var row = null;
    for (var i = 0; i < DATA.rows.length; i++) if (DATA.rows[i].slug === state.selected) { row = DATA.rows[i]; break; }
    if (!row) return '<div class="backdrop" id="backdrop" hidden></div>';

    var rec = recomputeRow(row, DATA.calibration);
    var ev = computeNetFarmVerdict(row, state.roiCap);
    var steps = buildChronologicalFarmPlan(row);
    var peers = row.peer_comps || [];

    var compsHtml = peers.map(function (pc) {
      return '<tr><td><b>' + esc(pc.name) + '</b> <span class="badge b-skip">' + esc(pc.symbol || 'TKN') + '</span></td>' +
        tdR(fmtUsd(pc.tvl_usd)) + tdR(fmtUsd(pc.mcap_usd)) + tdR(fmtUsd(pc.blind_pred_mcap)) + tdR(pc.miss_factor.toFixed(2) + 'x', pc.miss_factor <= 2 ? 'pos' : '') + '</tr>';
    }).join('');

    var planRowsHtml = steps.map(function (txt) {
      var parts = txt.split(' | ');
      return '<tr><td class="plan-day">' + esc(parts[0] || '') + '</td><td>' + esc(parts[1] || '') + '</td><td class="num right">' + esc((parts[2] || '').replace('Cap: ', '')) + '</td><td class="num right">' + esc((parts[3] || '').replace('Gas: ', '')) + '</td><td class="num right">' + esc((parts[4] || '').replace('Time: ', '')) + '</td><td class="num right">' + esc((parts[5] || '').replace('Tx: ', '')) + '</td></tr>';
    }).join('');

    var netCls = ev.netEv > 0 ? 'pos' : 'neg';
    function fmtSign1(v) { return (v < 0 ? '-$' : '+$') + Math.abs(v).toFixed(1); }
    return '<div class="backdrop" id="backdrop"><aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="d-title">' +
      '<div class="drawer-head"><div><div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap"><span class="brand-sub">RANK #' + row.rank + ' OF ' + DATA.audit.board_count + '</span>' + laneBadge(row.lane) + verdictBadge(ev.verdict) + '</div>' +
      '<h2 id="d-title">' + esc(row.name) + '</h2><p class="proto-sub">' + esc(row.category || 'Other') + ' · ' + esc((row.chains || []).slice(0, 6).join(', ')) + ' · Records no token in DefiLlama</p></div>' +
      '<button type="button" class="close-btn" id="close-drawer">Close (Esc)</button></div>' +

      '<div class="band-grid">' +
      '<div class="band-box"><span>Model A: Cond. FDV (ln TVL)</span><b>' + fmtUsd(row.cond_fdv_usd) + '</b></div>' +
      '<div class="band-box"><span>Model B: Launch Odds</span><b>' + (row.launch_prob * 100).toFixed(1) + '%</b></div>' +
      '<div class="band-box base"><span>Expected Value (A × B)</span><b class="pos">' + fmtUsd(row.implied_value_usd) + ' <small style="font-size:10px;color:#4B5563">(' + fmtUsd(row.bear_value_usd) + '–' + fmtUsd(row.bull_value_usd) + ')</small></b></div></div>' +

      '<div class="drawer-cols">' +
      '<div class="drawer-sec" style="margin-top:0"><h3>Two-Model Empirical Waterfall</h3>' +
      wfRow('Cond. FDV | TVL=' + fmtUsd(row.tvl_usd), fmtUsd(row.cond_fdv_usd)) +
      wfRow('Token Launch Odds (Age ' + fmtAge(row.age_days) + ', Cat, Flow)', (row.launch_prob * 100).toFixed(1) + '%') +
      wfRow('Expected Launch Value (Cond × Odds)', fmtUsd(row.implied_value_usd)) +
      wfRow('Est. Airdrop Pool (' + Math.round(row.model.airdrop_pct * 100) + '% · $' + row.yield_per_10k_usd + '/$10k)', fmtUsd(row.airdrop_pool_usd)) +
      '<div class="parity-note">recomputeRow(): ' + fmtUsd(rec.ev) + (rec.ev === row.implied_value_usd ? ' (exact parity)' : ' (mismatch)') + '</div></div>' +

      '<div class="drawer-sec" style="margin-top:0"><h3>Nearest Priced Peers (Blind 5F-CV)</h3>' +
      '<table class="comps-table"><thead><tr><th>Peer</th><th class="right">TVL</th><th class="right">Actual</th><th class="right">Blind</th><th class="right">Miss</th></tr></thead><tbody>' + compsHtml + '</tbody></table></div></div>' +

      '<div class="roi-box"><div class="roi-controls"><label for="roi-input"><b>Net Farm EV Waterfall</b> on <b>' + esc(row.farm.exec_chain) + '</b> (' + row.farm.hold_days + 'd hold · ' + row.farm.time_total_min + 'm total):</label>' +
      '<input id="roi-input" type="number" min="100" max="500000" step="500" value="' + ev.cap + '"></div>' +
      '<div class="roi-metrics"><div><span>Gross Airdrop EV</span><b>$' + ev.grossEv.toFixed(1) + '</b></div><div><span>Chain Gas (' + row.farm.hold_days + 'd)</span><b>-$' + ev.totalGas.toFixed(2) + '</b></div><div><span>Opp. Cost (4.5%)</span><b>-$' + ev.oppCost.toFixed(2) + '</b></div><div><span>Net EV Profit</span><b class="' + netCls + '">' + fmtSign1(ev.netEv) + '</b></div><div><span>Net Hourly</span><b class="' + netCls + '">' + fmtSign1(ev.netHr) + '/hr</b></div></div></div>' +

      '<section class="drawer-sec"><h3>Chronological Costed Farm Plan (9 Steps)</h3>' +
      '<div class="table-wrap"><table class="plan-table"><thead><tr><th>Day</th><th>Concrete DeFi Action</th><th class="right">Cap</th><th class="right">Gas</th><th class="right">Time</th><th class="right">Tx</th></tr></thead><tbody>' + planRowsHtml + '</tbody></table></div></section>' +
      '</aside></div>';
  }

  function render() {
    var main = state.view === 'model' ? renderModelAuditView() : (state.view === 'live' || state.view === 'excluded') ? renderLaneView(state.view) : renderBoardView();
    var footer = '<footer class="foot-note"><span>Source: ' + esc(DATA.source) + '</span><span>Both valuation and launch-odds models verified on 5-Fold Blind CV &amp; Chronological Walk-Forward; not financial advice.</span></footer>';
    root.innerHTML = '<div class="shell">' + renderHeader() + renderIntegrityStrip() + main + footer + '</div>' + renderDetailDrawer();
    root.setAttribute('aria-busy', 'false');
    bindEvents();
  }

  function bindEvents() {
    root.querySelectorAll('[data-nav]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var nav = btn.getAttribute('data-nav');
        if (nav === 'early') { state.view = 'board'; state.scope = 'early_lt50'; state.sort = 'per_hr'; state.dir = -1; }
        else if (nav === 'board') { state.view = 'board'; if (state.scope === 'early_lt50') state.scope = 'all'; }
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
  }

  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && state.selected) { state.selected = null; render(); } });

  parseRouteParams();
  render();
})();
