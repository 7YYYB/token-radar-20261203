(() => {
  'use strict';
  const { log10, exp, log, max, abs, round, ceil } = Math;
  const D = window.RADAR_DATA, E = window.RADAR_ENGINE, root = document.getElementById('app');
  if (!D || !E || !root) return;

  const S = { view: 'board', scope: 'all', category: 'all', chain: 'all', q: '', sort: 'implied', dir: -1, page: 1, showAll: false, selected: null, roiCap: null };
  const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
  const min = (a, b) => (a < b ? a : b);
  const fx = (v, n = 2) => v.toFixed(n);
  const usd = n => {
    if (n == null || !isFinite(n)) return 'n/a';
    const a = abs(n), s = n < 0 ? '-' : '';
    return a >= 1e9 ? `${s}$${fx(a / 1e9)}B` : a >= 1e6 ? `${s}$${fx(a / 1e6, 1)}M` : a >= 1e3 ? `${s}$${fx(a / 1e3, 1)}K` : `${s}$${round(a)}`;
  };
  const pct = n => (n == null || !isFinite(n) ? 'n/a' : `${n > 0 ? '+' : ''}${fx(n, 1)}%`);
  const ageS = d => (d == null ? 'n/a' : d >= 365 ? `${fx(d / 365, 1)}y` : `${round(d)}d`);
  const dv = (c, b) => `<div class="${c}">${b}</div>`;
  const sp = (c, b) => `<span${c ? ` class="${c}"` : ''}>${b}</span>`;
  const td = (v, c) => `<td${c ? ` class="${c}"` : ''}>${v}</td>`;
  const tdR = (v, c) => td(v, `num right${c ? ` ${c}` : ''}`);
  const tr = (c, a = '') => `<tr${a}>${c.map(v => (typeof v === 'string' && v[0] === '>' ? tdR(v.slice(1)) : Array.isArray(v) ? (v[2] ? tdR(v[0], v[1]) : td(v[0], v[1])) : td(v))).join('')}</tr>`;
  const bd = (c, t) => sp(`bd ${c}`, t);
  const vBd = v => bd(v === 'STRONG FARM' ? 'bs' : v === 'SELECTIVE' ? 'bl' : 'bk', v);
  const lBd = l => bd(l === 'watchlist' ? 'bw' : 'bu', l === 'watchlist' ? 'Watchlist' : 'Early Clean');
  const btn = (a, v, l, on, c) => `<button type="button"${c ? ` class="${c}"` : ''} ${a}="${v}" aria-pressed="${on ? 'true' : 'false'}">${l}</button>`;
  const card = (h, s, b) => dv('card', dv('chd', `<h2>${h}</h2>${sp('', s)}`) + b);
  const hdR = cols => cols.map(c => (c[0] === '>' ? `<th class="right">${c.slice(1)}</th>` : `<th>${c}</th>`)).join('');
  const tbl = (hd, bH, c) => dv('twrap', `<table${c ? ` class="${c}"` : ''}><thead><tr>${hd}</tr></thead><tbody>${bH}</tbody></table>`);
  const ln = (x1, y1, x2, y2, st, da = '2,3', w, op) => `<line x1="${fx(x1, 1)}" y1="${fx(y1, 1)}" x2="${fx(x2, 1)}" y2="${fx(y2, 1)}" stroke="${st}"${da ? ` stroke-dasharray="${da}"` : ''}${w ? ` stroke-width="${w}"` : ''}${op ? ` opacity="${op}"` : ''}/>`;
  const tx = (x, y, t, a = 'start', f = '#6B7280', sz = 9, m = 1, b = 0) => `<text x="${fx(x, 1)}" y="${fx(y, 1)}" text-anchor="${a}" fill="${f}" font-size="${sz}"${m ? ' font-family="monospace"' : ''}${b ? ' font-weight="600"' : ''}>${esc(t)}</text>`;
  const cir = (x, y, r, f, o, s) => `<circle cx="${fx(x, 1)}" cy="${fx(y, 1)}" r="${r}" fill="${f}" fill-opacity="${o}"${s ? ' stroke="#FFF" stroke-width="0.6"' : ''}/>`;
  const svgB = (W, H, l, g) => dv('sbox', `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${l}">${g}</svg>`);
  const leg = items => dv('lg', items.map(([c, l]) => sp('lgi', (c ? `<i class="dot" style="background:${c}"></i>` : '') + l)).join(''));
  const mLbl = l => (l === 6 ? '$1M' : l === 7 ? '$10M' : l === 8 ? '$100M' : '$1B');
  const lSc = (v, lo, hi, a, b) => a + ((cl(log10(max(1, v)), lo, hi) - lo) / (hi - lo)) * (b - a);

  function parseRoute() {
    const spU = new URLSearchParams(location.search), hp = new URLSearchParams(location.hash.replace(/^#/, ''));
    const g = k => spU.get(k) || hp.get(k), v = g('view');
    if (v === 'model' || v === 'live' || v === 'excluded') S.view = v;
    else if (v === 'detail') { S.view = 'board'; S.selected = g('slug') || g('p') || D.rows[0].slug; }
    ['scope', 'category', 'chain', 'q', 'sort'].forEach(k => { if (g(k)) S[k] = g(k); });
    if (g('dir')) S.dir = Number(g('dir')) >= 0 ? 1 : -1;
    if (g('page')) S.page = max(1, parseInt(g('page'), 10) || 1);
    if (g('slug') || g('p')) S.selected = g('slug') || g('p');
  }

  function filterSort() {
    const q = S.q.trim().toLowerCase(), fl = D.floor_usd, k = S.sort;
    const m = r => (k === 'cond_fdv' ? r.cond_fdv_usd : k === 'prob' ? r.launch_prob : k === 'tvl' ? r.tvl_usd : k === 'growth' ? (r.change_7d ?? -1e9) : k === 'per_hr' ? r.farm.net_per_hr : r.implied_value_usd);
    return D.rows.filter(r =>
      (S.scope !== 'watchlist' || r.lane === 'watchlist') &&
      (S.scope !== 'early_lt50' || (r.lane === 'early_clean' && r.tvl_usd < fl)) &&
      (S.scope !== 'strong' || r.farm.verdict === 'STRONG FARM') &&
      (S.scope !== 'momentum' || (r.change_7d != null && r.change_7d >= 10)) &&
      (S.category === 'all' || (r.category || 'Uncategorized') === S.category) &&
      (S.chain === 'all' || (r.chains && r.chains.includes(S.chain))) &&
      (!q || `${r.name} ${r.slug} ${r.category || ''} ${(r.chains || []).join(' ')}`.toLowerCase().includes(q))
    ).sort((a, b) => { const av = m(a), bv = m(b); return av < bv ? -S.dir : av > bv ? S.dir : a.rank - b.rank; });
  }

  function scatterChart(rows, c) {
    const W = 640, H = 108, PL = 46, PR = 16, PT = 8, PB = 18;
    const sx = v => lSc(v, 6.5, 9.7, PL, W - PR), sy = v => lSc(v, 5.5, 8.2, H - PB, PT);
    let g = [7, 8, 9].map(l => { const x = sx(10 ** l); return ln(x, PT, x, H - PB, '#E2DFD7') + tx(x, H - 4, mLbl(l), 'middle'); }).join('') +
      [6, 7, 8].map(l => { const y = sy(10 ** l); return ln(PL, y, W - PR, y, '#E2DFD7') + tx(PL - 5, y + 3, mLbl(l), 'end'); }).join('');
    const fxX = sx(D.floor_usd), y1 = exp(c.val_intercept + c.val_beta_tvl * log(5e6 / D.floor_usd)), y2 = exp(c.val_intercept + c.val_beta_tvl * log(3e9 / D.floor_usd));
    g += ln(fxX, PT, fxX, H - PB, '#B45309', '4,3') + tx(fxX + 4, PT + 8, '$50M floor', 'start', '#B45309', 8.5) + ln(sx(5e6), sy(y1), sx(3e9), sy(y2), '#111827', '5,4', 1.1, 0.45);
    const pS = {}, ty = rows.find(r => r.slug === 'tydro'), st = rows.filter(r => r.farm.verdict === 'STRONG FARM' && r.tvl_usd < D.floor_usd).sort((a, b) => b.farm.net_per_hr - a.farm.net_per_hr)[0];
    if (rows[0]) pS[rows[0].slug] = [-6, -6, 'end', rows[0].name.split(' ')[0]];
    if (ty) pS[ty.slug] = [6, -6, 'start', 'Tydro'];
    if (st) pS[st.slug] = [0, -7, 'middle', st.name.split(' ')[0]];
    let dots = '', lbl = '';
    rows.forEach(r => {
      const cx = sx(r.tvl_usd), cy = sy(r.implied_value_usd), col = r.farm.verdict === 'STRONG FARM' ? '#0F766E' : r.farm.verdict === 'SELECTIVE' ? '#1D4ED8' : '#9CA3AF';
      dots += cir(cx, cy, r.farm.verdict === 'STRONG FARM' ? 3.4 : 2.6, col, 0.82, 1);
      if (pS[r.slug]) lbl += tx(cx + pS[r.slug][0], cy + pS[r.slug][1], pS[r.slug][3], pS[r.slug][2], '#111827', 9, 0, 1);
    });
    return svgB(W, H, 'Expected Value vs TVL', g + dots + lbl);
  }

  function catOddsChart(list) {
    const top = list.filter(c => c.pre_token_count >= 4).slice(0, 6), W = 490, H = 108, PL = 158, PR = 48, rh = (H - 4) / max(1, top.length);
    return svgB(W, H, 'Launch Odds by Category', top.map((c, i) => {
      const y = 2 + i * rh + 1.5, bh = max(9, rh - 5), bw = max(4, (cl(c.eb_launch_odds_pct, 0, 100) / 100) * (W - PL - PR));
      const nm = c.category === 'Onchain Capital Allocator' ? 'Onchain Cap. Allocator' : c.category;
      return tx(PL - 7, y + bh * 0.78, `${nm} (${c.tokened_count}/${c.tokened_count + c.pre_token_count})`, 'end', '#374151', 9.5, 0) +
        `<rect x="${PL}" y="${fx(y, 1)}" width="${W - PL - PR}" height="${fx(bh, 1)}" rx="3" fill="#F0EEE7"/><rect x="${PL}" y="${fx(y, 1)}" width="${fx(bw, 1)}" height="${fx(bh, 1)}" rx="3" fill="#1D4ED8" opacity="0.85"/>` +
        tx(PL + bw + 6, y + bh * 0.78, `${fx(c.eb_launch_odds_pct, 0)}%`, 'start', '#111827', 9.5, 1, 1);
    }).join(''));
  }

  function peerScatter(c) {
    const pts = c.calibration_points || [], W = 620, H = 148, PL = 46, PR = 16, PT = 10, PB = 22;
    const sx = v => lSc(max(1e5, v), 5, 9.8, PL, W - PR), sy = v => lSc(max(1e5, v), 5, 9.8, H - PB, PT);
    const g = [6, 7, 8, 9].map(l => {
      const v = 10 ** l, t = mLbl(l);
      return ln(sx(v), PT, sx(v), H - PB, '#E2DFD7') + ln(PL, sy(v), W - PR, sy(v), '#E2DFD7') + tx(sx(v), H - 6, t, 'middle') + tx(PL - 5, sy(v) + 3, t, 'end');
    }).join('') +
      ln(sx(1e5), sy(2e5), sx(3e9), sy(6e9), '#9CA3AF', '4,3') + ln(sx(2e5), sy(1e5), sx(6e9), sy(3e9), '#9CA3AF', '4,3') + ln(sx(1e5), sy(1e5), sx(6e9), sy(6e9), '#0F766E', '', 1.2) +
      pts.map(pt => { const r = pt.blind_pred_mcap / max(1, pt.actual_mcap); return cir(sx(pt.actual_mcap), sy(pt.blind_pred_mcap), 2.8, r >= 0.5 && r <= 2 ? '#0F766E' : '#1D4ED8', 0.76); }).join('');
    return svgB(W, H, 'Blind LOO-CV Parity', g) + leg([['#0F766E', 'Within 2x (LOO)'], ['#1D4ED8', 'Outside 2x'], ['', '— y=x · -- 2x band']]);
  }

  function pager(tot, ps, cp) {
    const pgs = S.showAll ? 1 : max(1, ceil(tot / ps)), p = cl(cp, 1, pgs), st = S.showAll ? 1 : (p - 1) * ps + 1, en = S.showAll ? tot : min(tot, p * ps);
    return dv('pgr', sp('', `Showing <b>${tot ? st : 0}–${en}</b> of ${tot}`) + dv('pbtns',
      `<button type="button" data-page="${p - 1}"${p <= 1 || S.showAll ? ' disabled' : ''}>Prev</button>${sp('pcur', `Page ${p} / ${pgs}`)}<button type="button" data-page="${p + 1}"${p >= pgs || S.showAll ? ' disabled' : ''}>Next</button><button type="button" data-toggle-all="1">${S.showAll ? `Paginate (${ps})` : 'Show All'}</button>`));
  }

  function renderBoard() {
    const filt = filterSort(), c = D.calibration, a = D.audit, ps = S.scope === 'early_lt50' || S.scope === 'strong' ? 9 : 10, pgs = max(1, ceil(filt.length / ps));
    if (S.page > pgs) S.page = 1;
    const slice = S.showAll ? filt : filt.slice((S.page - 1) * ps, S.page * ps);
    let totEv = 0, nS = 0, nSe = 0, nSk = 0;
    filt.forEach(r => { totEv += r.implied_value_usd; if (r.farm.verdict === 'STRONG FARM') nS++; else if (r.farm.verdict === 'SELECTIVE') nSe++; else nSk++; });
    const cats = [...new Set(D.rows.map(r => r.category || 'Uncategorized'))].sort(), chs = [...new Set(D.rows.flatMap(r => r.chains || []))].sort();
    const opt = (arr, cur, l) => `<option value="all">${l} (${arr.length})</option>${arr.map(x => `<option value="${esc(x)}"${x === cur ? ' selected' : ''}>${esc(x)}</option>`).join('')}`;

    const kpis = `<section class="kpis">${[
      ['4-Lane Universe', `${a.board_count} / ${a.total_protocols} clean`, `${a.watchlist_count} Watch + ${a.early_clean_count} Early · ${a.excluded_set_aside_count} Set Aside`],
      [filt.length !== D.rows.length ? `Cohort EV (${filt.length})` : 'Expected Launch Value', usd(totEv), 'Model A Cond. FDV × Model B Odds'],
      ['Double Held-Out Proof', `${fx(c.val_cv_med_miss)}x LOO / ${fx(c.val_wf_med_miss)}x WF`, `AUC ${fx(c.odds_cv_auc, 3)}/${fx(c.odds_wf_auc, 3)} · Starter ${fx(c.starter_cv_med_miss)}x`],
      ['Net Farm Verdicts', `${nS} STRONG · ${nSe} SEL`, `${nSk} SKIP (0.75%/2.5% APR + gas)`, 'pos']
    ].map(([l, v, ft, cls]) => dv('kpi', sp('klbl', l) + sp(`kval${cls ? ` ${cls}` : ''}`, v) + sp('kft', ft))).join('')}</section>`;

    const charts = `<section class="charts">${
      card('Expected Value vs TVL (Log)', `b=${fx(c.val_beta_tvl)} · ${c.peer_count} peers`, scatterChart(D.rows, c) + leg([['#0F766E', 'STRONG (&gt;=$40/hr)'], ['#1D4ED8', 'SELECTIVE (&gt;$0)'], ['#9CA3AF', 'SKIP'], ['', '-- Cond. FDV']])) +
      card('Launch Odds by Category', `EB k=${c.odds_shrink_k}`, catOddsChart(c.category_odds) + leg([['', `5F Brier ${fx(c.odds_cv_brier, 3)} (base ${fx(c.odds_base_cv_brier, 3)}) · WF AUC ${fx(c.odds_wf_auc, 3)}`]]))
    }</section>`;

    const pills = [['all', `All (${a.board_count})`], ['watchlist', `Watchlist (${a.watchlist_count})`], ['early_lt50', `Early &lt;$50M (${a.early_below_floor_count})`], ['strong', 'STRONG FARM'], ['momentum', '7d &gt;10%']].map(([k, l]) => btn('data-scope', k, l, S.scope === k, 'pill')).join('');
    const tb = dv('tb', dv('fld', `<label for="f-q">Search</label><input id="f-q" type="search" placeholder="Search..." value="${esc(S.q)}">`) + dv('fld', `<label>Scope</label>${dv('pills', pills)}`) + dv('fld', `<label for="f-cat">Category</label><select id="f-cat">${opt(cats, S.category, 'All')}</select>`) + dv('fld', `<label for="f-chain">Chain</label><select id="f-chain">${opt(chs, S.chain, 'All')}</select>`) + sp('tcnt', `<b>${filt.length}</b> rows`));
    const bnr = S.scope === 'early_lt50' ? dv('bnr', `<div><b>Early (&lt;$50M TVL):</b> ${filt.length} clean pre-token sorted by ${esc(S.sort === 'per_hr' ? 'Net $/hr' : S.sort)}. Bridges, LSTs &amp; CEXs set aside.</div>${sp('', 'Click row for plan')}`) : S.scope === 'strong' ? dv('bnr', `<div><b>STRONG FARM (&gt;=$40/hr):</b> ${filt.length} protocols clearing costs.</div>${sp('', 'Net EV')}`) : '';

    const ths = [['implied', 'Rank'], [0, 'Protocol &amp; Lane'], ['tvl', 'TVL', 1], ['growth', '7d', 1], ['cond_fdv', 'Cond. FDV', 1], ['prob', 'Odds', 1], ['implied', 'Expected Value', 1], ['per_hr', 'Net EV Verdict'], [0, 'Action / Budget']].map(([k, l, rt]) =>
      k ? `<th${rt ? ' class="right"' : ''}><button type="button" class="${S.sort === k ? 'active' : ''}" data-sort="${k}">${l}${S.sort === k ? (S.dir < 0 ? ' &#9662;' : ' &#9652;') : ''}</button></th>` : `<th>${l}</th>`).join('');

    const body = !slice.length ? dv('empty', '<h3>No matching protocol</h3><button type="button" class="rbtn" id="reset-filters">Reset filters</button>')
      : tbl(ths, slice.map(r => {
        const f = r.farm, ch = (r.chains || []).slice(0, 2).join(', ') + (r.chains && r.chains.length > 2 ? ` +${r.chains.length - 2}` : '');
        return tr([
          [`<b>#${r.rank}</b>`, 'num'],
          dv('pcell', dv('ptop', sp('pname', esc(r.name)) + lBd(r.lane)) + sp('psub', `${esc(r.category || 'Other')} · ${esc(ch || 'Multi')} · ${ageS(r.age_days)}`)),
          `>${usd(r.tvl_usd)}`,
          [pct(r.change_7d), r.change_7d == null ? '' : r.change_7d >= 0 ? 'pos' : 'neg', 1],
          `>${usd(r.cond_fdv_usd)}`,
          [`${round(r.launch_prob * 100)}%`, r.launch_prob >= 0.65 ? 'pos' : '', 1],
          `><b>${usd(r.implied_value_usd)}</b>${sp('rsub', `${usd(r.bear_value_usd)}–${usd(r.bull_value_usd)}`)}`,
          vBd(f.verdict) + sp(`rsub ${f.net_ev_usd > 0 ? 'pos' : 'neg'}`, `${usd(f.net_ev_usd)} (${f.net_per_hr >= 0 ? `+$${fx(f.net_per_hr, 0)}` : `-$${fx(abs(f.net_per_hr), 0)}`}/hr)`),
          [`<b>${esc(f.action_label)}</b> · ${usd(f.rec_capital_usd)}${sp('rsub', `${esc(f.exec_chain)} · $${fx(f.total_gas_usd)} · ${f.time_total_min}m/${f.hold_days}d`)}`, 'fcell']
        ], ` data-slug="${esc(r.slug)}" class="${S.selected === r.slug ? 'selected' : ''}" tabindex="0"`);
      }).join('')) + pager(filt.length, ps, S.page);

    return `${kpis}${charts}${tb}${bnr}<section class="tpnl">${dv('tcap', sp('', 'Records no token (not proof none exists) · EV = Cond. FDV × Odds') + sp('', `Sorted by ${esc(S.sort)}`))}${body}</section>`;
  }

  function renderLane(mode) {
    const list = mode === 'live' ? (D.live_lane || []) : (D.excluded_lane || []), ps = 15, pgs = max(1, ceil(list.length / ps));
    if (S.page > pgs) S.page = 1;
    const slice = S.showAll ? list : list.slice((S.page - 1) * ps, S.page * ps), off = S.showAll ? 0 : (S.page - 1) * ps, live = mode === 'live';
    const hd = hdR(live ? ['#', 'Protocol', '>TVL', '>MCap', '>MCap/TVL', '>7d'] : ['#', 'Protocol', 'Category', '>TVL', 'Reason']);
    return `<section class="tpnl mt8">${dv('tcap', sp('', live ? `<b>Lane 3 — Live Peers (${D.audit.live_token_count}):</b> ${D.calibration.peer_count} symbol-summed DeFi peers train Model A.` : `<b>Lane 4 — Set Aside (${D.audit.excluded_set_aside_count}):</b> Bridges, LSTs, CEXs, versioned &amp; siblings.`) + sp('', live ? '0 overlap' : 'All audited'))}${
      tbl(hd, slice.map((x, i) => tr(live
        ? [[off + i + 1, 'num'], `<b>${esc(x.name)}</b> ${bd('bu', esc(x.symbol || 'TKN'))}${sp('psub', ` · ${esc(x.category || 'Other')}`)}`, `>${usd(x.tvl_usd)}`, `>${usd(x.mcap_usd)}`, `>${x.mcap_tvl_ratio != null ? `${fx(x.mcap_tvl_ratio, 3)}x` : 'n/a'}`, [pct(x.change_7d), x.change_7d != null && x.change_7d >= 0 ? 'pos' : 'neg', 1]]
        : [[off + i + 1, 'num'], `<b>${esc(x.name)}</b>${sp('psub', ` (${esc(x.slug)})`)}`, esc(x.category || 'Other'), `>${usd(x.tvl_usd)}`, bd('bk', esc(x.reason))]
      )).join(''))}${pager(list.length, ps, S.page)}</section>`;
  }

  function renderModelAudit() {
    const c = D.calibration, a = D.audit, gC = s => (s === 'KEPT' ? 'bs' : s === 'CONTROL' ? 'bl' : 'bp');
    const scH = [
      ['LOO Blind Miss', `${fx(c.val_cv_med_miss)}x`, `Starter: ${fx(c.starter_cv_med_miss)}x (${fx(c.val_loo_2x_pct, 1)}% 2x)`],
      ['Walk-Fwd Miss', `${fx(c.val_wf_med_miss)}x`, `Starter: ${fx(c.starter_wf_med_miss)}x`],
      ['Odds 5F Brier/AUC', `${fx(c.odds_cv_brier, 3)}/${fx(c.odds_cv_auc)}`, `Base: ${fx(c.odds_base_cv_brier, 3)}`],
      ['Odds WF Brier/AUC', `${fx(c.odds_wf_brier, 3)}/${fx(c.odds_wf_auc)}`, `Base: ${fx(c.odds_base_wf_brier, 3)}`]
    ].map(([l, v, sub]) => dv('sbox2', `${sp('', l)}<b class="pos">${v}</b>${sp('rsub', sub)}`)).join('');
    const bars = [
      ['Lane 1: Watchlist (&gt;=$50M)', a.watchlist_count, '#0F766E'],
      [`Lane 2: Early (${a.early_above_floor_count} sub + ${a.early_below_floor_count} &lt;$50M)`, a.early_clean_count, '#D97706'],
      ['Lane 3: Live Token Peers', a.live_token_count, '#1D4ED8'],
      ['Lane 4: Set Aside (Bridge/LST/CEX)', a.excluded_set_aside_count, '#6B7280']
    ].map(([l, n, col]) => dv('abar', `${sp('', l)}${dv('atrk', `<div class="afill" style="width:${max(2, round((n / a.total_protocols) * 100))}%;background:${col}"></div>`)}<b class="num right">${n}</b>`)).join('');

    return `<section class="agrid">${
      card('Double Held-Out Scorecard', `${c.peer_count} DeFi peers · ${c.clean_universe_count} odds`, `${dv('sgrid', scH)}${dv('mt6', tbl(hdR(['Model A Ablation (Symbol-Summed)', '>LOO', '>5F Gm', '>WF', 'Gate', 'Reason']), c.value_ablation.map(r => tr([`<b>${esc(r.term)}</b>`, `>${fx(r.cv_med_miss, 3)}x`, `>${fx(r.cv_gmean_miss, 3)}x`, `>${fx(r.wf_med_miss, 3)}x`, bd(gC(r.status), r.status), [esc(r.note), 'psub']])).join('')))}`) +
      card('Blind LOO-CV Actual vs Predicted MCap', `${c.peer_count} clean DeFi peers (symbol-summed TVL)`, peerScatter(c))
    }</section><section class="agrid">${
      card('Model B Launch Odds Ablation', `clean n=${c.clean_universe_count} (${c.tokened_clean_count} TGE / ${c.pre_token_clean_count} pre)`, tbl(hdR(['Model B Term', '>5F Brier', '>5F AUC', '>WF Brier', '>WF AUC', 'Gate']), c.odds_ablation.map(r => tr([`<b>${esc(r.term)}</b>`, `>${fx(r.cv_brier, 4)}`, `>${fx(r.cv_auc, 3)}`, `>${fx(r.wf_brier, 4)}`, `>${fx(r.wf_auc, 3)}`, bd(gC(r.status), r.status)])).join(''))) +
      card(`${a.total_protocols}-Protocol 4-Lane Disjoint Ledger`, `${a.total_protocols} = ${a.watchlist_count} + ${a.early_clean_count} + ${a.live_token_count} + ${a.excluded_set_aside_count}`, `${dv('abars', bars)}${dv('mt6', tbl(hdR(['Set-Aside Audit', 'Category', '>TVL', 'Reason']), (D.excluded_lane || []).slice(0, 6).map(e => tr([`<b>${esc(e.name)}</b>`, esc(e.category || 'Other'), `>${usd(e.tvl_usd)}`, bd('bk', esc(e.reason))])).join('')))}`)
    }</section>`;
  }

  function renderDrawer() {
    const row = S.selected ? D.rows.find(r => r.slug === S.selected) : null;
    if (!row) return '<div class="bdrop" id="backdrop" hidden></div>';
    const rec = E.recomputeRow(row, D.calibration, D.floor_usd), ev = E.computeNetFarmVerdict(row, row.airdrop_pool_usd, row.age_days, S.roiCap);
    const steps = E.buildChronologicalFarmPlan(row, row.farm), nc = ev.net_ev_usd > 0 ? 'pos' : 'neg';
    const s1 = v => `${v < 0 ? '-$' : '+$'}${fx(abs(v), 1)}`;
    const bands = [['Model A: Cond. FDV', usd(row.cond_fdv_usd), ''], ['Model B: Launch Odds', `${fx(row.launch_prob * 100, 1)}%`, ''], ['Expected Value (A × B)', `${usd(row.implied_value_usd)} <small>(${usd(row.bear_value_usd)}–${usd(row.bull_value_usd)})</small>`, 'base']].map(([l, v, b]) => dv(`bbox ${b}`, `${sp('', l)}<b class="${b ? 'pos' : ''}">${v}</b>`)).join('');
    const wfH = [[`Cond. FDV | TVL=${usd(row.tvl_usd)}`, usd(row.cond_fdv_usd)], [`Launch Odds (Age ${ageS(row.age_days)}, Cat, Flow)`, `${fx(row.launch_prob * 100, 1)}%`], ['Expected Value (Cond × Odds)', usd(row.implied_value_usd)], [`Airdrop Pool (${round(row.model.airdrop_pct * 100)}% · $${row.yield_per_10k_usd}/$10k)`, usd(row.airdrop_pool_usd)]].map(([l, v]) => dv('wfr', `${sp('', l)}<b>${v}</b>`)).join('');
    const rmH = [['Gross Airdrop', `$${fx(ev.gross_ev_usd, 1)}`, ''], [`Gas (${ev.hold_days}d)`, `-$${fx(ev.total_gas_usd)}`, ''], [`Net Spread (${ev.opp_apr_pct}%)`, `-$${fx(ev.opp_cost_usd)}`, ''], ['Net Profit', s1(ev.net_ev_usd), nc], ['Net Hourly', `${s1(ev.net_per_hr)}/hr`, nc]].map(([l, v, c]) => `<div>${sp('', l)}<b class="${c}">${v}</b></div>`).join('');

    return `<div class="bdrop" id="backdrop"><aside class="drw" role="dialog" aria-modal="true" aria-labelledby="d-title">${
      dv('dhd', `<div>${dv('ptop', sp('bsub', `RANK #${row.rank} OF ${D.audit.board_count}`) + lBd(row.lane) + vBd(ev.verdict))}<h2 id="d-title">${esc(row.name)}</h2><p class="psub">${esc(row.category || 'Other')} · ${esc((row.chains || []).slice(0, 6).join(', '))} · Records no token in DefiLlama</p></div><button type="button" class="cbtn" id="close-drawer">Close (Esc)</button>`) +
      dv('bgrid', bands) +
      dv('dcols', `${dv('dsec mt0', `<h3>Two-Model Waterfall</h3>${wfH}${dv('pnote', `RADAR_ENGINE.recomputeRow(): ${usd(rec.ev)}${rec.ev === row.implied_value_usd ? ' (exact parity)' : ' (mismatch)'}`)}`)}${dv('dsec mt0', `<h3>Nearest Peers (Blind LOO-CV)</h3>${tbl(hdR(['Peer', '>TVL', '>Actual', '>Blind', '>Miss']), (row.peer_comps || []).map(pc => tr([`<b>${esc(pc.name)}</b> ${bd('bk', esc(pc.symbol || 'TKN'))}`, `>${usd(pc.tvl_usd)}`, `>${usd(pc.mcap_usd)}`, `>${usd(pc.blind_pred_mcap)}`, [`${fx(pc.miss_factor)}x`, pc.miss_factor <= 2 ? 'pos' : '', 1]])).join(''), 'ctbl')}`)}`) +
      dv('rbox', dv('rctrl', `<label for="roi-input"><b>Net Farm EV</b> on <b>${esc(ev.exec_chain)}</b> (${ev.hold_days}d · ${ev.time_total_min}m · ${ev.opp_apr_pct}% spread):</label><input id="roi-input" type="number" min="100" max="500000" step="500" value="${ev.rec_capital_usd}">`) + dv('rmet', rmH)) +
      `<section class="dsec"><h3>Costed Farm Plan (9 Steps)</h3>${tbl(hdR(['Day', 'Concrete DeFi Action', '>Cap', '>Gas', '>Time', '>Tx']), steps.map(txt => { const [dy, ac, ...rs] = txt.split(' | '); return tr([[esc(dy), 'pday'], esc(ac), ...rs.map(x => `>${esc(x.replace(/^[A-Za-z]+: /, ''))}`)]); }).join(''), 'ptbl')}</section>`
    }</aside></div>`;
  }

  function render() {
    const a = D.audit, c = D.calibration, chk = E.runIntegrityAudit(D), onE = S.view === 'board' && S.scope === 'early_lt50';
    const navs = [['board', `Radar Board (${a.board_count})`, S.view === 'board' && !onE], ['early', `Early &lt;$50M (${a.early_below_floor_count})`, onE], ['live', `Live Peers (${a.live_token_count})`, S.view === 'live'], ['excluded', `Set Aside (${a.excluded_set_aside_count})`, S.view === 'excluded'], ['model', 'Model &amp; Ablation', S.view === 'model']].map(([k, l, on]) => btn('data-nav', k, l, on)).join('');
    const hdr = `<header class="hdr">${dv('brd', dv('bmark', 'TR') + dv('', dv('btitle', 'Token Launch Radar') + dv('bsub', `Empirical Value × Launch Odds · ${esc(D.model_version)}`))) }<div class="tabs" role="tablist">${navs}</div>${dv('meta', sp('mpill', `As of ${esc(D.as_of)}`) + sp('mpill', `Offline · ${a.total_protocols} protocols`))}</header>`;
    const bar = dv(`ibar${chk.ok ? '' : ' fail'}`, sp('', `<b>${chk.ok ? 'SELF-CHECK PASS' : 'SELF-CHECK FAIL'}</b> · ${chk.watchCount}/${a.watchlist_count} Watch · ${chk.sum}/${a.total_protocols} Disjoint (${a.watchlist_count}W+${a.early_clean_count}E+${a.live_token_count}L+${a.excluded_set_aside_count}X, ${chk.overlap} Ov) · ${chk.mismatches}/${D.rows.length} Parity · Mono ${chk.monoOk ? 'PASS' : 'FAIL'}`) + sp('', `LOO ${fx(c.val_cv_med_miss)}x / WF ${fx(c.val_wf_med_miss)}x vs Starter ${fx(c.starter_cv_med_miss)}x`));
    const body = S.view === 'model' ? renderModelAudit() : S.view === 'live' || S.view === 'excluded' ? renderLane(S.view) : renderBoard();
    root.innerHTML = dv('sh', `${hdr}${bar}${body}<footer class="fnote">${sp('', `Source: ${esc(D.source)}`)}${sp('', 'Single-source engine.js · Blind LOO & WF audited')}</footer>`) + renderDrawer();
    root.setAttribute('aria-busy', 'false');
  }

  root.addEventListener('click', e => {
    const t = e.target;
    if (t.id === 'backdrop' || t.id === 'close-drawer') { S.selected = null; render(); return; }
    if (t.id === 'reset-filters') { S.q = ''; S.category = 'all'; S.chain = 'all'; S.scope = 'all'; S.page = 1; render(); return; }
    const el = t.closest('[data-nav],[data-scope],[data-sort],[data-page],[data-toggle-all],[data-slug]');
    if (!el) return;
    const ds = el.dataset;
    if (ds.nav) { S.page = 1; S.showAll = false; if (ds.nav === 'early') { S.view = 'board'; S.scope = 'early_lt50'; S.sort = 'per_hr'; S.dir = -1; } else if (ds.nav === 'board') { S.view = 'board'; if (S.scope === 'early_lt50') S.scope = 'all'; } else S.view = ds.nav; }
    else if (ds.scope) { S.scope = ds.scope; S.page = 1; }
    else if (ds.sort) { S.dir = S.sort === ds.sort ? -S.dir : -1; S.sort = ds.sort; S.page = 1; }
    else if (ds.page) S.page = max(1, parseInt(ds.page, 10) || 1);
    else if (ds.toggleAll) { S.showAll = !S.showAll; S.page = 1; }
    else if (ds.slug) { S.selected = ds.slug; S.roiCap = null; }
    render();
  });
  root.addEventListener('input', e => {
    const t = e.target, id = t.id;
    if (id === 'f-q') { const p = t.selectionStart; S.q = t.value; S.page = 1; render(); const n = document.getElementById(id); if (n) { n.focus(); if (p != null) n.setSelectionRange(p, p); } }
    else if (id === 'roi-input') { const v = Number(t.value); if (isFinite(v) && v > 0) { S.roiCap = v; render(); document.getElementById(id)?.focus(); } }
  });
  root.addEventListener('change', e => { if (e.target.id === 'f-cat') { S.category = e.target.value; S.page = 1; render(); } else if (e.target.id === 'f-chain') { S.chain = e.target.value; S.page = 1; render(); } });
  root.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { const trEl = e.target.closest('tbody tr[data-slug]'); if (trEl) { e.preventDefault(); S.selected = trEl.dataset.slug; S.roiCap = null; render(); } } });
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && S.selected) { S.selected = null; render(); } });
  parseRoute();
  render();
})();
