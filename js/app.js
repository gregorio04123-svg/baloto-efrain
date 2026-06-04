/* ============================================================
   BalotoApp — Lógica de interfaz, fechas y orquestación
   ============================================================ */
(function () {
  'use strict';

  const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  const DIAS  = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];

  const $ = s => document.querySelector(s);
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };

  function isoToParts(iso) {
    const d = new Date(iso + 'T00:00:00');
    return { dow: DIAS[d.getDay()], day: d.getDate(), mon: MESES[d.getMonth()], monNum: d.getMonth() + 1, year: d.getFullYear(), d };
  }
  function todayISO(offset = 0) {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + offset);
    return d.toISOString().slice(0, 10);
  }
  function fmtLong(iso) {
    const p = isoToParts(iso);
    return `${p.dow} ${p.day} de ${p.mon}, ${p.year}`;
  }
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

  /* ---------- Estado ---------- */
  const State = {
    draws: [], A: null, strategy: 'equilibrada', variant: 0, prediction: null,
    targetISO: todayISO(1),
  };

  const STRAT_LABELS = {
    equilibrada: 'Equilibrada',
    calientes: 'Calientes',
    frecuentes: 'Frecuentes',
    atrasados: 'Atrasados',
  };
  const STRAT_DESC = {
    equilibrada: 'Mezcla frecuencia, tendencia reciente y atrasos.',
    calientes: 'Prioriza números con racha caliente reciente.',
    frecuentes: 'Prioriza los números más repetidos en el histórico.',
    atrasados: 'Prioriza números que llevan muchos sorteos sin salir.',
  };

  /* ---------- Encabezado de fechas ---------- */
  function renderDates() {
    const hoy = isoToParts(todayISO(0));
    const man = isoToParts(todayISO(1));
    $('#dateHoy').innerHTML =
      `<div class="lbl">Hoy</div>
       <div class="dow">${cap(hoy.dow)}</div>
       <div class="big">${String(hoy.day).padStart(2,'0')}/${String(hoy.monNum).padStart(2,'0')}</div>
       <div class="mo">${cap(hoy.mon)} ${hoy.year}</div>`;
    $('#dateMan').innerHTML =
      `<div class="lbl"><span class="dot"></span> Mañana · sorteo</div>
       <div class="dow">${cap(man.dow)}</div>
       <div class="big">${String(man.day).padStart(2,'0')}/${String(man.monNum).padStart(2,'0')}</div>
       <div class="mo">${cap(man.mon)} ${man.year}</div>`;
  }

  /* ---------- Recalcular ---------- */
  function recompute() {
    State.A = BalotoStats.analyze(State.draws);
    repredict();
  }
  function repredict() {
    State.prediction = BalotoStats.predict(State.A, State.strategy, State.targetISO, State.variant);
    renderHero();
    renderFreq();
  }

  /* ---------- Hero predicción ---------- */
  function ball(n, serie) {
    const w = el('div', 'ball-wrap' + (serie ? ' serie-wrap' : ''));
    const b = el('div', 'ball' + (serie ? ' serie' : ''), String(n));
    w.appendChild(b);
    w.appendChild(el('div', 'cap', serie ? 'Serie' : ''));
    return w;
  }
  function renderHero() {
    const P = State.prediction;
    const target = fmtLong(State.targetISO);
    $('#heroTitle').innerHTML = `Predicción para el <span>próximo sorteo</span>`;
    $('#heroMeta').textContent = `${cap(target)} · estrategia ${STRAT_LABELS[State.strategy]} · ${State.A.T} sorteos analizados`;

    const balls = $('#balls'); balls.innerHTML = '';
    P.nums.forEach((n, i) => { const w = ball(n, false); w.querySelector('.ball').style.animationDelay = (i * 0.06) + 's'; balls.appendChild(w); });
    balls.appendChild(el('div', 'sep'));
    const sw = ball(P.serie, true); sw.querySelector('.ball').style.animationDelay = '0.36s'; balls.appendChild(sw);

    const pct = Math.round(P.confidence * 100);
    $('#confBar').style.width = pct + '%';
    $('#confTxt').innerHTML = `Índice de confianza <b>${pct}%</b>`;

    // chips
    const chips = $('#strats'); chips.innerHTML = '';
    Object.keys(STRAT_LABELS).forEach(k => {
      const c = el('button', 'chip' + (k === State.strategy ? ' active' : ''), STRAT_LABELS[k]);
      c.onclick = () => { State.strategy = k; State.variant = 0; repredict(); $('#stratDesc').textContent = STRAT_DESC[k]; };
      chips.appendChild(c);
    });
    $('#stratDesc').textContent = STRAT_DESC[State.strategy];
  }

  /* ---------- Gráfico de frecuencia ---------- */
  function renderFreq() {
    const A = State.A;
    const chart = $('#freqChart'); chart.innerHTML = '';
    const axis = $('#freqAxis'); axis.innerHTML = '';
    const maxF = Math.max(...A.freq.slice(1));
    const predSet = new Set(State.prediction.nums);
    for (let n = 1; n <= BalotoStats.NMAX; n++) {
      const h = maxF ? (A.freq[n] / maxF) * 100 : 0;
      const bar = el('div', 'fbar' + (predSet.has(n) ? '' : ' dim'));
      bar.style.height = Math.max(h, 3) + '%';
      bar.appendChild(el('div', 'tip', `Nº ${n} · ${A.freq[n]} veces · atraso ${A.gap[n]}`));
      chart.appendChild(bar);
      axis.appendChild(el('span', '', n % 2 ? String(n) : ''));
    }

    // rankings
    const R = BalotoStats.rankings(A, 6);
    fillPills('#hotList', R.hot, 'hot', d => `${d.freq} veces`);
    fillPills('#coldList', R.cold, 'cold', d => `${d.freq} veces`);
    fillPills('#overList', R.overdue, 'over', d => `${d.gap} sorteos`);

    // patrones
    const P = A.patterns;
    $('#patSum').innerHTML = `${P.avgSum.toFixed(0)} <small>/ ${P.sumMin}–${P.sumMax}</small>`;
    const odd = P.avgOdd, even = 5 - odd;
    $('#patOdd').innerHTML = `${odd.toFixed(1)} <small>impares</small>`;
    $('#splitOdd').innerHTML =
      `<i style="width:${odd/5*100}%;background:var(--gold)"></i><i style="width:${even/5*100}%;background:var(--ice)"></i>`;
    const low = P.avgLow, high = 5 - low;
    $('#patLow').innerHTML = `${low.toFixed(1)} <small>bajos (1–21)</small>`;
    $('#splitLow').innerHTML =
      `<i style="width:${low/5*100}%;background:var(--emerald)"></i><i style="width:${high/5*100}%;background:var(--ruby)"></i>`;

    // serie
    renderSerie(A);
    renderHistory();
  }

  function fillPills(sel, list, kind, metaFn) {
    const box = $(sel); box.innerHTML = '';
    list.forEach(d => {
      const p = el('div', 'npill ' + kind);
      p.appendChild(el('div', 'n', String(d.n)));
      p.appendChild(el('div', 'meta', `<b>${metaFn(d)}</b>${kind === 'over' ? 'sin salir' : 'apariciones'}`));
      box.appendChild(p);
    });
  }

  function renderSerie(A) {
    const box = $('#serieGrid'); box.innerHTML = '';
    const maxS = Math.max(...A.serieFreq.slice(1));
    const predS = State.prediction.serie;
    for (let s = 1; s <= BalotoStats.SMAX; s++) {
      const c = el('div', 'scell' + (s === predS ? ' top' : ''));
      c.appendChild(el('div', 'sn', String(s)));
      c.appendChild(el('div', 'sc', A.serieFreq[s] + '×'));
      const f = el('div', 'sfill'); f.style.width = (maxS ? A.serieFreq[s] / maxS * 100 : 0) + '%';
      c.appendChild(f);
      box.appendChild(c);
    }
  }

  /* ---------- Historial ---------- */
  function renderHistory() {
    const tb = $('#histBody'); tb.innerHTML = '';
    const rows = State.draws.slice().reverse();
    $('#histCount').textContent = State.draws.length;
    rows.slice(0, 60).forEach(d => {
      const tr = el('tr');
      tr.appendChild(el('td', 'date', fmtShort(d[0])));
      const tdN = el('td');
      for (let i = 1; i <= 5; i++) tdN.appendChild(el('span', 'minib', String(d[i])));
      tr.appendChild(tdN);
      const tdS = el('td', '', `<span class="minib s">${d[6]}</span>`);
      tr.appendChild(tdS);
      const sum = d.slice(1, 6).reduce((a, b) => a + b, 0);
      tr.appendChild(el('td', '', String(sum)));
      tb.appendChild(tr);
    });
  }
  function fmtShort(iso) { const p = isoToParts(iso); return `${String(p.day).padStart(2,'0')}/${String(p.monNum).padStart(2,'0')}/${p.year}`; }

  /* ---------- Toast ---------- */
  let toastT;
  function toast(msg, kind) {
    const t = $('#toast'); t.className = 'toast show ' + (kind || '');
    t.innerHTML = msg; clearTimeout(toastT);
    toastT = setTimeout(() => { t.className = 'toast ' + (kind || ''); }, 3400);
  }

  /* ---------- Carga de Excel ---------- */
  async function handleFiles(fileList) {
    const files = [...fileList].filter(f => /\.xlsx$/i.test(f.name));
    if (!files.length) { toast('⚠️ Selecciona un archivo Excel (.xlsx)', 'err'); return; }
    let totalAdded = 0, totalUpd = 0, allWarn = [];
    for (const f of files) {
      try {
        const buf = await f.arrayBuffer();
        const { draws, warnings } = await BalotoXLSX.parse(buf);
        allWarn = allWarn.concat(warnings);
        if (draws.length) {
          const r = BalotoData.merge(State.draws, draws);
          State.draws = r.draws; totalAdded += r.added; totalUpd += r.updated;
        }
      } catch (e) {
        toast('❌ Error al leer ' + f.name + ': ' + e.message, 'err'); return;
      }
    }
    BalotoData.save(State.draws);
    recompute();
    if (totalAdded || totalUpd) toast(`✓ Cargado · ${totalAdded} nuevos, ${totalUpd} actualizados · ${State.draws.length} sorteos en total`, 'ok');
    else if (allWarn.length) toast('⚠️ ' + allWarn[0], 'err');
    else toast('Sin sorteos nuevos (ya estaban registrados).', '');
  }

  /* ---------- Respaldo ---------- */
  function exportBackup() {
    const blob = new Blob([JSON.stringify(State.draws)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'respaldo_baloto_' + todayISO(0) + '.json';
    a.click(); URL.revokeObjectURL(a.href);
    toast('✓ Respaldo descargado', 'ok');
  }
  function importBackup(file) {
    const fr = new FileReader();
    fr.onload = () => {
      try {
        const arr = JSON.parse(fr.result);
        const r = BalotoData.merge(State.draws, arr);
        State.draws = r.draws; BalotoData.save(State.draws); recompute();
        toast(`✓ Respaldo importado · ${State.draws.length} sorteos`, 'ok');
      } catch (e) { toast('❌ Respaldo inválido', 'err'); }
    };
    fr.readAsText(file);
  }

  /* ---------- Init ---------- */
  function init() {
    renderDates();
    State.draws = BalotoData.load();
    recompute();

    // Drag & drop + click
    const drop = $('#drop'), input = $('#fileInput');
    drop.onclick = () => input.click();
    input.onchange = () => { handleFiles(input.files); input.value = ''; };
    ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', e => handleFiles(e.dataTransfer.files));

    $('#btnRegen').onclick = () => { State.variant++; repredict(); };
    $('#btnExport').onclick = exportBackup;
    const imp = $('#importInput');
    $('#btnImport').onclick = () => imp.click();
    imp.onchange = () => { if (imp.files[0]) importBackup(imp.files[0]); imp.value = ''; };
    $('#btnClear').onclick = () => {
      if (confirm('¿Borrar todo el historial guardado y volver a la base inicial?')) {
        BalotoData.clear(); State.draws = BalotoData.load(); recompute(); toast('Historial restablecido', '');
      }
    };
    $('#btnPrint').onclick = () => window.print();

    // refrescar fechas si cambia el día con la pestaña abierta
    setInterval(() => {
      const t = todayISO(1);
      if (t !== State.targetISO) { State.targetISO = t; renderDates(); repredict(); }
    }, 60000);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
