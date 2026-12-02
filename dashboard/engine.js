(root => {
  'use strict';

  const { abs, log, exp, max, min, round, tanh, LN2 } = Math;
  const MODEL_VERSION = 'radar-dual-v4', UNK_AGE = 540, GRW_S = 50, K = 6, PEN = 1.5;
  const BR_LST = new Set(['Bridge', 'Canonical Bridge', 'Cross Chain Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);
  const isNonDefi = k => k === 'CEX' || BR_LST.has(k);
  const YIELD_C = new Set(['Lending', 'Risk Curators', 'Yield', 'Yield Aggregator', 'RWA', 'Basis Trading', 'CDP', 'CDP Manager', 'Onchain Capital Allocator', 'Restaking', 'Staking Pool', 'Leveraged Farming', 'Reserve Currency', 'Stablecoin Wrapper', 'Anchor BTC', 'Farm', 'CeDeFi']);
  const EXCH = ['binance', 'coinbase', 'bybit', 'kraken', 'bitget', 'okx', 'bitfinex', 'gemini'];
  const SIBS = new Set(['solv-strategies', 'gmx-solana', 'kava-mint', 'manta-cedefi', 'metalx-swap', 'flying-tulip-ftusd']);
  const U_FEE = new Set(['Solana', 'Sui', 'Aptos', 'Sei', 'Stellar', 'Algorand', 'Noble', 'Tron', 'Ripple', 'Hyperliquid L1', 'TON']);
  const H_FEE = new Set(['Ethereum', 'Bitcoin']);

  const PB = {
    lend: ['Supply USDC on {n}; borrow 25% LTV', 'Repay 10% & re-borrow for activity', 'Check HF (>=2.0) & util (<90%)', 'Claim yield or rotate 15% pool', 'Top up collateral or switch leg'],
    dex: ["Add 0.5% LP in {n}'s top pool + 2 swaps", 'Route 3 organic swaps ($100+) on {n}', 'Check IL & fee APR; tighten range', 'Collect LP fees & run 2 swaps on {n}', 'Rebalance LP around spot price'],
    deriv: ['Deposit margin on {n}; post maker', 'Run 3-5 delta-neutral legs ($1k+ wk)', 'Check margin (>=25%) & funding skew', 'Rotate hedge pair on {n} for breadth', 'Hold weekly maker flow, zero dir risk'],
    curator: ["Deposit USDC in {n}'s top vault", 'Verify share accrual & points on {n}', 'Check vault weights & util (<90%)', 'Rotate 15% into 2nd {n} vault', 'Rebalance {n} vaults if TVL spikes'],
    rwa: ["Mint/buy {n}'s yield RWA/stable", 'Route {n} receipt into money market', 'Check reserve proof & peg (<0.3%)', 'Compound yield into {n} position', 'Check exit liquidity pre-epoch close'],
    pred: ['Place 4 liquid tickets ($50-$150) on {n}', 'Settle resolved & enter 3 weekly', 'Check prob risk; skip thin books', 'Post mid-price limit liquidity on {n}', 'Hold steady weekly resolved volume'],
    core: ["Deploy capital in {n}'s core pool", 'Claim/compound wk-1 yield on {n}', 'Check 7d TVL retention (>65%)', 'Run 1 qualifying rebalance on {n}', 'Roll maturing {n} epoch shares']
  };

  const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rnd = (v, d) => { const m = 10 ** d; return round(v * m) / m; };
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const sum = a => a.reduce((s, x) => s + x, 0);
  const dot = (w, x) => w.reduce((s, v, i) => s + v * x[i], 0);
  const sigm = z => 1 / (1 + exp(-cl(z, -20, 20)));
  const qnt = (a, q) => {
    const s = a.slice().sort((x, y) => x - y), p = (s.length - 1) * cl(q, 0, 1), l = Math.floor(p), h = Math.ceil(p);
    return l === h ? s[l] : s[l] + (s[h] - s[l]) * (p - l);
  };
  const ageD = (aO, dt) => {
    if (!dt) return null;
    const a = Date.parse(aO), b = Date.parse(dt);
    return Number.isFinite(a) && Number.isFinite(b) ? max(1, round((a - b) / 86400000)) : null;
  };
  const noise = s => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return ((h >>> 0) % 2001) / 1000 - 1;
  };
  const hasTok = p => p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null;
  const isVer = n => /\s(?:V\d+|v\d+|\d+\.\d+)$/.test(n);
  const isWrap = n => /\b(?:wrapped|staked|staking)\b/i.test(n);
  const isEx = n => EXCH.some(e => n.toLowerCase().startsWith(e));
  const catOf = p => p.category || 'Uncategorized';
  const catCnt = rows => {
    const m = new Map();
    rows.forEach(p => { const c = catOf(p), v = m.get(c) || [0, 0]; v[hasTok(p) ? 1 : 0]++; m.set(c, v); });
    return m;
  };

  const solve = (A, b) => {
    const n = b.length, M = A.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < n; c++) {
      let piv = c;
      for (let r = c + 1; r < n; r++) if (abs(M[r][c]) > abs(M[piv][c])) piv = r;
      [M[c], M[piv]] = [M[piv], M[c]];
      const d = abs(M[c][c]) < 1e-12 ? 1e-12 : M[c][c];
      for (let k = c; k <= n; k++) M[c][k] /= d;
      for (let r = 0; r < n; r++) if (r !== c && abs(M[r][c]) > 1e-12) {
        const f = M[r][c];
        for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
      }
    }
    return M.map(r => r[n]);
  };

  const wlsSys = (X, pen, step) => {
    const d = X[0].length, A = pen.map((v, j) => { const r = new Array(d).fill(0); r[j] = v; return r; }), v = new Array(d).fill(0);
    for (let i = 0; i < X.length; i++) {
      const [wt, rhs] = step(X[i], i);
      for (let j = 0; j < d; j++) { v[j] += rhs * X[i][j]; for (let k = 0; k < d; k++) A[j][k] += wt * X[i][j] * X[i][k]; }
    }
    return [A, v];
  };

  const fitHuber = (X, y, pen) => {
    let w = new Array(X[0].length).fill(0);
    for (let it = 0; it < 20; it++) {
      const [A, b] = wlsSys(X, pen, (xi, i) => {
        const wt = it === 0 ? 1 : min(1, 1.35 / max(1e-6, abs(dot(w, xi) - y[i])));
        return [wt, wt * y[i]];
      });
      w = solve(A, b);
    }
    return w;
  };

  const fitLogit = (X, y, pen) => {
    const d = X[0].length, w = new Array(d).fill(0);
    for (let it = 0; it < 22; it++) {
      const [H, g] = wlsSys(X, pen, (xi, i) => { const pr = sigm(dot(w, xi)); return [max(1e-4, pr * (1 - pr)), pr - y[i]]; });
      for (let j = 0; j < d; j++) g[j] += pen[j] * w[j];
      const st = solve(H, g);
      for (let j = 0; j < d; j++) w[j] -= st[j];
    }
    return w;
  };

  const FEATS = [
    ['age', (p, s) => log(1 + (ageD(s.as_of, p.listed_at) ?? UNK_AGE) / 365)],
    ['cat', (p, _s, cM) => (cM && cM.get(p.category || 'Uncategorized')) || 0],
    ['tvl', (p, s, _c, tk) => log(p[tk] / s.floor_usd)],
    ['growth', p => tanh((p.change_7d || 0) / GRW_S)],
    ['chains', p => log(max(1, p.chains.length))],
    ['noise', p => noise(p.slug)]
  ];
  const feat = (snap, rows, t, tk, cM) => {
    const active = FEATS.filter(f => t.includes(f[0]));
    return rows.map(p => [1, ...active.map(f => f[1](p, snap, cM, tk))]);
  };
  const wfSplit = (list, frac) => {
    const d = list.filter(p => p.listed_at !== null).sort((a, b) => cmp(a.listed_at, b.listed_at) || cmp(a.slug, b.slug)), c = Math.floor(d.length * frac);
    return { tr: d.slice(0, c), te: d.slice(c) };
  };
  const folds5 = (list, run) => { for (let f = 0; f < 5; f++) run(list.filter((_, i) => i % 5 !== f), list.filter((_, i) => i % 5 === f)); };

  // Disjoint 4-lane partition across all snapshot protocols
  function classifySnapshotProtocols(snap) {
    const wSet = new Set(snap.watchlist), rows = snap.protocols.slice().sort((a, b) => cmp(a.slug, b.slug));
    const wl = [], ec = [], live = [], exL = [], odds = [], c = { cex: 0, bridge_or_lst: 0, versioned: 0, wrapped_staked_or_exch: 0, tokened_sibling: 0 };
    let hi = 0, lo = 0;
    const ex = (p, r) => { c[r]++; exL.push({ protocol: p, reason: r }); };
    rows.forEach(p => {
      const k = p.category || '';
      if (wSet.has(p.slug)) { wl.push(p); odds.push(p); }
      else if (hasTok(p)) { live.push(p); if (!isNonDefi(k) && !isVer(p.name) && !isWrap(p.name) && !isEx(p.name)) odds.push(p); }
      else if (k === 'CEX') ex(p, 'cex');
      else if (BR_LST.has(k)) ex(p, 'bridge_or_lst');
      else if (isVer(p.name)) ex(p, 'versioned');
      else if (isWrap(p.name) || isEx(p.name)) ex(p, 'wrapped_staked_or_exch');
      else if (SIBS.has(p.slug)) ex(p, 'tokened_sibling');
      else { ec.push(p); odds.push(p); if (p.tvl_usd >= snap.floor_usd) hi++; else lo++; }
    });
    return {
      watchlist: wl, earlyClean: ec, liveToken: live, excludedSetAside: exL, cleanForOdds: odds,
      audit: { total_protocols: rows.length, board_count: wl.length + ec.length, watchlist_count: wl.length, early_clean_count: ec.length, early_above_floor_count: hi, early_below_floor_count: lo, live_token_count: live.length, excluded_set_aside_count: exL.length, ...c }
    };
  }

  // Exclude CEX/Bridge/LST from peers and sum multi-version shared-symbol TVL
  function aggregatePeerTvlBySymbol(protocols) {
    const byS = new Map(), out = [];
    protocols.forEach(p => { if (p.symbol && !isNonDefi(p.category || '')) { const k = p.symbol.toUpperCase(); if (!byS.has(k)) byS.set(k, []); byS.get(k).push(p); } });
    protocols.forEach(r => {
      if (!(r.mcap_usd > 0 && r.tvl_usd > 0) || isNonDefi(r.category || '')) return;
      let agg = r.tvl_usd;
      if (r.symbol) {
        const g = byS.get(r.symbol.toUpperCase()) || [r], nP = g.filter(x => x.mcap_usd > 0).length;
        const st = r.slug.split('-')[0].slice(0, 4), w0 = r.name.split(' ')[0].toLowerCase();
        agg = sum(g.filter(x => x.slug === r.slug || (nP === 1 && (x.slug.startsWith(st) || x.name.toLowerCase().startsWith(w0)))).map(x => x.tvl_usd));
      }
      out.push({ ...r, agg_tvl_usd: agg });
    });
    return out.sort((a, b) => cmp(a.slug, b.slug));
  }

  // Model A: E[FDV | token] tested across LOO CV, 5-Fold GMean, Walk-Forward, and Placebo
  function fitDoubleHeldOutValueModel(snap, peers) {
    const fitSub = (tr, t, uC) => {
      const X = feat(snap, tr, t, 'agg_tvl_usd'), y = tr.map(p => log(p.mcap_usd));
      const w = fitHuber(X, y, X[0].map((_, j) => (j ? PEN : 0))), cA = new Map();
      if (uC) {
        const rm = new Map();
        tr.forEach((p, i) => { const c = p.category || 'Other'; if (!rm.has(c)) rm.set(c, []); rm.get(c).push(y[i] - dot(w, X[i])); });
        rm.forEach((a, c) => cA.set(c, sum(a) / (a.length + K)));
      }
      return { w, cA };
    };
    const prd = (m, p, t) => { const pr = dot(m.w, feat(snap, [p], t, 'agg_tvl_usd')[0]) + (m.cA.get(p.category || 'Other') || 0); return { pr, err: abs(pr - log(p.mcap_usd)) }; };
    const wfS = wfSplit(peers, 0.65);
    const ev = (t, uC) => {
      const loo = [], cv5 = [], blind = new Map();
      peers.forEach((p, i) => { const r = prd(fitSub(peers.filter((_, j) => j !== i), t, uC), p, t); loo.push(r.err); blind.set(p.slug, round(exp(r.pr))); });
      folds5(peers, (tr, te) => { const m = fitSub(tr, t, uC); te.forEach(p => cv5.push(prd(m, p, t).err)); });
      const mW = fitSub(wfS.tr, t, uC), wf = wfS.te.map(p => prd(mW, p, t).err);
      return { cvMed: rnd(exp(qnt(loo, 0.5)), 3), cvGm: rnd(exp(sum(cv5) / cv5.length), 3), l2x: rnd((loo.filter(e => e <= LN2).length / loo.length) * 100, 1), wfMed: rnd(exp(qnt(wf, 0.5)), 3), wfGm: rnd(exp(sum(wf) / wf.length), 3), blind };
    };
    const specs = [
      ['Intercept (Pivot)', [], 0], ['+ ln(TVL / $50M)', ['tvl'], 0], ['+ Category EB', ['tvl'], 1],
      ['+ 7d Flow tanh', ['tvl', 'growth'], 0], ['+ Age ln(1+AgeY)', ['tvl', 'age'], 0],
      ['+ ln(Chains)', ['tvl', 'chains'], 0], ['Placebo Noise', ['tvl', 'noise'], 0]
    ];
    const res = specs.map(([, t, uC]) => ev(t, uC)), [m0, mT] = res, mN = res[6];
    const ok = (c, b) => c.cvMed < b.cvMed && c.cvGm < b.cvGm && c.wfMed < b.wfMed && c.wfGm < b.wfGm && c.cvGm < mN.cvGm;
    const kT = ok(mT, m0), fin = kT ? mT : m0, full = fitSub(peers, kT ? ['tvl'] : [], 0);
    const b0 = rnd(full.w[0], 6), bT = rnd(kT ? full.w[1] : 0, 6);
    const resid = peers.map(p => log(p.mcap_usd) - (b0 + bT * log(p.agg_tvl_usd / snap.floor_usd)));
    const stE = p => abs(log(max(1, p.agg_tvl_usd * 0.25 * (1 + cl(p.change_7d || 0, -60, 120) / 200) * (0.6 + min(ageD(snap.as_of, p.listed_at) ?? UNK_AGE, 1095) / 1095 * 0.4))) - log(p.mcap_usd));
    const note = (m, b) => ok(m, b) ? 'Passes gates' : (m.cvMed >= b.cvMed && m.cvGm >= b.cvGm ? 'Fails LOO & 5F' : m.cvMed >= b.cvMed ? 'Fails LOO' : m.cvGm >= b.cvGm ? 'Fails 5F' : 'Fails WF');
    return {
      halfSpread: rnd(cl((qnt(resid, 0.75) - qnt(resid, 0.25)) / 2, 0.45, 0.90), 4),
      blind: fin.blind,
      cal: {
        val_intercept: b0, val_beta_tvl: bT, val_cv_med_miss: fin.cvMed, val_loo_2x_pct: fin.l2x, val_wf_med_miss: fin.wfMed,
        starter_cv_med_miss: rnd(exp(qnt(peers.map(stE), 0.5)), 3), starter_wf_med_miss: rnd(exp(qnt(wfS.te.map(stE), 0.5)), 3),
        value_ablation: specs.map(([term], i) => {
          const m = res[i], b = i === 1 ? m0 : mT;
          return { term, cv_med_miss: m.cvMed, cv_gmean_miss: m.cvGm, wf_med_miss: m.wfMed, status: i === 0 ? 'KEPT' : i === 6 ? 'CONTROL' : (ok(m, b) ? 'KEPT' : 'DROPPED'), note: i === 0 ? 'Baseline' : i === 6 ? 'Neg. control' : note(m, b) };
        })
      }
    };
  }

  const auc = (y, p) => {
    let c = 0, t = 0;
    for (let i = 0; i < y.length; i++) if (y[i] === 1) for (let j = 0; j < y.length; j++) if (y[j] === 0) { t++; c += p[i] > p[j] ? 1 : p[i] === p[j] ? 0.5 : 0; }
    return t ? rnd(c / t, 3) : 0.5;
  };
  const brier = (y, p) => rnd(sum(y.map((yi, i) => (cl(p[i], 0.005, 0.995) - yi) ** 2)) / max(1, y.length), 4);

  // Model B: P(has_token) logistic ridge tested across 5-Fold CV & Walk-Forward
  function fitDoubleHeldOutOddsModel(snap, cleanU, preR) {
    const hasT = p => (hasTok(p) ? 1 : 0), wfS = wfSplit(cleanU, 0.70);
    const fitSub = (tr, t) => {
      const y = tr.map(hasT), pb = cl(sum(y) / max(1, y.length), 0.05, 0.95), bLO = log(pb / (1 - pb)), catM = new Map();
      if (t.includes('cat')) catCnt(tr).forEach((v, c) => { const pp = (v[1] + K * pb) / (v[0] + v[1] + K); catM.set(c, log(pp / (1 - pp)) - bLO); });
      const X = feat(snap, tr, t, 'tvl_usd', catM), w = fitLogit(X, y, X[0].map((_, j) => (j ? 2 : 0)));
      return { w, catMap: catM, pBase: pb, pred: rows => feat(snap, rows, t, 'tvl_usd', catM).map(xi => sigm(dot(w, xi))) };
    };
    const ev = t => {
      const cy = [], cp = [];
      folds5(cleanU, (tr, te) => fitSub(tr, t).pred(te).forEach((pr, i) => { cy.push(hasT(te[i])); cp.push(pr); }));
      const wfP = fitSub(wfS.tr, t).pred(wfS.te), wfY = wfS.te.map(hasT);
      return { cvBrier: brier(cy, cp), cvAuc: auc(cy, cp), wfBrier: brier(wfY, wfP), wfAuc: auc(wfY, wfP) };
    };
    const cands = [['age', '+ Age ln(1+Y)'], ['cat', '+ Category EB'], ['tvl', '+ ln(TVL/$50M)'], ['growth', '+ 7d Flow tanh'], ['chains', '+ ln(Chains)']];
    const s0 = ev([]), kept = [], rM = {};
    let cur = s0, nKy = '', nR = null;
    const gN = () => { const ky = kept.join(','); if (ky !== nKy) { nKy = ky; nR = ev([...kept, 'noise']); } return nR; };
    cands.forEach(([k]) => {
      const nxt = ev([...kept, k]), nC = k === 'growth' || k === 'chains' ? gN() : null;
      rM[k] = nxt;
      if (nxt.cvBrier < cur.cvBrier && nxt.wfBrier < cur.wfBrier && (!nC || nxt.cvBrier < nC.cvBrier)) { kept.push(k); cur = nxt; }
    });
    const sNs = gN(), full = fitSub(cleanU, kept), cntA = catCnt(cleanU), bdC = new Map();
    preR.forEach(p => { const c = catOf(p); bdC.set(c, (bdC.get(c) || 0) + 1); });
    const catTbl = [...new Set([...cntA.keys(), ...bdC.keys()])].map(c => {
      const v = cntA.get(c) || [0, 0], pp = (v[1] + K * full.pBase) / (v[0] + v[1] + K);
      return { category: c, tokened_count: v[1], pre_token_count: bdC.get(c) || 0, eb_launch_odds_pct: rnd(pp * 100, 2) };
    }).sort((a, b) => b.pre_token_count - a.pre_token_count || b.tokened_count - a.tokened_count);
    const bOf = k => { const i = kept.indexOf(k); return rnd(i >= 0 ? full.w[i + 1] : 0, 6); };
    return {
      catMap: full.catMap,
      cal: {
        odds_intercept: rnd(full.w[0], 6), odds_beta_age: bOf('age'), odds_beta_cat: bOf('cat'), odds_beta_tvl: bOf('tvl'), odds_beta_growth: bOf('growth'),
        odds_shrink_k: K, odds_cv_brier: cur.cvBrier, odds_cv_auc: cur.cvAuc, odds_wf_brier: cur.wfBrier, odds_wf_auc: cur.wfAuc, odds_base_cv_brier: s0.cvBrier, odds_base_wf_brier: s0.wfBrier,
        category_odds: catTbl,
        odds_ablation: [['Base Rate', s0, 'KEPT'], ...cands.map(([k, l]) => [l, rM[k], kept.includes(k) ? 'KEPT' : 'DROPPED']), ['Placebo Noise', sNs, 'CONTROL']]
          .map(([term, m, status]) => ({ term, cv_brier: m.cvBrier, cv_auc: m.cvAuc, wf_brier: m.wfBrier, wf_auc: m.wfAuc, status }))
      }
    };
  }

  const airdropPct = cat => {
    const c = (cat || '').toLowerCase();
    return /derivative|prediction|dex|privacy|\bai\b/.test(c) ? 0.12 : /lend|cdp|yield|basis|farm|collateral|liquidity|options/.test(c) ? 0.09 : /rwa|curator|allocator|index|insurance|restaking/.test(c) ? 0.07 : 0.06;
  };

  function selectAuthenticGasProfile(chains) {
    if (!chains || !chains.length) return { execChain: 'Primary EVM', secondaryChain: null, gas30dUsd: 2.1, txGasUsd: 0.35, setupGasUsd: 0.7 };
    const p = chains[0], low = chains.slice(0, 3).find(c => !H_FEE.has(c)), execChain = (p === 'Ethereum' && low) ? low : p, secondaryChain = chains.find(c => c !== execChain) || null;
    const prof = U_FEE.has(execChain) ? { gas30dUsd: 0.25, txGasUsd: 0.03, setupGasUsd: 0.05 } : H_FEE.has(execChain) ? { gas30dUsd: 46, txGasUsd: 7.5, setupGasUsd: 16 } : { gas30dUsd: 2.1, txGasUsd: 0.35, setupGasUsd: 0.7 };
    return { execChain, secondaryChain, ...prof };
  }

  const PB_MAP = [[/lend|cdp|collateral/, 'lend', 'Supply+Borrow'], [/dex|liquidity/, 'dex', 'LP+Swaps'], [/derivative|basis/, 'deriv', 'Margin+Maker'], [/curator|allocator/, 'curator', 'Curated Vault'], [/rwa|stable/, 'rwa', 'Yield Mint'], [/prediction/, 'pred', 'Binary Markets']];
  const pbKey = cat => { const c = (cat || '').toLowerCase(), h = PB_MAP.find(r => r[0].test(c)); return h ? { k: h[1], a: h[2] } : { k: 'core', a: /yield|farm/.test(c) ? 'PT/YT Yield' : 'Core Pool' }; };

  // Yield-adjusted farm EV: 0.75% APR net spread on yield-bearing vaults; 2.5% APR drag on active LP/margin
  function computeNetFarmVerdict(p, poolUsd, age, capUsd) {
    const gas = selectAuthenticGasProfile(p.chains), pb = pbKey(p.category);
    const cap = capUsd || (p.farm ? p.farm.rec_capital_usd : (p.tvl_usd >= 5e8 ? 25000 : p.tvl_usd >= 1e8 ? 15000 : p.tvl_usd >= 5e7 ? 5000 : 2500));
    const hd = p.farm ? p.farm.hold_days : ((p.change_7d !== null && p.change_7d >= 15) || (age !== null && age < 180) ? 60 : (age === null || age < 540 ? 45 : 30));
    const tGas = rnd(gas.gas30dUsd * (hd / 30), 2), apr = YIELD_C.has(p.category || '') ? 0.0075 : 0.025, opp = rnd(cap * apr * (hd / 365), 2);
    const gross = rnd(poolUsd * (cap / max(1, p.tvl_usd)), 2), net = rnd(gross - tGas - opp, 2);
    const tm = p.farm ? p.farm.time_total_min : round(15 + (hd / 7) * 8 + 15), hr = rnd(net / (tm / 60), 2);
    return { action_label: pb.a, exec_chain: gas.execChain, rec_capital_usd: cap, hold_days: hd, total_gas_usd: tGas, opp_apr_pct: rnd(apr * 100, 2), opp_cost_usd: opp, gross_ev_usd: gross, net_ev_usd: net, time_total_min: tm, net_per_hr: hr, verdict: (net > 0 && hr >= 40) ? 'STRONG FARM' : (net > 0 ? 'SELECTIVE' : 'SKIP') };
  }

  function buildChronologicalFarmPlan(p, farm) {
    const gas = selectAuthenticGasProfile(p.chains), s = PB[pbKey(p.category).k].map(x => x.replace(/\{n\}/g, p.name));
    const cap = `$${farm.rec_capital_usd.toLocaleString('en-US')}`, gS = `$${gas.setupGasUsd.toFixed(2)}`, gT = `$${gas.txGasUsd.toFixed(2)}`;
    const d = farm.hold_days === 30 ? [0, 1, 5, 10, 15, 22, 27, 30] : farm.hold_days === 45 ? [0, 1, 7, 14, 21, 30, 38, 45] : [0, 1, 7, 14, 21, 30, 45, 60];
    const nl = farm.net_ev_usd >= 0 ? `+$${farm.net_ev_usd.toFixed(0)}` : `-$${abs(farm.net_ev_usd).toFixed(0)}`;
    const stp = (dy, ac, cp, gs, tm, txC) => { const l = `${dy} | ${ac} | Cap: ${cp} | Gas: ${gs} | Time: ${tm} | Tx: ${txC}`; return l.length <= 240 ? l : `${l.slice(0, 236)}...`; };
    return [
      stp(`Day ${d[0]}`, `Fund USDC & gas on ${gas.execChain}; verify caps`, '$0', '$0.00', '5m', 0),
      stp(`Day ${d[1]}`, s[0], cap, gS, '10m', 2),
      stp(`Day ${d[2]}`, s[1] + (gas.secondaryChain ? ` (+${gas.secondaryChain})` : ''), cap, gT, '8m', 2),
      stp(`Day ${d[3]}`, s[2], cap, '$0.00', '5m', 0), stp(`Day ${d[4]}`, s[3], cap, gT, '8m', 2),
      stp(`Day ${d[5]}`, `Log Day-30 ${p.name} rank & ~${nl} EV`, cap, '$0.00', '5m', 0),
      stp(`Day ${d[6]}`, s[4], cap, gT, '8m', 1), stp(`Day ${d[7]}`, `Unwind ${p.name} & revoke approvals`, '$0', gT, '8m', 2),
      stp('TGE', `Verify Merkle proof on ${p.name} docs & claim`, '$0', gT, '7m', 1)
    ];
  }

  function recomputeRow(row, cal, fl) {
    const xT = log(max(1, row.tvl_usd) / fl), a = row.age_days === null ? cal.unknown_age_days : row.age_days;
    const condFdv = max(1, round(exp(cal.val_intercept + cal.val_beta_tvl * xT)));
    const prob = rnd(sigm(cal.odds_intercept + cal.odds_beta_age * log(1 + a / 365) + cal.odds_beta_cat * row.model.cat_eb_log_odds + cal.odds_beta_tvl * xT + cal.odds_beta_growth * tanh((row.change_7d === null ? 0 : row.change_7d) / cal.growth_scale_pct)), 4);
    return { condFdv, prob, ev: max(1, round(condFdv * prob)) };
  }

  function runIntegrityAudit(data) {
    const a = data.audit, seen = {};
    let ov = 0, mm = 0, mono = true, wc = 0;
    [data.rows, data.live_lane || [], data.excluded_lane || []].forEach(arr => arr.forEach(x => { if (seen[x.slug]) ov++; seen[x.slug] = 1; }));
    data.rows.forEach((r, i) => {
      if (recomputeRow(r, data.calibration, data.floor_usd).ev !== r.implied_value_usd) mm++;
      if (r.rank !== i + 1 || (i > 0 && r.implied_value_usd > data.rows[i - 1].implied_value_usd)) mono = false;
      if (r.lane === 'watchlist') wc++;
    });
    const s = a.watchlist_count + a.early_clean_count + a.live_token_count + a.excluded_set_aside_count;
    return { ok: wc === a.watchlist_count && s === a.total_protocols && ov === 0 && mm === 0 && mono, watchCount: wc, sum: s, overlap: ov, mismatches: mm, monoOk: mono };
  }

  function findPeerComps(p, peers, blind, catM) {
    const logT = log(max(1, p.tvl_usd)), byD = (a, b) => abs(log(a.agg_tvl_usd) - logT) - abs(log(b.agg_tvl_usd) - logT);
    const mk = t => { const pr = blind.get(t.slug) || t.mcap_usd, r = pr / max(1, t.mcap_usd); return { slug: t.slug, name: t.name, symbol: t.symbol, tvl_usd: t.agg_tvl_usd, mcap_usd: t.mcap_usd, blind_pred_mcap: pr, miss_factor: rnd(max(r, 1 / max(1e-6, r)), 2) }; };
    const same = (catM.get(p.category || 'Other') || []).slice().sort(byD).slice(0, 4).map(mk), used = new Set(same.map(c => c.slug));
    return same.length >= 3 ? same : [...same, ...peers.filter(t => !used.has(t.slug)).sort(byD).slice(0, 3 - same.length).map(mk)];
  }

  function buildBoardAndRadar(snap) {
    const pt = classifySnapshotProtocols(snap), peers = aggregatePeerTvlBySymbol(snap.protocols), vM = fitDoubleHeldOutValueModel(snap, peers);
    const pre = [...pt.watchlist, ...pt.earlyClean], oM = fitDoubleHeldOutOddsModel(snap, pt.cleanForOdds, pre), wSet = new Set(snap.watchlist), catP = new Map();
    peers.forEach(t => { const c = t.category || 'Other'; if (!catP.has(c)) catP.set(c, []); catP.get(c).push(t); });

    const cal = {
      peer_count: peers.length, clean_universe_count: pt.cleanForOdds.length, tokened_clean_count: pt.cleanForOdds.filter(hasTok).length, pre_token_clean_count: pre.length,
      ...vM.cal, ...oM.cal, growth_scale_pct: GRW_S, unknown_age_days: UNK_AGE,
      calibration_points: peers.map(p => ({ name: p.name, actual_mcap: p.mcap_usd, blind_pred_mcap: vM.blind.get(p.slug) || p.mcap_usd }))
    };

    const byTv = (a, b) => b.tvl_usd - a.tvl_usd || cmp(a.slug, b.slug);
    const rows = pre.map(p => {
      const age = ageD(snap.as_of, p.listed_at), cLO = rnd(oM.catMap.get(catOf(p)) || 0, 6);
      const { condFdv, prob, ev } = recomputeRow({ tvl_usd: p.tvl_usd, age_days: age, change_7d: p.change_7d, model: { cat_eb_log_odds: cLO } }, cal, snap.floor_usd);
      const pct = airdropPct(p.category), pool = max(1, round(ev * pct));
      return {
        rank: 0, slug: p.slug, name: p.name, category: p.category, chains: p.chains.slice(), tvl_usd: p.tvl_usd, change_7d: p.change_7d, age_days: age,
        lane: wSet.has(p.slug) ? 'watchlist' : 'early_clean', cond_fdv_usd: condFdv, launch_prob: prob, implied_value_usd: ev,
        bear_value_usd: max(1, round(ev * exp(-vM.halfSpread))), bull_value_usd: max(ev, round(ev * exp(vM.halfSpread))),
        airdrop_pool_usd: pool, yield_per_10k_usd: max(1, round((pool / max(1, p.tvl_usd)) * 10000)),
        model: { cat_eb_log_odds: cLO, airdrop_pct: pct }, farm: computeNetFarmVerdict(p, pool, age), peer_comps: findPeerComps(p, peers, vM.blind, catP)
      };
    }).sort((a, b) => (b.implied_value_usd - a.implied_value_usd) || byTv(a, b));
    rows.forEach((r, i) => { r.rank = i + 1; });

    const exAll = pt.excludedSetAside.map(e => ({ ...e.protocol, reason: e.reason })).sort(byTv).map(e => ({ slug: e.slug, name: e.name, category: e.category, tvl_usd: e.tvl_usd, reason: e.reason }));
    const seenR = new Set(), mix = [];
    ['bridge_or_lst', 'tokened_sibling', 'versioned', 'wrapped_staked_or_exch', 'cex'].forEach(rs => {
      const h = exAll.find(x => x.reason === rs && !seenR.has(x.slug));
      if (h) { seenR.add(h.slug); mix.push(h); }
    });

    return {
      board: rows.map(r => ({ ...r, farm_steps: buildChronologicalFarmPlan(r, r.farm) })),
      radar: {
        model_version: MODEL_VERSION, as_of: snap.as_of, source: snap.source, floor_usd: snap.floor_usd, audit: pt.audit, calibration: cal, rows,
        live_lane: pt.liveToken.slice().sort((a, b) => (b.mcap_usd || 0) - (a.mcap_usd || 0) || byTv(a, b)).map(p => ({ slug: p.slug, name: p.name, symbol: p.symbol, category: p.category, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, mcap_tvl_ratio: p.mcap_usd !== null && p.tvl_usd > 0 ? rnd(p.mcap_usd / p.tvl_usd, 4) : null, change_7d: p.change_7d })),
        excluded_lane: [...mix, ...exAll.filter(x => !seenR.has(x.slug))]
      }
    };
  }

  const api = { MODEL_VERSION, classifySnapshotProtocols, aggregatePeerTvlBySymbol, fitDoubleHeldOutValueModel, fitDoubleHeldOutOddsModel, selectAuthenticGasProfile, computeNetFarmVerdict, buildChronologicalFarmPlan, recomputeRow, runIntegrityAudit, buildBoardAndRadar };
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (root) root.RADAR_ENGINE = api;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : null);
