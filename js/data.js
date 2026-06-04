/* ============================================================
   BalotoData — Persistencia y base inicial
   Guarda el historial en el navegador (localStorage) para que
   no tengas que recargar todo cada día. Incluye respaldo
   exportable/importable para mover entre computadores.
   ============================================================ */
(function (global) {
  'use strict';

  const KEY = 'baloto_historial_v1';

  // Base inicial: los 41 sorteos del archivo cargado (28-feb a 1-jun 2026)
  const SEED = [
    ["2026-02-28",7,11,15,19,41,9],["2026-03-02",1,7,15,39,43,5],["2026-03-04",21,26,32,34,40,12],
    ["2026-03-07",3,11,30,38,41,4],["2026-03-09",5,7,8,25,29,14],["2026-03-11",17,23,30,38,40,7],
    ["2026-03-14",2,7,23,31,36,16],["2026-03-16",5,11,15,24,35,3],["2026-03-18",18,20,21,29,35,11],
    ["2026-03-21",7,10,21,32,33,2],["2026-03-23",25,33,37,39,41,11],["2026-03-25",3,9,13,14,19,16],
    ["2026-03-28",7,16,25,41,42,8],["2026-03-30",4,17,20,21,29,1],["2026-04-01",9,22,28,30,35,3],
    ["2026-04-04",4,13,19,31,40,9],["2026-04-06",9,11,15,16,29,5],["2026-04-08",16,17,26,38,41,5],
    ["2026-04-11",10,24,32,33,43,13],["2026-04-13",4,11,12,21,26,6],["2026-04-15",7,11,16,27,28,14],
    ["2026-04-18",20,24,27,28,32,13],["2026-04-20",13,33,38,40,41,8],["2026-04-22",5,12,30,36,40,9],
    ["2026-04-25",1,3,6,8,35,1],["2026-04-27",6,11,14,20,22,5],["2026-04-29",4,16,25,27,37,3],
    ["2026-05-02",6,13,14,28,36,5],["2026-05-04",5,14,25,35,36,15],["2026-05-06",3,5,13,15,25,9],
    ["2026-05-09",1,8,17,19,40,10],["2026-05-11",1,12,13,34,35,15],["2026-05-13",4,19,31,38,39,4],
    ["2026-05-16",7,21,25,40,43,11],["2026-05-18",3,4,9,14,35,10],["2026-05-20",1,28,32,33,35,13],
    ["2026-05-23",23,27,29,30,38,8],["2026-05-25",12,14,37,38,39,16],["2026-05-27",7,14,20,23,40,10],
    ["2026-05-30",2,8,11,25,26,15],["2026-06-01",4,22,30,31,39,1]
  ];

  function safeGet() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }
  function safeSet(v) {
    try { localStorage.setItem(KEY, v); return true; } catch (e) { return false; }
  }

  function load() {
    const raw = safeGet();
    if (raw) {
      try { const arr = JSON.parse(raw); if (Array.isArray(arr)) return sortClean(arr); } catch (e) {}
    }
    return sortClean(SEED.slice());
  }

  function save(draws) { safeSet(JSON.stringify(sortClean(draws))); }

  function sortClean(draws) {
    const seen = new Set(); const out = [];
    for (const d of draws) {
      if (!Array.isArray(d) || d.length < 7) continue;
      const key = d[0];
      if (seen.has(key)) { // mantener la última versión de esa fecha
        const idx = out.findIndex(x => x[0] === key); if (idx >= 0) out[idx] = d; continue;
      }
      seen.add(key); out.push(d);
    }
    return out.sort((a, b) => a[0] < b[0] ? -1 : 1);
  }

  // Combina sorteos nuevos con el historial; las fechas repetidas se actualizan.
  function merge(existing, incoming) {
    const map = new Map();
    for (const d of existing) map.set(d[0], d);
    let added = 0, updated = 0;
    for (const d of incoming) {
      if (map.has(d[0])) { updated++; } else { added++; }
      map.set(d[0], d);
    }
    return { draws: sortClean([...map.values()]), added, updated };
  }

  function clear() { try { localStorage.removeItem(KEY); } catch (e) {} }

  global.BalotoData = { load, save, merge, clear, SEED };
})(window);
