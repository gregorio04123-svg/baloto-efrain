/* ============================================================
   BalotoStats — Motor estadístico y predictivo
   Métodos: frecuencia · calientes/fríos · atrasos · patrones ·
            probabilidad ponderada con restricciones de patrón.
   Expone: window.BalotoStats
   ============================================================ */
(function (global) {
  'use strict';

  const NMAX = 43;   // balotas 1..43
  const SMAX = 16;   // serie  1..16
  const PICK = 5;

  /* RNG determinista (mulberry32) para que una fecha dé siempre el mismo pronóstico */
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function seedFrom(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function norm(arr) {
    let mn = Infinity, mx = -Infinity;
    for (const v of arr) { if (v < mn) mn = v; if (v > mx) mx = v; }
    const span = mx - mn || 1;
    return arr.map(v => (v - mn) / span);
  }

  /* ---------- Análisis completo ---------- */
  function analyze(draws) {
    const D = draws.slice().sort((a, b) => a[0] < b[0] ? -1 : 1);
    const T = D.length;

    const freq = new Array(NMAX + 1).fill(0);
    const serieFreq = new Array(SMAX + 1).fill(0);
    const lastIdx = new Array(NMAX + 1).fill(-1);
    const serieLast = new Array(SMAX + 1).fill(-1);
    const hot = new Array(NMAX + 1).fill(0);
    const serieHot = new Array(SMAX + 1).fill(0);
    const DECAY = 0.93;

    let sumTotal = 0, oddTotal = 0, lowTotal = 0;
    D.forEach((row, i) => {
      const nums = row.slice(1, 6);
      const serie = row[6];
      const age = (T - 1) - i;          // 0 = sorteo más reciente
      const w = Math.pow(DECAY, age);
      let s = 0, odd = 0, low = 0;
      for (const n of nums) {
        freq[n]++; lastIdx[n] = i; hot[n] += w;
        s += n; if (n % 2) odd++; if (n <= NMAX / 2) low++;
      }
      sumTotal += s; oddTotal += odd; lowTotal += low;
      serieFreq[serie]++; serieLast[serie] = i; serieHot[serie] += w;
    });

    // atrasos (sorteos sin aparecer)
    const gap = new Array(NMAX + 1).fill(T);
    const serieGap = new Array(SMAX + 1).fill(T);
    for (let n = 1; n <= NMAX; n++) gap[n] = lastIdx[n] < 0 ? T : (T - 1 - lastIdx[n]);
    for (let s = 1; s <= SMAX; s++) serieGap[s] = serieLast[s] < 0 ? T : (T - 1 - serieLast[s]);

    // normalizaciones (índice 0 ignorado)
    const idxN = []; for (let n = 1; n <= NMAX; n++) idxN.push(n);
    const freqN = norm(idxN.map(n => freq[n]));
    const hotN = norm(idxN.map(n => hot[n]));
    const overdueN = norm(idxN.map(n => {
      const exp = T / Math.max(freq[n], 1);
      return gap[n] / Math.max(exp, 0.5);
    }));
    const fmap = {}, hmap = {}, omap = {};
    idxN.forEach((n, i) => { fmap[n] = freqN[i]; hmap[n] = hotN[i]; omap[n] = overdueN[i]; });

    return {
      T, freq, serieFreq, gap, serieGap, hot, serieHot,
      norms: { freq: fmap, hot: hmap, overdue: omap },
      patterns: {
        avgSum: T ? sumTotal / T : 0,
        avgOdd: T ? oddTotal / T : 0,
        avgLow: T ? lowTotal / T : 0,
        sumMin: Math.min(...D.map(r => r.slice(1, 6).reduce((a, b) => a + b, 0))),
        sumMax: Math.max(...D.map(r => r.slice(1, 6).reduce((a, b) => a + b, 0))),
      },
      draws: D,
    };
  }

  /* ---------- Rankings para los paneles ---------- */
  function rankings(A, k = 6) {
    const ns = []; for (let n = 1; n <= NMAX; n++) ns.push(n);
    const hot = ns.slice().sort((a, b) => A.hot[b] - A.hot[a] || A.freq[b] - A.freq[a]).slice(0, k)
      .map(n => ({ n, freq: A.freq[n], gap: A.gap[n] }));
    const cold = ns.slice().sort((a, b) => A.freq[a] - A.freq[b] || A.gap[b] - A.gap[a]).slice(0, k)
      .map(n => ({ n, freq: A.freq[n], gap: A.gap[n] }));
    const overdue = ns.slice().sort((a, b) => A.gap[b] - A.gap[a] || A.freq[a] - A.freq[b]).slice(0, k)
      .map(n => ({ n, freq: A.freq[n], gap: A.gap[n] }));
    return { hot, cold, overdue };
  }

  const STRAT = {
    equilibrada: { f: 0.38, h: 0.34, o: 0.28, gamma: 2.0 },
    calientes:   { f: 0.22, h: 0.66, o: 0.12, gamma: 2.4 },
    frecuentes:  { f: 0.70, h: 0.20, o: 0.10, gamma: 2.6 },
    atrasados:   { f: 0.16, h: 0.16, o: 0.68, gamma: 2.2 },
  };

  function compositeScores(A, strat) {
    const w = STRAT[strat] || STRAT.equilibrada;
    const sc = new Array(NMAX + 1).fill(0);
    for (let n = 1; n <= NMAX; n++) {
      sc[n] = w.f * A.norms.freq[n] + w.h * A.norms.hot[n] + w.o * A.norms.overdue[n] + 0.04;
    }
    return { sc, gamma: w.gamma };
  }

  function weightedPick(pool, weights, rng) {
    let tot = 0; for (const i of pool) tot += weights[i];
    let r = rng() * tot;
    for (const i of pool) { r -= weights[i]; if (r <= 0) return i; }
    return pool[pool.length - 1];
  }

  /* ---------- Predicción ---------- */
  function predict(A, strategy, targetISO, variant) {
    strategy = STRAT[strategy] ? strategy : 'equilibrada';
    const { sc, gamma } = compositeScores(A, strategy);
    const rng = mulberry32(seedFrom(strategy + '|' + targetISO + '|' + (variant || 0)));

    const weight = new Array(NMAX + 1).fill(0);
    for (let n = 1; n <= NMAX; n++) weight[n] = Math.pow(sc[n], gamma);

    // metas de patrón
    const tgtSum = A.patterns.avgSum || 110;
    const tgtOdd = A.patterns.avgOdd || 2.5;
    const tgtLow = A.patterns.avgLow || 2.5;

    let best = null, bestScore = -Infinity;
    const CAND = 400;
    for (let c = 0; c < CAND; c++) {
      const pool = []; for (let n = 1; n <= NMAX; n++) pool.push(n);
      const chosen = [];
      for (let p = 0; p < PICK; p++) {
        const pick = weightedPick(pool, weight, rng);
        chosen.push(pick);
        pool.splice(pool.indexOf(pick), 1);
      }
      let sum = 0, odd = 0, low = 0, base = 0;
      for (const n of chosen) { sum += n; if (n % 2) odd++; if (n <= NMAX / 2) low++; base += sc[n]; }
      const patternFit =
        Math.exp(-Math.abs(sum - tgtSum) / 34) *
        Math.exp(-Math.abs(odd - tgtOdd) / 1.6) *
        Math.exp(-Math.abs(low - tgtLow) / 1.8);
      const score = base * (0.55 + 0.45 * patternFit);
      if (score > bestScore) { bestScore = score; best = chosen; }
    }
    best.sort((a, b) => a - b);

    // serie
    const sIdx = []; for (let s = 1; s <= SMAX; s++) sIdx.push(s);
    const sFreqN = norm(sIdx.map(s => A.serieFreq[s]));
    const sHotN = norm(sIdx.map(s => A.serieHot[s]));
    const sOverN = norm(sIdx.map(s => {
      const exp = A.T / Math.max(A.serieFreq[s], 1); return A.serieGap[s] / Math.max(exp, 0.5);
    }));
    const sScore = new Array(SMAX + 1).fill(0);
    sIdx.forEach((s, i) => { sScore[s] = 0.42 * sFreqN[i] + 0.34 * sHotN[i] + 0.24 * sOverN[i] + 0.05; });
    const sWeightByS = new Array(SMAX + 1).fill(0);
    for (let s = 1; s <= SMAX; s++) sWeightByS[s] = Math.pow(sScore[s], 2.0);
    const serie = weightedPick(sIdx, sWeightByS, rng);

    // confianza heurística (0..1)
    const meanSc = avg([...Array(NMAX)].map((_, i) => sc[i + 1]));
    const chosenSc = avg(best.map(n => sc[n]));
    const conf = clamp(0.34 + (chosenSc - meanSc) * 1.7, 0.30, 0.74);

    return { nums: best, serie, confidence: conf, strategy, targetISO };
  }

  function avg(a) { return a.reduce((x, y) => x + y, 0) / (a.length || 1); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  global.BalotoStats = { analyze, rankings, predict, STRAT, NMAX, SMAX, PICK };
})(window);
