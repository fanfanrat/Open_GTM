// Data Hub and annual business plan — v0.2
const MET = { si: 'SI actual', so: 'SO actual', st: 'ST actual', closing: 'Closing inventory', forecast: 'SO forecast', request: 'Supply request', brand: 'Brand unit price', retail: 'Retail unit price', rebate: 'Unit rebate', promo: 'Promotion' };
const ACT = ['si', 'so', 'st', 'closing'], PLAN = ['forecast', 'request', 'brand', 'retail', 'rebate', 'promo'];
const norm = x => String(x ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function weekMonth(w) {
    let d = new Date(BASE_DAY + (w * 7 + 3) * DAY_MS);
    return [d.getUTCFullYear(), d.getUTCMonth()];
}
function initV2(d) {
    d.hub ??= { batches: [], templates: [], aliases: {}, stockOverrides: {}, current: {}, lineage: {} };
    if (!d.bp) {
        d.bp = { targets: {}, prior: {} };
        for (let [ci, c] of channels.entries())
            for (let [si, s] of skus.entries())
                for (let m = 0; m < 12; m++) {
                    let base = (180 + ci * 37 + (4 - si) * 40 + 50) * 4.33, season = [.90, .92, 1, 1.02, 1.03, 1.06, .95, .94, 1.06, 1.08, 1.18, 1.23][m];
                    let so = Math.round(base * season), sellin = Math.round(so * 1.04);
                    d.bp.targets[key(c.id, s.id, m)] = { si: sellin, so };
                    if (m < 9)
                        d.bp.prior[key(c.id, s.id, m)] = { si: Math.round(sellin * (.91 + rng(ci, si, m) / 500)), so: Math.round(so * (.88 + rng(si, ci, m) / 500)) };
                    else if (m === 9) { // W40, not in 8-week history
                        d.bp.prior[key(c.id, s.id, m)] = { si: Math.round(sellin / 4.33 * .94), so: Math.round(so / 4.33 * .96) };
                    }
                }
    }
    return d;
}
function actualCurrent(d, c, s) {
    let a = d.hub.current[key(c, s, 0)] || {};
    return { si: a.si ?? parts(d, c, s).filter(x => x.stage === 'Delivered' && x.w === 0).reduce((t, x) => t + x.qty, 0), so: a.so ?? null, st: a.st ?? null, closing: a.closing ?? null };
}
function refreshHistory(d, c, s) {
    let stock = d.history[key(c, s, -8)].opening;
    for (let w of past) {
        let k = key(c, s, w), h = d.history[k];
        h.opening = stock;
        let calc = stock + h.si - h.so;
        h.closing = d.hub.stockOverrides[k] ?? calc;
        h.adjustment = h.closing - calc;
        stock = h.closing;
    }
    d.opening[key(c, s, 0)] = stock;
}
function bpRows(d, ps) {
    let out = monthNames.map((name, m) => ({ name, m, siBP: 0, soBP: 0, siActual: 0, soActual: 0, siE: 0, soE: 0, soPartial: false, siPartial: false }));
    for (let [c, s] of ps) {
        for (let r of out) {
            let k = key(c, s, r.m), b = d.bp.targets[k], p = d.bp.prior[k];
            r.siBP += b.si;
            r.soBP += b.so;
            if (p) {
                r.siActual += p.si;
                r.soActual += p.so;
                r.siE += p.si;
                r.soE += p.so;
            }
        }
        for (let w of past) {
            let [y, m] = weekMonth(w);
            if (y !== 2026)
                continue;
            let h = d.history[key(c, s, w)];
            out[m].siActual += h.si;
            out[m].soActual += h.so;
            out[m].siE += h.si;
            out[m].soE += h.so;
        }
        let a = actualCurrent(d, c, s), r = out[11];
        r.siActual += a.si;
        if (a.so !== null)
            r.soActual += a.so;
        else
            r.soPartial = true;
        if (d.hub.current[key(c, s, 0)]?.si == null)
            r.siPartial = true;
        for (let x of series(d, c, s).filter(x => x.w >= 0)) {
            let [y, m] = weekMonth(x.w);
            if (y === 2026) {
                out[m].siE += x.si;
                out[m].soE += x.so;
            }
        }
    }
    return out;
}
function bpRatio(a, b) {
    return b ? `<span class="${a / b >= 1 ? 'oktext' : 'badtext'}">${pct(a / b)}</span>` : '—';
}
function bpPanel(d, ps, compact = false) {
    let rr = bpRows(d, ps), sum = (r, f) => r.reduce((a, x) => a + x[f], 0), closed = rr.slice(0, 11), ytd = { si: sum(closed, 'siActual'), so: sum(closed, 'soActual'), sib: sum(closed, 'siBP'), sob: sum(closed, 'soBP') };
    let defs = [['SI BP', 'siBP'], ['SI actual', 'siActual'], ['SI attainment', 'siRatio'], ['SI gap to BP', 'siGap'], ['SI latest estimate', 'siE'], ['SI LE / BP', 'siERatio'], ['SO BP', 'soBP'], ['SO actual', 'soActual'], ['SO attainment', 'soRatio'], ['SO gap to BP', 'soGap'], ['SO latest estimate', 'soE'], ['SO LE / BP', 'soERatio']];
    let cell = (r, f) => f === 'siERatio' ? bpRatio(r.siE, r.siBP) : f === 'soERatio' ? bpRatio(r.soE, r.soBP) : f === 'siRatio' ? bpRatio(r.siActual, r.siBP) : f === 'soRatio' ? (r.m >= 11 && r.soPartial ? (r.soActual ? bpRatio(r.soActual, r.soBP) + '*' : '—') : bpRatio(r.soActual, r.soBP)) : f === 'siGap' ? fmt(r.siActual - r.siBP) : f === 'soGap' ? (r.m >= 11 && r.soPartial ? '—' : fmt(r.soActual - r.soBP)) : f === 'soActual' && r.m >= 11 && r.soPartial ? (r.soActual ? fmt(r.soActual) + '*' : '—') : fmt(r[f]);
    let total = { m: 12, soPartial: rr[11].soPartial };
    for (let f of ['siBP', 'soBP', 'siActual', 'soActual', 'siE', 'soE'])
        total[f] = sum(rr, f);
    return `<div class="cards">${kpi('Jan–Nov SI attainment', pct(ytd.sib ? ytd.si / ytd.sib : null), fmt(ytd.si) + ' / ' + fmt(ytd.sib) + ' units', ytd.si >= ytd.sib ? 'oktext' : 'badtext')}${kpi('Jan–Nov SO attainment', pct(ytd.sob ? ytd.so / ytd.sob : null), fmt(ytd.so) + ' / ' + fmt(ytd.sob) + ' units', ytd.so >= ytd.sob ? 'oktext' : 'badtext')}${kpi('FY SI outlook / BP', pct(total.siBP ? total.siE / total.siBP : null), fmt(total.siE) + ' / ' + fmt(total.siBP) + ' units')}${kpi('FY SO outlook / BP', pct(total.soBP ? total.soE / total.soBP : null), fmt(total.soE) + ' / ' + fmt(total.soBP) + ' units')}</div>` + panel('2026 business plan · monthly attainment' + (compact ? ' · all channels / all SKUs' : ''), `<div class="scroll"><table class="matrix bp"><thead><tr><th>Volume · units</th>${rr.map(r => `<th class="${r.m === 11 ? 'current' : ''}">${r.name}${r.m === 11 ? ' · MTD' : ''}</th>`).join('')}<th>FY</th></tr></thead><tbody>${defs.map(([label, f]) => `<tr><td><strong>${label}</strong></td>${rr.map(r => `<td class="${r.m === 11 ? 'current' : ''}">${cell(r, f)}</td>`).join('')}<td>${cell(total, f)}</td></tr>`).join('')}</tbody></table></div><div class="panelbody muted">Actuals only through W48 plus available W49 actuals (December incomplete; * partial SO coverage). Jan–Sep and W40 are seeded historical baselines; weeks W41 onward use the shared PSI data. ISO weeks assigned to the month of Thursday. Latest estimate = closed actuals + current/future full-week plan, never counted as actual. FY actual attainment uses full-year BP denominator. December gaps are to the full-month target, not a prorated target. Current SI defaults to recorded POD deliveries until a reported actual is imported. Reviewed pairs use final actual SI/SO in the outlook.</div>`, compact ? `<button class="small" onclick="go('Annual BP')">Open annual BP →</button>` : pill('BP baseline · 2026'));
}
function bpPage(d) {
    let ps = pairs();
    return head('Annual business plan', 'France · monthly SI / SO achievement vs approved BP baseline', `<button onclick="exportBP()">↓ Export CSV</button>`) + filterbar() + bpPanel(d, ps) + q1Panel(d, ps) + panel('BP target management', ps.length === 1 ? `<div class="panelbody muted">Edit targets for ${cname(ps[0][0])} / ${sname(ps[0][1])}. Actuals are sourced from Data Hub and order delivery; BP is independent of rolling forecast.</div>` + table(['Month', 'SI BP', 'SO BP'], monthNames.map((m, i) => {
        let [c, s] = ps[0], b = D.bp.targets[key(c, s, i)];
        return [m, `<input type="number" min="0" value="${b.si}" onchange="bpEdit('${c}','${s}',${i},'si',this.value)">`, `<input type="number" min="0" value="${b.so}" onchange="bpEdit('${c}','${s}',${i},'so',this.value)">`];
    })) : `<div class="panelbody">Select one channel and SKU in the filters to edit monthly BP targets. Aggregates are calculated by summing targets, not averaging achievement rates.</div>`);
}
function bpEdit(c, s, m, f, v) {
    if (!needDraft())
        return;
    if (v.trim() === '' || !Number.isInteger(+v) || +v < 0 || +v > 1e8) {
        notify('Invalid BP target', true);
        render();
        return;
    }
    D.bp.targets[key(c, s, m)][f] = +v;
    audit('BP target update', `${c}/${s}/${monthNames[m]} ${f}=${v}`);
    render();
}
function exportBP() {
    let rr = bpRows(view(), pairs());
    download('GTM_BP_2026.csv', csv([['month', 'SI_BP', 'SI_actual', 'SI_latest_estimate', 'SO_BP', 'SO_actual', 'SO_actual_partial', 'SO_latest_estimate'], ...rr.map(r => [r.name, r.siBP, r.siActual, r.siE, r.soBP, r.m >= 11 && r.soPartial && !r.soActual ? '' : r.soActual, r.soPartial, r.soE])]));
}
let H = { tab: 'inbox', raw: [], sheets: [], sheet: 0, name: 'Pasted data', channel: 'A', layout: 'long', header: 0, skuCol: 0, weekCol: 1, metricCol: 1, year: 2026, map: {}, aliases: {}, rows: [], issues: [], save: true, templateName: '', rawText: '' };
function hubTab(t) {
    if (t === 'validation' && H.raw.length) {
        hubValidate();
        return;
    }
    H.tab = t;
    render();
}
function hubReset() {
    H = { ...H, tab: 'inbox', raw: [], sheets: [], sheet: 0, rows: [], issues: [], aliases: {}, map: {}, rawText: '' };
    render();
}
const sampleData = { long: 'Product\tWeek\tSales In\tRetail Sales\tStock Qty\nNova X 256GB\t2026-W48\t620\t560\t850\nNova Pro 512GB\t2026-W48\t310\t290\t420', weeks: 'SKU\tMetric\t2026-W47\t2026-W48\nX1\tSI\t500\t620\nX1\tSO\t450\t560\nP1\tSO\t250\t290', products: 'Week\tNova X 256GB\t\tNova Pro 512GB\t\n\tSI\tSO\tSI\tSO\n2026-W48\t620\t560\t310\t290' };
function hubSample(k) {
    document.getElementById('hubPaste').value = sampleData[k];
    H.rawText = sampleData[k];
    H.layout = k;
    document.getElementById('layoutHint').value = k;
}
function parseDelimited(t) {
    t = t.replace(/^\uFEFF/, '');
    let first = t.split(/\r?\n/)[0], sep = first.includes('\t') ? '\t' : first.includes(';') ? ';' : ',';
    let rows = [], r = [], f = '', q = false;
    for (let i = 0; i < t.length; i++) {
        let c = t[i];
        if (c === '"') {
            if (q && t[i + 1] === '"') {
                f += '"';
                i++;
            }
            else
                q = !q;
        }
        else if (c === sep && !q) {
            r.push(f);
            f = '';
        }
        else if (c === '\n' && !q) {
            r.push(f);
            rows.push(r);
            r = [];
            f = '';
        }
        else if (c !== '\r' || q)
            f += c;
    }
    if (q)
        throw Error('Unclosed quote');
    r.push(f);
    if (r.some(x => x !== ''))
        rows.push(r);
    return rows;
}
// Minimal local XLSX reader. OOXML ZIP central directory, shared/inline strings; no macros or formula evaluation.
async function readXlsx(file) {
    if (file.size > 15e6)
        throw Error('File exceeds 15 MB demo limit');
    let b = new Uint8Array(await file.arrayBuffer()), v = new DataView(b.buffer), end = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--)
        if (v.getUint32(i, true) === 0x06054b50) {
            end = i;
            break;
        }
    if (end < 0)
        throw Error('Invalid XLSX ZIP');
    let count = v.getUint16(end + 10, true), at = v.getUint32(end + 16, true), files = {}, dec = new TextDecoder(), total = 0;
    for (let i = 0; i < count; i++) {
        if (v.getUint32(at, true) !== 0x02014b50)
            throw Error('Invalid ZIP entry');
        let method = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), un = v.getUint32(at + 24, true), nl = v.getUint16(at + 28, true), el = v.getUint16(at + 30, true), cl = v.getUint16(at + 32, true), off = v.getUint32(at + 42, true), name = dec.decode(b.slice(at + 46, at + 46 + nl));
        at += 46 + nl + el + cl;
        if (!name.endsWith('.xml') && !name.endsWith('.rels'))
            continue;
        total += un;
        if (total > 60e6)
            throw Error('Expanded workbook too large');
        let start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true), data = b.slice(start, start + size);
        if (method === 8)
            data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
        else if (method !== 0)
            throw Error('Unsupported ZIP compression');
        files[name] = dec.decode(data);
    }
    let xml = x => {
        let doc = new DOMParser().parseFromString(x || '<empty/>', 'application/xml');
        if (doc.querySelector('parsererror'))
            throw Error('Invalid workbook XML');
        return doc;
    }, ss = [...xml(files['xl/sharedStrings.xml']).getElementsByTagNameNS('*', 'si')].map(e => [...e.getElementsByTagNameNS('*', 't')].map(x => x.textContent).join('')), rels = {};
    for (let e of xml(files['xl/_rels/workbook.xml.rels']).getElementsByTagNameNS('*', 'Relationship'))
        rels[e.getAttribute('Id')] = e.getAttribute('Target');
    let sheets = [];
    for (let e of xml(files['xl/workbook.xml']).getElementsByTagNameNS('*', 'sheet')) {
        let target = rels[e.getAttribute('r:id')];
        if (!target)
            continue;
        let path = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
        let doc = xml(files[path]), rows = [];
        for (let row of doc.getElementsByTagNameNS('*', 'row')) {
            let ri = +row.getAttribute('r') - 1;
            if (ri < 0 || ri >= 5000)
                throw Error('Worksheet exceeds 5,000 rows');
            let out = rows[ri] ??= [];
            for (let c of row.getElementsByTagNameNS('*', 'c')) {
                let ref = c.getAttribute('r') || '', letters = ref.match(/^[A-Z]+/)?.[0] || 'A', idx = [...letters].reduce((a, l) => a * 26 + l.charCodeAt(0) - 64, 0) - 1;
                if (idx >= 150)
                    throw Error('Worksheet exceeds 150 columns');
                let t = c.getAttribute('t'), val = c.getElementsByTagNameNS('*', 'v')[0]?.textContent ?? '';
                if (t === 's')
                    val = ss[+val] ?? '';
                else if (t === 'inlineStr')
                    val = [...c.getElementsByTagNameNS('*', 't')].map(x => x.textContent).join('');
                if (t === 'e')
                    val = '#EXCEL_ERROR';
                if (c.getElementsByTagNameNS('*', 'f').length && val === '')
                    val = '#UNCACHED_FORMULA';
                out[idx] = val;
            }
        }
        sheets.push({ name: e.getAttribute('name'), rows: Array.from({ length: rows.length }, (_, i) => Array.from(rows[i] || [], x => x ?? '')) });
    }
    if (!sheets.length)
        throw Error('No readable sheets');
    return sheets;
}
function setRaw(rows, name) {
    if (!rows.length || rows.length > 5000 || Math.max(...rows.map(r => r.length)) > 150)
        throw Error('Use 1–5,000 rows and up to 150 columns');
    H.raw = rows;
    H.name = name;
    H.header = 0;
    H.rows = [];
    H.issues = [];
    H.confirm = false;
    H.aliases = {};
    H.templateName = '';
    H.tab = 'mapping';
    inferMapping();
    render();
}
function hubPaste() {
    try {
        let t = document.getElementById('hubPaste').value;
        H.rawText = t;
        H.sheets = [];
        setRaw(parseDelimited(t), 'Pasted data');
    }
    catch (e) {
        notify(e.message, true);
    }
}
async function hubFile(el) {
    let file = el.files[0];
    if (!file)
        return;
    try {
        if (file.size > 15e6)
            throw Error('File too large');
        H.sheets = /\.xlsx$/i.test(file.name) ? await readXlsx(file) : [{ name: 'Data', rows: parseDelimited(await file.text()) }];
        H.sheet = 0;
        H.fileName = file.name;
        setRaw(H.sheets[0].rows, file.name + ' / ' + H.sheets[0].name);
    }
    catch (e) {
        notify(e.message, true);
    }
}
function hubSheet(i) {
    H.sheet = +i;
    setRaw(H.sheets[i].rows, H.fileName + ' / ' + H.sheets[i].name);
}
function inferMetric(x) {
    let n = norm(x);
    let groups = { si: ['si', 'salesin', 'sellin', 'siactual', 'livraisons', 'sellinactual'], so: ['so', 'salesout', 'sellout', 'retailsales', 'ventesconsommateurs', 'soactual', 'selloutactual'], st: ['st', 'sellthrough', 'stactual'], closing: ['stock', 'stockqty', 'inventory', 'closinginventory', 'stockfin', 'channelinventory', 'closingstock'], forecast: ['forecast', 'soforecast', 'selloutforecast', 'previsions'], request: ['request', 'supplyrequest', 'demandrequest'], brand: ['brandprice', 'brandunitprice'], retail: ['retailprice', 'retailunitprice'], rebate: ['rebate', 'unitrebate'], promo: ['promotion', 'promo'] };
    return Object.keys(groups).find(k => groups[k].includes(n)) || '';
}
function resolveSKU(x) {
    return H.aliases[norm(x)] || nIdentity(D, H.channel, x);
}
function getWeek(x) {
    let s = String(x ?? '').trim(), m = s.match(/^(?:(\d{4})[- ]?)?W(?:EEK)?\s*(\d{1,2})$/i);
    if (m)
        return allweeks.find(w => week(w) === `${m[1] || H.year}-W${m[2].padStart(2, '0')}`);
    let date;
    if (/^\d{4}-\d{2}-\d{2}$/.test(s))
        date = new Date(s + 'T00:00:00Z');
    else if (/^\d{5}(?:\.0+)?$/.test(s))
        date = new Date(Date.UTC(1899, 11, 30) + Number(s) * 86400000);
    if (date && !isNaN(date)) {
        let w = Math.floor((date.getTime() - BASE_DAY) / (7 * 86400000));
        if (allweeks.includes(w))
            return w;
    }
    return undefined;
}
function colCount() {
    return Math.max(1, ...H.raw.map(r => r.length));
}
function hdr(i) {
    return H.raw[H.header]?.[i] ?? '';
}
function signature() {
    return H.layout + '|' + H.header + '|' + Array.from({ length: colCount() }, (_, i) => norm(hdr(i)) + (H.layout === 'products' ? '/' + norm(H.raw[H.header + 1]?.[i]) : '')).join('|');
}
function inferMapping() {
    let n = colCount(), head = Array.from({ length: n }, (_, i) => norm(hdr(i)));
    H.map = {};
    H.skuCol = Math.max(0, head.findIndex(x => ['sku', 'product', 'productname', 'material', 'model', 'article'].includes(x)));
    let wi = head.findIndex(x => ['week', 'calendarweek', 'date', 'period', 'semaine'].includes(x));
    H.weekCol = wi >= 0 ? wi : H.layout === 'products' ? 0 : 1;
    H.metricCol = 1;
    let product = '';
    for (let i = 0; i < n; i++) {
        if (H.layout === 'long')
            H.map[i] = i === H.skuCol || i === H.weekCol ? '' : inferMetric(hdr(i));
        else if (H.layout === 'products') {
            product = hdr(i) || product;
            H.map[i] = { sku: product, metric: i === H.weekCol ? '' : inferMetric(H.raw[H.header + 1]?.[i]) };
        }
        else
            H.map[i] = { week: hdr(i), metric: '' };
    }
    let t = D.hub.templates.find(t => t.channel === H.channel && t.signature === signature());
    if (t) {
        Object.assign(H, clone(t.config));
        H.templateName = t.name;
    }
}
function setHub(k, v) {
    H[k] = v;
    if (['layout', 'header', 'channel'].includes(k))
        inferMapping();
    render();
}
function selectOpts(list, value) {
    return list.map(([v, t]) => opt(String(v), t, String(value))).join('');
}
function hubMapping() {
    let n = colCount(), cols = Array.from({ length: n }, (_, i) => [i, `${i + 1}: ${String(hdr(i)).slice(0, 55) || '(blank)'}`]), metricOpts = [['', 'Ignore / not mapped'], ...Object.entries(MET)], productOpts = [['', 'Select SKU'], ...skus.map(s => [s.id, s.name])];
    let aliases = new Set();
    if (H.layout === 'products') {
        for (let i = 0; i < n; i++)
            if (H.map[i]?.metric)
                aliases.add(H.map[i].sku);
    }
    else
        for (let r of H.raw.slice(H.header + 1))
            if (r[H.skuCol])
                aliases.add(r[H.skuCol]);
    let unknown = [...aliases].filter(x => !resolveSKU(x));
    return panel('01 · Source configuration', `<div class="panelbody"><div class="filters"><div class="field"><label>Channel</label><select onchange="setHub('channel',this.value)">${selectOpts(channels.map(c => [c.id, c.name]), H.channel)}</select></div><div class="field"><label>Table layout</label><select onchange="setHub('layout',this.value)">${selectOpts([['long', 'Rows: SKU + week / metrics as columns'], ['weeks', 'Rows: SKU + metric / weeks as columns'], ['products', 'Rows: week / products × metrics (2 headers)']], H.layout)}</select></div><div class="field"><label>Header row (1-based)</label><input type="number" min="1" max="${Math.min(H.raw.length, 50)}" value="${H.header + 1}" onchange="setHub('header',Math.max(0,Math.min(H.raw.length-1,+this.value-1)))"></div><div class="field"><label>Year for Wxx</label><select onchange="setHub('year',+this.value)">${selectOpts([[2026, 2026], [2027, 2027]], H.year)}</select></div>${H.sheets.length > 1 ? `<div class="field"><label>Worksheet</label><select onchange="hubSheet(this.value)">${selectOpts(H.sheets.map((s, i) => [i, s.name]), H.sheet)}</select></div>` : ''}</div><p class="muted">${esc(H.name)} · ${H.raw.length} rows · ${n} columns ${H.templateName ? '· Template matched: ' + esc(H.templateName) : ''}</p></div>` + table(['Row', ...Array.from({ length: n }, (_, i) => 'Column ' + (i + 1))], H.raw.slice(0, 8).map((r, i) => [i + 1, ...Array.from({ length: n }, (_, j) => esc(r[j] ?? ''))]))) + panel('02 · Column and dimension mapping', `<div class="panelbody"><div class="filters">${H.layout !== 'products' ? `<div class="field"><label>SKU column</label><select onchange="setHub('skuCol',+this.value)">${selectOpts(cols, H.skuCol)}</select></div>` : ''}${H.layout !== 'weeks' ? `<div class="field"><label>Week column</label><select onchange="setHub('weekCol',+this.value)">${selectOpts(cols, H.weekCol)}</select></div>` : `<div class="field"><label>Metric column</label><select onchange="setHub('metricCol',+this.value)">${selectOpts(cols, H.metricCol)}</select></div>`}</div></div>` + table(['Source column', 'Header', 'Standard mapping'], cols.filter(([i]) => H.layout === 'products' ? i !== H.weekCol : H.layout === 'weeks' ? i !== H.skuCol && i !== H.metricCol : i !== H.skuCol && i !== H.weekCol).map(([i]) => [i + 1, esc(hdr(i)), H.layout === 'long' ? `<select onchange="H.map[${i}]=this.value;render()">${selectOpts(metricOpts, H.map[i])}</select>` : H.layout === 'weeks' ? `<input aria-label="Week mapping ${i}" value="${esc(H.map[i]?.week ?? hdr(i))}" onchange="H.map[${i}].week=this.value;render()">` : `<input aria-label="Product mapping ${i}" value="${esc(H.map[i]?.sku ?? '')}" onchange="H.map[${i}].sku=this.value;render()"> <select onchange="H.map[${i}].metric=this.value;render()">${selectOpts(metricOpts, H.map[i]?.metric)}</select>`])) + (H.layout === 'weeks' ? `<div class="panelbody muted">Metric row values are recognized using the metric dictionary (SI, SO, ST, Stock, Forecast, Request, etc.). Unknown metrics block import.</div>` : '')) + panel('03 · SKU identity confirmation', unknown.length ? table(['Unmatched product', 'Canonical SKU'], unknown.map((x, i) => [esc(x), `<select data-alias="${esc(norm(x))}" onchange="H.aliases[this.dataset.alias]=this.value;render()">${selectOpts(productOpts, '')}</select>`])) : `<div class="panelbody oktext">All mapped product names recognized. Exact SKU IDs and confirmed aliases are used.</div>`) + `<div class="panelbody"><button class="primary" onclick="hubValidate()">Preview & validate →</button></div>`;
}
function readValue(raw, f) {
    let s = String(raw ?? '').trim();
    if (s === '')
        return null;
    if (f === 'promo')
        return s.slice(0, 100);
    let n = Number(s.replace(/\s/g, '').replace(/,(?=\d{1,2}$)/, '.').replace(/,(?=\d{3}(?:\D|$))/g, ''));
    if (!Number.isFinite(n) || n < 0 || n > 1e8 || ((ACT.includes(f) || ['forecast', 'request'].includes(f)) && !Number.isInteger(n)))
        throw Error('Invalid numeric value: ' + s);
    return n;
}
function valueAt(d, c, s, w, f) {
    let k = key(c, s, w);
    if (ACT.includes(f)) {
        if (w < 0)
            return d.history[k][f];
        return actualCurrent(d, c, s)[f];
    }
    return d.plans[k]?.[f === 'forecast' ? 'so' : f] ?? null;
}
function applyHub(d, records, batchId) {
    let touched = new Set();
    for (let r of records) {
        let { c, s, w, f, v } = r, k = key(c, s, w);
        if (ACT.includes(f)) {
            if (w < 0) {
                if (f === 'closing')
                    d.hub.stockOverrides[k] = v;
                else
                    d.history[k][f] = v;
                touched.add(c + '|' + s);
            }
            else {
                (d.hub.current[k] ??= {})[f] = v;
            }
        }
        else
            d.plans[k][f === 'forecast' ? 'so' : f] = v;
        d.hub.lineage[k + '|' + f] = { batch: batchId, source: r.source, previous: r.old, value: v, time: now() };
    }
    for (let p of touched) {
        let [c, s] = p.split('|');
        refreshHistory(d, c, s);
    }
    d.stage = 'Draft';
}
function hubValidate() {
    let rec = [], issues = [], seen = new Set(), n = colCount(), err = (source, msg) => issues.push({ level: 'Error', source, msg }), warn = (source, msg) => issues.push({ level: 'Warning', source, msg }), start = H.header + (H.layout === 'products' ? 2 : 1);
    if (H.layout === 'long' && H.skuCol === H.weekCol)
        err('Mapping', 'SKU and week columns must differ');
    if (H.layout === 'weeks' && H.skuCol === H.metricCol)
        err('Mapping', 'SKU and metric columns must differ');
    let emit = (r, i, j, sku, ws, f) => {
        let raw = r[j];
        if (String(raw ?? '').trim() === '')
            return;
        let source = `R${i + 1}C${j + 1}`, s = resolveSKU(sku), w = getWeek(ws);
        if (!f) {
            err(source, 'Unknown metric');
            return;
        }
        if (!s) {
            err(source, 'Unknown SKU: ' + sku);
            return;
        }
        if (w === undefined) {
            err(source, 'Unknown / outside horizon week: ' + ws);
            return;
        }
        if (ACT.includes(f) && w > 0 || PLAN.includes(f) && w < 0) {
            err(source, 'Actuals require W48 or earlier / current W49; plan inputs require current or future week');
            return;
        }
        let k = key(H.channel, s, w) + '|' + f;
        if (seen.has(k)) {
            err(source, 'Duplicate business key: ' + k);
            return;
        }
        seen.add(k);
        try {
            let v = readValue(raw, f), old = valueAt(D, H.channel, s, w, f);
            if (v === null)
                return;
            rec.push({ c: H.channel, s, w, f, v, old, source });
            if (typeof old === 'number' && Math.abs(v - old) > Math.max(50, old * .5))
                warn(source, 'Change exceeds 50% and 50 units / value');
            if (w < 0 && v !== old)
                warn(source, 'Historical actual revision');
            if (w === 0 && f === 'si')
                warn(source, 'Overrides current-week POD actual total; reconcile with order ledger');
            if (w === 0 && f === 'closing')
                warn(source, 'Current-week stock snapshot is recorded for reference; full-week projection remains based on opening and planned flows');
        }
        catch (e) {
            err(source, e.message);
        }
    };
    for (let i = start; i < H.raw.length; i++) {
        let r = H.raw[i];
        if (!r.some(x => String(x ?? '').trim()))
            continue;
        for (let j = 0; j < n; j++) {
            if (H.layout === 'long') {
                if (j === H.skuCol || j === H.weekCol || !H.map[j])
                    continue;
                emit(r, i, j, r[H.skuCol], r[H.weekCol], H.map[j]);
            }
            else if (H.layout === 'weeks') {
                if (j === H.skuCol || j === H.metricCol)
                    continue;
                emit(r, i, j, r[H.skuCol], H.map[j]?.week, inferMetric(r[H.metricCol]));
            }
            else if (j !== H.weekCol && H.map[j]?.metric)
                emit(r, i, j, H.map[j].sku, r[H.weekCol], H.map[j].metric);
        }
    }
    if (H.layout === 'long') {
        for (let j = 0; j < n; j++) {
            if (j === H.skuCol || j === H.weekCol || H.map[j])
                continue;
            if (H.raw.slice(start).some(r => String(r[j] ?? '').trim() !== ''))
                warn('Column ' + (j + 1), 'Unmapped column ignored: ' + hdr(j));
        }
    }
    if (!rec.length)
        err('Batch', 'No valid records selected');
    let staged = clone(D);
    applyHub(staged, rec, 'PREVIEW');
    for (let [c, s] of [...new Set(rec.filter(r => r.w < 0).map(r => r.c + '|' + r.s))].map(x => x.split('|'))) {
        for (let w of past) {
            let h = staged.history[key(c, s, w)];
            if (h.closing < 0)
                warn(`${c}/${s}/${week(w)}`, 'Negative computed inventory; check SI/SO or provide stock snapshot');
            if (h.adjustment)
                warn(`${c}/${s}/${week(w)}`, 'Stock reconciliation adjustment ' + fmt(h.adjustment));
        }
    }
    H.rows = rec;
    H.issues = issues;
    H.tab = 'validation';
    H.confirm = false;
    render();
}
function hubCommit() {
    if (!needDraft())
        return;
    if (H.issues.some(x => x.level === 'Error') || !H.rows.length || !H.confirm) {
        notify('Resolve errors and confirm the preview.', true);
        return;
    }
    if (H.rows.some(r => valueAt(D, r.c, r.s, r.w, r.f) !== r.old)) {
        notify('Source values changed. Re-run validation.', true);
        return;
    }
    let id = 'IMP-' + Date.now();
    applyHub(D, H.rows, id);
    let tname = H.templateName.trim() || cname(H.channel) + ' · ' + H.layout;
    for (let [n, s] of Object.entries(H.aliases))
        if (s)
            D.hub.aliases[H.channel + '|' + n] = s;
    if (H.save) {
        let sig = signature(), existing = D.hub.templates.find(t => t.channel === H.channel && t.signature === sig), t = { name: tname, channel: H.channel, signature: sig, config: clone({ layout: H.layout, header: H.header, skuCol: H.skuCol, weekCol: H.weekCol, metricCol: H.metricCol, year: H.year, map: H.map }), version: (existing?.version || 0) + 1, time: now() };
        D.hub.templates = D.hub.templates.filter(x => x !== existing);
        D.hub.templates.push(t);
    }
    D.hub.batches.unshift({ id, name: H.name, channel: H.channel, time: now(), rows: clone(H.rows), warnings: H.issues.filter(x => x.level === 'Warning').length, template: H.save ? tname : '—', raw: clone(H.raw) });
    filter.v = 'draft';
    audit('Data Hub commit', `${id}: ${H.rows.length} records`);
    H.tab = 'history';
    notify('Committed ' + H.rows.length + ' records');
    H.rows = [];
    H.issues = [];
    H.confirm = false;
    render();
}
function hubValidation() {
    let errors = H.issues.filter(x => x.level === 'Error'), warnings = H.issues.filter(x => x.level === 'Warning'), preview = clone(D);
    applyHub(preview, H.rows, 'PREVIEW');
    let ps = channels.flatMap(c => skus.map(s => [c.id, s.id])), before = bpRows(D, ps), after = bpRows(preview, ps), delta = (f) => after.reduce((t, r, i) => t + r[f] - before[i][f], 0), stock = (d) => aggregate(d, ps).find(r => r.w === 0).closing;
    return `<div class="cards">${kpi('Valid records', fmt(H.rows.length))}${kpi('Blocking errors', errors.length, 'Must resolve', errors.length ? 'badtext' : 'oktext')}${kpi('Warnings', warnings.length, 'Review before commit')}${kpi('FY actual SO delta', fmt(delta('soActual')), 'SI delta ' + fmt(delta('siActual')))}</div>` + panel('Business impact preview', `<div class="panelbody">Country W49 projected closing stock: <strong>${fmt(stock(D))} → ${fmt(stock(preview))}</strong> · FY SO latest estimate change: <strong>${fmt(delta('soE'))}</strong>. No live values have changed.</div>`) + panel('Standardized records · before / after', table(['Source cell', 'Channel', 'SKU', 'Week', 'Metric', 'Current', 'Imported', 'Change'], H.rows.slice(0, 500).map(r => [r.source, cname(r.c), sname(r.s), week(r.w), MET[r.f], esc(r.old ?? '—'), esc(r.v), typeof r.v === 'number' && typeof r.old === 'number' ? fmt(r.v - r.old) : '—'])) + `<div class="panelbody muted">Showing up to 500 records of ${H.rows.length}. Blank cells never overwrite existing data.</div>`) + panel('Validation issues', table(['Severity', 'Source', 'Message'], H.issues.slice(0, 500).map(x => [pill(x.level, x.level === 'Error' ? 'bad' : 'warn'), esc(x.source), esc(x.msg)]))) + panel('Commit & save template', `<div class="panelbody"><label><input type="checkbox" ${H.save ? 'checked' : ''} onchange="H.save=this.checked"> Save mapping template</label> <input placeholder="Template name" value="${esc(H.templateName)}" onchange="H.templateName=this.value"><p><label><input type="checkbox" ${H.confirm ? 'checked' : ''} onchange="H.confirm=this.checked;document.getElementById('commitHub').disabled=!this.checked||${!!errors.length}"> I reviewed changes and warnings; update live data</label></p><button onclick="hubTab('mapping')">← Back to mapping</button> <button id="commitHub" class="primary" ${errors.length || !H.confirm ? 'disabled' : ''} onclick="hubCommit()">Commit ${H.rows.length} records</button></div>`);
}
function hubPage() {
    let tabs = [['inbox', 'Data Inbox'], ['po', 'Customer PO import'], ['stock', 'Warehouse stock intake'], ['mapping', 'Mapping Studio'], ['validation', 'Validation Center'], ['templates', 'Template Library'], ['history', 'Import History']];
    let nav = `<div class="hubtabs">${tabs.map(([id, n]) => `<button class="${H.tab === id ? 'primary' : ''}" ${(id === 'mapping' && !H.raw.length || id === 'validation' && !H.rows.length && !H.issues.length) ? 'disabled' : ''} onclick="hubTab(${jsArg(id)})">${n}</button>`).join('')}</div>`;
    let body = '';
    if (H.tab === 'inbox') {
        let completed = channels.filter(c => D.hub.batches.some(b => b.channel === c.id)).length;
        body = `<div class="cards">${kpi('Channels expected', channels.length)}${kpi('Channels imported', completed)}${kpi('Not yet imported', channels.length - completed)}${kpi('Committed batches', D.hub.batches.length)}</div>` + panel('Upload / paste sales tracker', `<div class="panelbody"><p class="muted">Paste cells directly from Excel or upload XLSX, CSV or TSV. Your raw input stays in this browser.</p><div class="filters"><div class="field"><label>Channel</label><select onchange="H.channel=this.value">${selectOpts(channels.map(c => [c.id, c.name]), H.channel)}</select></div><div class="field"><label>Layout hint (can change later)</label><select id="layoutHint" onchange="H.layout=this.value">${selectOpts([['long', 'Standard rows'], ['weeks', 'Horizontal weeks'], ['products', 'Product groups / two headers']], H.layout)}</select></div><div class="field"><label>Upload file</label><input type="file" accept=".xlsx,.csv,.tsv,.txt" onchange="hubFile(this)"></div></div><textarea id="hubPaste" class="hubpaste" placeholder="Paste Excel range here…" oninput="H.rawText=this.value">${esc(H.rawText)}</textarea><div class="actions"><button onclick="hubSample('long')">Sample: standard</button><button onclick="hubSample('weeks')">Sample: weekly matrix</button><button onclick="hubSample('products')">Sample: grouped products</button><span class="spacer"></span><button class="primary" onclick="hubPaste()">Identify pasted data →</button></div></div>`) + panel('Channel submission tracker · demo session', table(['Channel', 'Last batch', 'Status'], channels.map(c => {
            let b = D.hub.batches.find(b => b.channel === c.id);
            return [c.name, b ? new Date(b.time).toLocaleString() : '—', b ? pill('Committed', 'ok') : pill('Pending', 'warn')];
        })));
    }
    else if (H.tab === 'stock')
        body = nImportPanel();
    else if (H.tab === 'po')
        body = poPage();
    else if (H.tab === 'mapping')
        body = hubMapping();
    else if (H.tab === 'validation')
        body = hubValidation();
    else if (H.tab === 'templates')
        body = panel('Saved mapping templates', table(['Name', 'Channel', 'Layout', 'Version', 'Updated'], D.hub.templates.map(t => [esc(t.name), cname(t.channel), esc(t.config.layout), t.version, new Date(t.time).toLocaleString()]))) + panel('Confirmed SKU aliases', table(['Channel / alias (normalized)', 'SKU'], Object.entries(D.hub.aliases).map(([a, s]) => [esc(a), sname(s)])));
    else
        body = panel('Committed import batches', table(['Batch', 'Source', 'Channel', 'Records', 'Warnings', 'Template', 'Timestamp'], D.hub.batches.map(b => [`<button class="link" onclick="hubBatch(${jsArg(b.id)})">${b.id}</button>`, esc(b.name), cname(b.channel), b.rows.length, b.warnings, esc(b.template), new Date(b.time).toLocaleString()])));
    if (H.tab === 'history')
        body += poHistory();
    return head('Data Hub', 'Spreadsheet ingestion · mapping · validation · auditable commit', `<button onclick="hubReset()">+ New import</button>`) + nav + `<div class="banner">Customer purchase orders: <button onclick="hubTab('po')">Upload PDF / identify PO →</button> &nbsp; Regional capacity files: <button onclick="go('Supply Planning');capTab('import')">Upload & validate capacity →</button></div>` + body;
}
function hubBatch(id) {
    let b = D.hub.batches.find(b => b.id === id);
    drawer(id, `<p>${esc(b.name)} · ${cname(b.channel)}</p>` + table(['Cell', 'SKU', 'Week', 'Metric', 'Previous', 'Imported'], b.rows.slice(0, 500).map(r => [esc(r.source), sname(r.s), week(r.w), MET[r.f], esc(r.old ?? '—'), esc(r.v)])) + `<button onclick="exportRaw(${jsArg(id)})">↓ Export original data (CSV)</button>`);
}
function exportRaw(id) {
    let b = D.hub.batches.find(b => b.id === id);
    download(id + '-raw.csv', csv(b.raw));
}
