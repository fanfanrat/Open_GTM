// Customer PO intake. A deliberately limited local PDF text reader, not OCR.
const poFresh = () => ({ name: '', raw: '', ref: '', c: '', rows: [], issues: [], review: false, validated: false, notice: '', source: 'Text paste' });
let PI = poFresh();
const poSampleText = 'PURCHASE ORDER\nPO Number: PO-PDF-2026-001\nCustomer: Operator A\nOrder Date: 2026-12-02\nItem | SKU | Quantity | Requested Delivery Date | Unit Price\n10 | X1 | 120 | 2026-12-11 | 340.00\n20 | P1 | 80 | 2026-12-18 | 550.00\nTotal quantity: 200';
function poDirty() {
    PI.validated = false;
    PI.review = false;
    PI.issues = [];
    document.getElementById('poCommit')?.setAttribute('disabled', '');
    document.getElementById('poReviewed')?.removeAttribute('checked');
    let e = document.getElementById('poReviewed');
    if (e)
        e.checked = false;
    let v = document.getElementById('poValidation');
    if (v)
        v.textContent = 'Changes made. Preview & validate again before importing.';
        uiLocalize(v);
}
function poSet(k, v) {
    PI[k] = v;
    poDirty();
}
function poRow(i, k, v) {
    PI.rows[i][k] = v;
    poDirty();
}
function poAdd() {
    PI.rows.push({ source: 'Manual', external: '', s: '', q: '', date: '', price: '' });
    poDirty();
    render();
}
function poRemove(i) {
    PI.rows.splice(i, 1);
    poDirty();
    render();
}
function poSku(x) {
    return nIdentity(D, PI.c, x);
}
function poDate(s) {
    let m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m)
        return null;
    let t = new Date(s + 'T00:00:00Z');
    if (isNaN(t) || t.toISOString().slice(0, 10) !== s)
        return null;
    let w = Math.floor((+t - BASE_DAY) / 604800000);
    return future.includes(w) ? w : null;
}
function poIdentify() {
    let t = PI.raw;
    PI.ref = (t.match(/(?:\bPO\s*(?:number|no\.?|reference|#)|purchase\s*order\s*(?:number|no\.?|reference|#)|(?:n[°o.]\s*)?commande)\s*[:#]?\s*([A-Za-z0-9][A-Za-z0-9._/\-]{1,59})/i) || [])[1] || PI.ref;
    let c = channels.find(c => t.toLowerCase().includes(c.name.toLowerCase()));
    if (c)
        PI.c = c.id;
    let rows = [];
    for (let [i, line] of t.split(/\r?\n/).entries()) {
        let cells = line.trim().split(/\s*\|\s*|\t+| {2,}/).filter(Boolean);
        let m = line.trim().match(/^(\d{1,5})\s+([A-Za-z0-9._/-]+)\s+(\d+)\s+(\d{4}-\d{2}-\d{2})(?:\s+([\d.,]+))?$/);
        if (cells.length < 4 && m)
            cells = m.slice(1).filter(x => x !== undefined);
        if (cells.length >= 4 && /^\d+$/.test(cells[0]) && /^\d[\d ,]*$/.test(cells[2]) && /^\d{4}-\d{2}-\d{2}$/.test(cells[3]))
            rows.push({ source: 'Line ' + (i + 1) + ' / item ' + cells[0], external: cells[1], s: poSku(cells[1]), q: cells[2].replace(/[ ,]/g, ''), date: cells[3], price: cells[4] || '' });
    }
    PI.rows = rows;
    PI.notice = rows.length ? `${rows.length} candidate item(s). Check every line against the original PO.` : 'No supported item layout detected. Add rows manually or paste a table with Item | SKU | Quantity | YYYY-MM-DD | Unit Price.';
    poDirty();
    render();
}
function poSample() {
    PI = poFresh();
    PI.name = 'Synthetic sample (text)';
    PI.raw = poSampleText;
    poIdentify();
}
function poBytes(a) {
    let s = '';
    for (let i = 0; i < a.length; i += 32768)
        s += String.fromCharCode(...a.subarray(i, i + 32768));
    return s;
}
function poAscii85(s) {
    let out = [], group = [];
    for (let c of s.replace(/\s/g, '').replace(/^<~/, '').replace(/~>$/, '')) {
        if (c === 'z' && !group.length) {
            out.push(0, 0, 0, 0);
            continue;
        }
        if (c < '!' || c > 'u')
            throw Error('Unsupported ASCII85 stream');
        group.push(c.charCodeAt(0) - 33);
        if (group.length === 5) {
            let v = group.reduce((a, b) => a * 85 + b, 0);
            out.push(v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
            group = [];
        }
    }
    if (group.length) {
        let n = group.length;
        while (group.length < 5)
            group.push(84);
        let v = group.reduce((a, b) => a * 85 + b, 0);
        out.push(...[v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255].slice(0, n - 1));
    }
    return new Uint8Array(out);
}
function poDecodeString(s) {
    let b = [];
    if (s[0] === '<') {
        let h = s.slice(1, -1).replace(/\s/g, '');
        if (h.length % 2)
            h += '0';
        for (let i = 0; i < h.length; i += 2)
            b.push(parseInt(h.slice(i, i + 2), 16));
    }
    else {
        for (let i = 1; i < s.length - 1; i++) {
            let c = s[i];
            if (c === '\\') {
                c = s[++i];
                if (/[0-7]/.test(c)) {
                    let o = c;
                    while (o.length < 3 && /[0-7]/.test(s[i + 1] || 'x'))
                        o += s[++i];
                    b.push(parseInt(o, 8));
                    continue;
                }
                if (c === '\n' || c === '\r') {
                    if (c === '\r' && s[i + 1] === '\n')
                        i++;
                    continue;
                }
                c = ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' })[c] || c;
            }
            b.push(c.charCodeAt(0) & 255);
        }
    }
    if (b.includes(0))
        throw Error('Unsupported composite font encoding; paste extracted text manually');
    return new TextDecoder('windows-1252').decode(new Uint8Array(b));
}
function poTextOps(s) {
    let lines = [], x = 0, y = 0, lx = 0, ly = 0, leading = 12, ops = [], runs = [];
    let flush = () => {
        if (runs.length) {
            lines.push(...runs);
            runs = [];
        }
    };
    for (let block of s.matchAll(/\bBT\b([\s\S]*?)\bET\b/g)) {
        x = y = lx = ly = 0;
        ops = [];
        for (let m of block[1].matchAll(/\((?:\\[\s\S]|[^\\()])*\)|<(?!<)[0-9A-Fa-f\s]+>|\[(?:[^\]]|\\\])*\]|[-+]?(?:\d*\.\d+|\d+)|\/?[A-Za-z][A-Za-z0-9]*|T\*|['"]/g)) {
            let t = m[0];
            if (t[0] === '(' || t[0] === '<' || t[0] === '[' || t[0] === '/' || /^[-+\d.]/.test(t)) {
                ops.push(t);
                continue;
            }
            let n = ops.map(Number);
            if (t === 'Tm' && n.length >= 6) {
                x = lx = n.at(-2);
                y = ly = n.at(-1);
            }
            else if (t === 'Td' || t === 'TD') {
                lx += n.at(-2) || 0;
                ly += n.at(-1) || 0;
                x = lx;
                y = ly;
                if (t === 'TD')
                    leading = -(n.at(-1) || 0);
            }
            else if (t === 'TL')
                leading = n.at(-1) || 12;
            else if (t === 'T*' || t === "'" || t === '"') {
                ly -= leading;
                y = ly;
                x = lx;
            }
            if (['Tj', 'TJ', "'", '"'].includes(t)) {
                let p = ops.at(-1) || '', v = p[0] === '[' ? [...p.matchAll(/\((?:\\[\s\S]|[^\\()])*\)|<(?!<)[0-9A-Fa-f\s]+>/g)].map(z => poDecodeString(z[0])).join('') : p[0] === '(' || p[0] === '<' ? poDecodeString(p) : '';
                if (v.trim()) {
                    runs.push({ x, y, v });
                    x += v.length * 5;
                }
            }
            ops = [];
        }
        flush();
    }
    let groups = [];
    for (let r of lines) {
        let g = groups.find(g => Math.abs(g.y - r.y) < 2);
        if (!g) {
            g = { y: r.y, items: [] };
            groups.push(g);
        }
        g.items.push(r);
    }
    return groups.sort((a, b) => b.y - a.y).map(g => g.items.sort((a, b) => a.x - b.x).map(r => r.v).join('  ')).join('\n');
}
async function poExtractPdf(file) {
    if (file.size > 10e6)
        throw Error('PDF exceeds 10 MB limit');
    let bytes = new Uint8Array(await file.arrayBuffer()), s = poBytes(bytes);
    if (!s.startsWith('%PDF-'))
        throw Error('Not a PDF');
    if (/\/Encrypt\b/.test(s))
        throw Error('Encrypted PDF is not supported');
    if (/\/ToUnicode\b|\/Subtype\s*\/Type0\b/.test(s))
        throw Error('PDF uses a composite/custom font; paste text copied from a PDF reader instead');
    let objs = new Map();
    for (let m of s.matchAll(/(?:^|[\r\n])\s*(\d+)\s+\d+\s+obj\b([\s\S]*?)endobj/g))
        objs.set(+m[1], m[2]);
    let pages = [...objs.values()].filter(b => /\/Type\s*\/Page\b/.test(b)), texts = [];
    for (let p of pages) {
        let cm = p.match(/\/Contents\s*(\[[\s\S]*?\]|\d+\s+\d+\s+R)/);
        if (!cm)
            continue;
        let refs = [...cm[1].matchAll(/(\d+)\s+\d+\s+R/g)].map(m => +m[1]);
        let content = '';
        for (let id of refs) {
            let o = objs.get(id) || '', m = o.match(/\bstream\r?\n/);
            if (!m)
                continue;
            let start = m.index + m[0].length, dict = o.slice(0, m.index), end = o.lastIndexOf('endstream'), len = dict.match(/\/Length\s+(\d+)\b(?!\s+\d+\s+R)/);
            let b = Uint8Array.from(o.slice(start, len ? start + Number(len[1]) : end).replace(len ? /$^/ : /\r?\n$/, ''), c => c.charCodeAt(0));
            let filters = (dict.match(/\/Filter\s*(\[[^\]]+\]|\/\w+)/) || [])[1] || '';
            for (let f of filters.matchAll(/\/(\w+)/g)) {
                if (f[1] === 'ASCII85Decode' || f[1] === 'A85')
                    b = poAscii85(poBytes(b));
                else if (f[1] === 'FlateDecode' || f[1] === 'Fl') {
                    let reader = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate')).getReader(), chunks = [], size = 0;
                    while (true) {
                        let { value, done } = await reader.read();
                        if (done)
                            break;
                        size += value.length;
                        if (size > 10e6) {
                            await reader.cancel();
                            throw Error('Expanded stream too large');
                        }
                        chunks.push(value);
                    }
                    b = new Uint8Array(size);
                    let offset = 0;
                    for (let c of chunks) {
                        b.set(c, offset);
                        offset += c.length;
                    }
                }
                else
                    throw Error('Unsupported PDF compression: ' + f[1]);
            }
            content += '\n' + poBytes(b);
        }
        let text = poTextOps(content);
        if (text.trim())
            texts.push(text);
    }
    if (!texts.length)
        throw Error('No readable text layer found. Scanned PDFs, compressed object streams and complex layouts require manual text entry or OCR outside this demo.');
    return texts.join('\n\n');
}
async function poFile(el) {
    let file = el.files[0];
    if (!file)
        return;
    let state = PI = poFresh();
    state.name = file.name;
    state.source = 'PDF text layer';
    state.notice = 'Reading PDF locally…';
    render();
    try {
        let raw = await poExtractPdf(file);
        if (PI !== state)
            return;
        PI.raw = raw;
        poIdentify();
    }
    catch (e) {
        if (PI !== state)
            return;
        PI.notice = e.message;
        PI.source = 'Manual fallback';
        render();
        notify(e.message, true);
    }
}
function poValidate() {
    let errors = [], warnings = [], seen = new Set();
    let ref = PI.ref.trim();
    if (!/^[A-Za-z0-9._/\-]{1,60}$/.test(ref))
        errors.push('Enter a valid PO reference (letters, digits, . _ / -).');
    if (!channels.some(c => c.id === PI.c))
        errors.push('Select customer channel.');
    if (!PI.rows.length)
        errors.push('Add at least one PO item.');
    if (PI.rows.length > 200)
        errors.push('Maximum 200 item rows per batch.');
    for (let [i, r] of PI.rows.entries()) {
        let label = 'Row ' + (i + 1), q = Number(r.q), w = poDate(r.date), k = r.s;
        if (!skus.some(s => s.id === r.s))
            errors.push(label + ': select canonical SKU.');
        if (!Number.isInteger(q) || q < 1 || q > 1000000)
            errors.push(label + ': invalid quantity.');
        if (w === null)
            errors.push(label + ': date must be valid and inside the 26-week plan.');
        if (r.price !== '' && (!Number.isFinite(Number(r.price)) || Number(r.price) < 0))
            errors.push(label + ': invalid optional unit price.');
        if (seen.has(k))
            errors.push(label + ': repeated SKU; consolidate after checking delivery dates (split-date PO import not yet supported).');
        seen.add(k);
        if (D.orders.some(o => fxPO(o).toUpperCase() === ref.toUpperCase() && o.c === PI.c && o.s === r.s))
            errors.push(label + ': PO × SKU already exists. Import will not overwrite it.');
    }
    if (D.orders.some(o => fxPO(o).toUpperCase() === ref.toUpperCase() && o.c === PI.c))
        warnings.push('PO reference already exists in this channel; only new SKUs can be added.');
    let total = PI.raw.match(/total\s+(?:quantity|qty|units)\s*[:]?\s*([\d, ]+)/i);
    if (total && Number(total[1].replace(/[ ,]/g, '')) !== PI.rows.reduce((a, r) => a + Number(r.q || 0), 0))
        errors.push('Extracted total quantity does not match reviewed items.');
    warnings.push('Verify all item lines, customer, quantities and requested dates against the original PDF; automatic extraction may omit or misread items. No SO or supply allocation is created.');
    PI.issues = [...errors.map(msg => ({ level: 'Error', msg })), ...warnings.map(msg => ({ level: 'Warning', msg }))];
    PI.validated = true;
    PI.review = false;
    render();
    return !errors.length;
}
function poCommit() {
    if (!needDraft() || !PI.validated || !PI.review || PI.issues.some(x => x.level === 'Error'))
        return;
    let ref = PI.ref.trim();
    if (PI.rows.some(r => D.orders.some(o => fxPO(o).toUpperCase() === ref.toUpperCase() && o.c === PI.c && o.s === r.s))) {
        poValidate();
        return;
    }
    let id = 'POIMP-' + fxId(), orders = PI.rows.map(r => {
        let w = poDate(r.date), q = Number(r.q);
        return { id: 'PO-LINE-' + fxId(), poRef: ref, c: PI.c, s: r.s, qty: q, requested: w, sap: 'Pending', poImport: { batch: id, file: PI.name, source: r.source, externalSKU: r.external, requestedDate: r.date, unitPrice: r.price === '' ? null : Number(r.price) }, parts: [{ id: fxId(), qty: q, stage: 'Unconfirmed', sl: 'Pending', w, req: w, dn: '', hawb: '' }] };
    });
    D.orders.push(...orders);
    D.hub.poBatches ??= [];
    D.hub.poBatches.unshift({ id, ref, c: PI.c, name: PI.name || 'Pasted text', source: PI.source, raw: PI.raw, rows: clone(PI.rows), time: now(), total: orders.reduce((a, o) => a + o.qty, 0) });
    change('Fulfillment · PO import', ref + ' · ' + orders.length + ' SKU lines · ' + id);
    PI = poFresh();
    H.tab = 'po';
    render();
    notify('PO imported. Open PO inbox to match supply.');
}
function poBatch(id) {
    let b = (D.hub.poBatches || []).find(b => b.id === id);
    if (!b)
        return;
    drawer('PO import · ' + b.ref, `<p>${esc(b.name)} · ${esc(b.source)} · ${esc(b.time)}</p>` + table(['Source', 'Original SKU', 'Canonical SKU', 'Quantity', 'Requested date', 'Unit price'], b.rows.map(r => [esc(r.source), esc(r.external), esc(r.s), esc(r.q), esc(r.date), esc(r.price)])) + `<pre style="white-space:pre-wrap;max-height:300px;overflow:auto">${esc(b.raw)}</pre>`);
}
function poHistory() {
    return panel('Customer PO import history', table(['PO / batch', 'Channel', 'Source', 'SKU lines', 'Units', 'Imported'], (D.hub.poBatches || []).map(b => [`<button class="link" onclick="poBatch(${jsArg(b.id)})">${esc(b.ref)}</button>`, cname(b.c), esc(b.name), b.rows.length, fmt(b.total), esc(b.time)])));
}
function poPage() {
    let errors = PI.issues.filter(x => x.level === 'Error').length, total = PI.rows.reduce((a, r) => a + (Number(r.q) || 0), 0);
    let field = (k, v, i, type = 'text') => `<input type="${type}" aria-label="${k} row ${i + 1}" value="${esc(v)}" onchange="poRow(${i},'${k}',this.value)" ${type === 'number' ? 'min="0" step="any"' : ''} style="width:100%;min-width:80px">`;
    return `<div class="banner">Customer PO intake · local text-layer extraction, human review and batch commit. No ERP SO, schedule allocation or SI actual is created. Scans and complex PDF encodings require pasted text/manual entry. Use fictional data only.</div>` + panel('01 · Source document', `<div class="panelbody"><div class="filters"><div class="field"><label>Upload customer PDF</label><input type="file" accept=".pdf,application/pdf" onchange="poFile(this)"></div><button onclick="poSample()">Load sample text</button><button onclick="PI=poFresh();render()">New PO import</button></div><p class="muted">${esc(PI.name || 'No file selected')} · ${esc(PI.notice)}</p><textarea id="poRaw" class="hubpaste" placeholder="Paste PO text copied from a PDF reader, or enter manually…" oninput="poSet('raw',this.value)">${esc(PI.raw)}</textarea><div class="actions"><button class="primary" onclick="poIdentify()">Identify PO & item lines →</button></div></div>`) + panel('02 · Confirm order header & items', `<div class="panelbody"><div class="filters"><div class="field"><label>Customer PO reference</label><input value="${esc(PI.ref)}" onchange="poSet('ref',this.value)" maxlength="60"></div><div class="field"><label>Customer / channel</label><select onchange="poSet('c',this.value)">${selectOpts([['', 'Select channel'], ...channels.map(c => [c.id, c.name])], PI.c)}</select></div><div class="field"><label>Reviewed total (units)</label><b>${fmt(total)}</b></div></div><p class="muted">Suggested layout: item number | customer SKU | quantity | ISO requested date | optional unit price. Price is reference only, not a BP price update.</p></div>` + table(['Source line', 'Customer SKU', 'Canonical SKU', 'Quantity', 'Requested delivery', 'Unit price (optional)', ''], PI.rows.map((r, i) => [esc(r.source), field('external', r.external, i), `<select aria-label="SKU row ${i + 1}" onchange="poRow(${i},'s',this.value)">${selectOpts([['', 'Select SKU'], ...skus.map(s => [s.id, s.name])], r.s)}</select>`, field('q', r.q, i, 'number'), field('date', r.date, i, 'date'), field('price', r.price, i, 'number'), `<button onclick="poRemove(${i})">Remove</button>`])) + `<div class="panelbody"><button onclick="poAdd()">+ Add item manually</button> <button class="primary" onclick="poValidate()">Preview & validate →</button></div>`) + panel('03 · Validation & commit', `<div class="panelbody" id="poValidation">${PI.validated ? `${errors ? '<b class="badtext">' + errors + ' blocking error(s)</b>' : '<b class="oktext">Ready for review</b>'} · ${PI.rows.length} SKU lines · ${fmt(total)} units · all initially unmatched` : 'Validate the reviewed order first.'}</div>` + (PI.validated ? table(['Severity', 'Message'], PI.issues.map(x => [pill(x.level, x.level === 'Error' ? 'bad' : 'warn'), esc(x.msg)])) : '') + `<div class="panelbody"><label><input id="poReviewed" type="checkbox" ${PI.review ? 'checked' : ''} ${!PI.validated || errors ? 'disabled' : ''} onchange="PI.review=this.checked;document.getElementById('poCommit').disabled=!this.checked||!PI.validated"> I checked the complete PO against the original document.</label><p><button id="poCommit" class="primary" ${!PI.validated || errors || !PI.review ? 'disabled' : ''} onclick="poCommit()">Commit PO to order inbox</button> <button onclick="filter={c:'all',s:'all',w:2,v:'draft'};orderSearch='';go('Order Tracker');fxTab('inbox')">Open PO inbox →</button></p></div>`) + poHistory();
}
