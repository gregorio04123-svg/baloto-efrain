/* ============================================================
   BalotoXLSX — Lector de archivos .xlsx 100% offline
   Sin librerías externas. Descomprime el ZIP con
   DecompressionStream y parsea el XML del worksheet.
   Expone:  window.BalotoXLSX.parse(arrayBuffer) -> Promise
   ============================================================ */
(function (global) {
  'use strict';

  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === 'undefined')
      throw new Error('Tu navegador no soporta descompresión. Usa Chrome, Edge o Firefox actualizados.');
    const ds = new DecompressionStream('deflate-raw');
    const stream = new Blob([bytes]).stream().pipeThrough(ds);
    const out = await new Response(stream).arrayBuffer();
    return new Uint8Array(out);
  }

  /* --- Lee un .zip y devuelve { nombre: Uint8Array } --- */
  async function unzip(buf) {
    const b = new Uint8Array(buf);
    // Buscar End Of Central Directory
    let eocd = -1;
    for (let i = b.length - 22; i >= 0 && i > b.length - 22 - 65536; i--) {
      if (u32(b, i) === 0x06054b50) { eocd = i; break; }
    }
    const files = {};
    if (eocd === -1) {
      // Fallback: recorrer cabeceras locales secuencialmente
      let i = 0;
      while (i < b.length && u32(b, i) === 0x04034b50) {
        const method = u16(b, i + 8);
        const comp = u32(b, i + 18);
        const nlen = u16(b, i + 26);
        const elen = u16(b, i + 28);
        const name = new TextDecoder().decode(b.slice(i + 30, i + 30 + nlen));
        const start = i + 30 + nlen + elen;
        const data = b.slice(start, start + comp);
        files[name] = method === 0 ? data : await inflateRaw(data);
        i = start + comp;
      }
      return files;
    }
    const count = u16(b, eocd + 10);
    let p = u32(b, eocd + 16);
    for (let k = 0; k < count; k++) {
      if (u32(b, p) !== 0x02014b50) break;
      const method = u16(b, p + 10);
      const comp = u32(b, p + 20);
      const nlen = u16(b, p + 28);
      const elen = u16(b, p + 30);
      const clen = u16(b, p + 32);
      const lho = u32(b, p + 42);
      const name = new TextDecoder().decode(b.slice(p + 46, p + 46 + nlen));
      // cabecera local para hallar inicio real de datos
      const lnlen = u16(b, lho + 26);
      const lelen = u16(b, lho + 28);
      const start = lho + 30 + lnlen + lelen;
      const data = b.slice(start, start + comp);
      files[name] = method === 0 ? data : await inflateRaw(data);
      p += 46 + nlen + elen + clen;
    }
    return files;
  }

  /* --- Shared strings --- */
  function parseShared(xml) {
    if (!xml) return [];
    const out = [];
    const re = /<si>([\s\S]*?)<\/si>/g; let m;
    while ((m = re.exec(xml))) {
      // concatenar todos los <t> dentro del <si>
      let txt = ''; let tm; const tre = /<t[^>]*>([\s\S]*?)<\/t>/g;
      while ((tm = tre.exec(m[1]))) txt += tm[1];
      out.push(unescapeXml(txt));
    }
    return out;
  }
  function unescapeXml(s) {
    return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
            .replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  }

  function colLetters(ref) { return (ref.match(/[A-Z]+/) || ['A'])[0]; }
  function colIndex(letters) {
    let n = 0; for (let i = 0; i < letters.length; i++) n = n * 26 + (letters.charCodeAt(i) - 64);
    return n - 1;
  }

  /* --- Worksheet -> matriz de filas (array de {col:valor}) --- */
  function parseSheet(xml, shared) {
    const rows = [];
    const rowRe = /<row[^>]*r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g; let rm;
    while ((rm = rowRe.exec(xml))) {
      const cells = {};
      const cellRe = /<c r="([A-Z]+\d+)"([^>]*)>(?:<v>([\s\S]*?)<\/v>|<is>([\s\S]*?)<\/is>)?<\/c>/g; let cm;
      while ((cm = cellRe.exec(rm[2]))) {
        const attrs = cm[2] || '';
        const isStr = /t="s"/.test(attrs);
        const isInline = /t="inlineStr"/.test(attrs);
        let val = cm[3];
        if (isInline) {
          let t = ''; let tm; const tre = /<t[^>]*>([\s\S]*?)<\/t>/g;
          while ((tm = tre.exec(cm[4] || ''))) t += tm[1];
          val = unescapeXml(t);
        } else if (isStr && val != null) {
          val = shared[+val];
        }
        cells[colIndex(colLetters(cm[1]))] = val;
      }
      rows.push(cells);
    }
    return rows;
  }

  /* --- Excel serial -> ISO yyyy-mm-dd --- */
  function serialToISO(n) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  function normalizeDate(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number' || /^\d+(\.\d+)?$/.test(v)) {
      const n = +v;
      if (n > 20000 && n < 80000) return serialToISO(n); // rango razonable de seriales
    }
    const s = String(v).trim();
    let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (m) return `${m[1]}-${String(+m[2]).padStart(2, '0')}-${String(+m[3]).padStart(2, '0')}`;
    m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/); // dd/mm/yyyy
    if (m) return `${m[3]}-${String(+m[2]).padStart(2, '0')}-${String(+m[1]).padStart(2, '0')}`;
    const d = new Date(s);
    if (!isNaN(d)) return d.toISOString().slice(0, 10);
    return s; // se deja como está
  }

  /* --- Detecta columnas y construye los sorteos --- */
  function buildDraws(rows) {
    const warnings = [];
    // Buscar fila de encabezado
    let headerIdx = -1, map = null;
    for (let i = 0; i < Math.min(rows.length, 8); i++) {
      const vals = rows[i];
      const byName = {};
      let found = 0;
      for (const k in vals) {
        const t = String(vals[k]).trim().toUpperCase();
        if (t === 'FECHA') { byName.fecha = +k; found++; }
        else if (t === 'SERIE') { byName.serie = +k; found++; }
        else if (['UNO', 'DOS', 'TRES', 'CUATRO', 'CINCO'].includes(t)) { (byName.nums = byName.nums || []).push(+k); found++; }
      }
      if (found >= 4) { headerIdx = i; map = byName; break; }
    }

    const draws = [];
    const startRow = headerIdx >= 0 ? headerIdx + 1 : 0;
    for (let i = startRow; i < rows.length; i++) {
      const c = rows[i];
      let iso, nums, serie;
      if (map) {
        iso = normalizeDate(c[map.fecha]);
        const numCols = (map.nums && map.nums.length === 5)
          ? map.nums.slice().sort((a, b) => a - b)
          : null;
        if (numCols) nums = numCols.map(k => +c[k]);
        else {
          // tomar las 5 columnas numéricas que no sean fecha ni serie
          nums = pickFive(c, map.fecha, map.serie);
        }
        serie = +c[map.serie];
      } else {
        // sin encabezado: col0=fecha, 1..5=nums, 6=serie
        iso = normalizeDate(c[0]);
        nums = [1, 2, 3, 4, 5].map(k => +c[k]);
        serie = +c[6];
      }
      if (!iso || nums.some(n => !Number.isFinite(n)) || nums.length !== 5 || !Number.isFinite(serie)) continue;
      nums.sort((a, b) => a - b);
      draws.push([iso, nums[0], nums[1], nums[2], nums[3], nums[4], serie]);
    }
    if (!draws.length) warnings.push('No se reconocieron sorteos. Verifica columnas FECHA, UNO..CINCO y SERIE.');
    return { draws, warnings };
  }

  function pickFive(c, fechaCol, serieCol) {
    const keys = Object.keys(c).map(Number).filter(k => k !== fechaCol && k !== serieCol).sort((a, b) => a - b);
    const nums = [];
    for (const k of keys) { const v = +c[k]; if (Number.isFinite(v)) nums.push(v); if (nums.length === 5) break; }
    return nums;
  }

  async function parse(arrayBuffer) {
    const files = await unzip(arrayBuffer);
    // localizar el primer worksheet
    const sheetName = Object.keys(files).find(n => /xl\/worksheets\/sheet1\.xml$/i.test(n))
      || Object.keys(files).find(n => /xl\/worksheets\/.*\.xml$/i.test(n));
    if (!sheetName) throw new Error('El archivo no parece un Excel válido (.xlsx).');
    const dec = new TextDecoder();
    const shared = parseShared(files['xl/sharedStrings.xml'] ? dec.decode(files['xl/sharedStrings.xml']) : '');
    const rows = parseSheet(dec.decode(files[sheetName]), shared);
    return buildDraws(rows);
  }

  global.BalotoXLSX = { parse };
})(window);
