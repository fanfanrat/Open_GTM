// v0.4: quantity-fragment fulfillment workflow. ERP references are manually recorded, never written back.
const FX_DATE = MARKET.cutoff;
let FX = { tab: 'work', status: 'All', selected: [], date: FX_DATE, expanded: ['PO-DEMO-008'] };
const fxId = () => 'F-' + (globalThis.crypto?.randomUUID?.() || Date.now() + '-' + Math.random().toString(36).slice(2));
const fxSO = (o, p) => !!fxSORef(o, p);
const fxSORef = (o, p) => p?.sap || ((p?.stage === 'Delivered' || p?.stage === 'In transit' || p?.exec === 'DN Created') && o.sap && !['Pending', '—'].includes(o.sap) ? o.sap : '');
const fxPO = o => o.poRef || o.id;
const fxSL = p => p.sapSL || ((p.stage === 'Delivered' || p.stage === 'In transit') && !['PLANNED', 'Pending'].includes(p.sl) ? p.sl : '');
const fxPlan = p => 'PSL-' + p.id.replace(/^PO-DEMO-/, '').replace(/^PO-/, '');
const fxDate = (w, delta = 0) => new Date(BASE_DAY + (w * 7 + 4 + delta) * DAY_MS).toISOString().slice(0, 10);
function fxInit(d) {
    if (d.fulfillmentV4)
        return fxNormalize(d);
    d.fulfillmentV4 = true;
    let add = (id, c, s, qty, w, sap, parts) => d.orders.push({ id, c, s, qty, requested: w, sap, parts: parts.map((p, i) => ({ id: id + '-F' + i, qty: p.qty, stage: 'Unconfirmed', w, req: w, sl: 'Pending', dn: '', hawb: '', ...p })) });
    add('PO-DEMO-005', 'A', 'X1', 120, 0, 'Pending', [{ qty: 120 }]);
    add('PO-DEMO-006', 'B', 'X2', 180, 1, '51000006', [{ qty: 180 }]);
    add('PO-DEMO-007', 'C', 'E1', 250, 0, '51000007', [{ qty: 250, shortage: 'CAP_SHORTAGE', shortNote: 'Regional supply not confirmed' }]); // existing separately committed supply; not an extra residual allocation
    add('PO-DEMO-008', 'A', 'P1', 200, 0, 'Pending', [{ qty: 100, stage: 'Confirmed', sl: 'PLANNED', stockVerified: true, stockRef: 'DEMO-WMS-001' }, { qty: 60, stage: 'Confirmed', sl: 'PLANNED', w: 1 }, { qty: 40, shortage: 'CAP_SHORTAGE' }]);
    add('PO-DEMO-009', 'B', 'L1', 80, 0, '51000009', [{ qty: 80, stage: 'Confirmed', sl: '001', block: 'Credit hold', stockVerified: true, stockRef: 'DEMO-WMS-002' }]);
    add('PO-DEMO-010', 'C', 'P1', 90, 0, '51000010', [{ qty: 90, stage: 'Confirmed', sl: '001' }]);
    return fxNormalize(d);
}
function fxNormalize(d) {
    if (d.fulfillmentV041)
        return d;
    for (let o of d.orders) {
        for (let p of o.parts) {
            if (['Delivered', 'In transit'].includes(p.stage) || p.exec === 'DN Created' || p.exec === 'Pushed') {
                if (o.sap && !['Pending', '—'].includes(o.sap))
                    p.sap = o.sap;
                if (p.sl && !['Pending', 'PLANNED'].includes(p.sl))
                    p.sapSL = p.sl;
            }
            else {
                delete p.sap;
                delete p.sapSL;
                if (p.stage === 'Confirmed')
                    p.sl = 'PLANNED';
            }
        }
        o.sap = 'Pending';
    }
    d.fulfillmentV041 = true;
    return d;
}
function fxStatusManual(o, p, date = FX.date) {
    if (p.stage === 'Delivered')
        return 'Delivered';
    if (p.stage === 'In transit')
        return 'In Transit';
    if (p.exec === 'DN Created')
        return 'DN Created';
    if (p.exec === 'Pushed')
        return fxSO(o, p) ? 'Pushed' : 'SO Pending';
    if (p.block)
        return 'Blocked';
    if (p.stage === 'Unconfirmed')
        return p.shortage ? 'Shortage' : 'Not Scheduled';
    if ((p.pushDate || fxDate(p.w, -3)) > date)
        return 'Not Due';
    return p.stockVerified ? 'Ready to Push' : 'Stock Shortage';
}
function fxRows(d) {
    return d.orders.filter(o => pairs().some(([c, s]) => c === o.c && s === o.s) && JSON.stringify(o).toLowerCase().includes(orderSearch.toLowerCase())).flatMap(o => o.parts.map(p => ({ o, p, status: fxStatus(o, p) })));
}
const fxStatuses = ['SO Pending', 'Not Scheduled', 'Shortage', 'Not Due', 'Stock Shortage', 'Blocked', 'Ready to Push', 'Pushed', 'DN Created', 'In Transit', 'Delivered'];
const fxColor = s => ['Shortage', 'Stock Shortage', 'Blocked'].includes(s) ? 'bad' : ['Ready to Push', 'Delivered'].includes(s) ? 'ok' : ['SO Pending', 'Not Scheduled', 'SL Confirmation Pending'].includes(s) ? 'warn' : 'blue';
function fxTab(t) {
    FX.tab = t;
    FX.status = 'All';
    FX.selected = [];
    render();
}
function fxFilter(s) {
    FX.status = s;
    FX.selected = [];
    render();
}
function fxSelect(id, checked) {
    FX.selected = checked ? [...new Set([...FX.selected, id])] : FX.selected.filter(x => x !== id);
    render();
}
function fxActionForManual(o, p, status) {
    let a = { 'SO Pending': 'Record SO', 'Not Scheduled': 'Match supply', 'SL Confirmation Pending': 'Confirm SL', 'Shortage': 'Resolve shortage', 'Not Due': 'Review schedule', 'Stock Shortage': 'Verify stock', 'Blocked': 'Resolve block', 'Ready to Push': 'Prepare push', 'Pushed': 'Record DN', 'DN Created': 'Record PGI', 'In Transit': 'Record POD', 'Delivered': 'View details' };
    return `<button class="small" onclick="fxDetail(${jsArg(o.id)},${jsArg(p.id)})">${a[status]}</button>`;
}
function fxVisible(d) {
    return fxRows(d).filter(x => FX.tab === 'inbox' ? (!x.p.exec && !['Delivered', 'In transit'].includes(x.p.stage)) : FX.tab === 'book' ? x.status !== 'Delivered' : FX.tab === 'schedule' ? (!x.p.exec && !['Delivered', 'In transit'].includes(x.p.stage)) : FX.tab === 'ship' ? ['SO Pending', 'Pushed', 'DN Created', 'In Transit', 'Delivered'].includes(x.status) : x.status !== 'Delivered').filter(x => FX.status === 'All' || x.status === FX.status);
}
function fxToggle(id) {
    FX.expanded = FX.expanded.includes(id) ? FX.expanded.filter(x => x !== id) : [...FX.expanded, id];
    render();
}
function fxTree(d, list) {
    let os = [...new Set(list.map(x => x.o))].sort((a, b) => Number(FX.expanded.includes(b.id)) - Number(FX.expanded.includes(a.id))), allowed = new Set(list.map(x => x.p.id));
    return `<div class="scroll"><table class="fxtree"><thead><tr>${['', 'PO / SKU / schedule line', 'Channel', 'Qty', 'Unmatched', 'Requested SI', 'Expected SI', 'Push date', 'SO / ERP SL', 'Queue', 'Action'].map(h => '<th>' + h + '</th>').join('')}</tr></thead><tbody>${os.map(o => {
        let un = o.parts.filter(p => p.stage === 'Unconfirmed').reduce((n, p) => n + p.qty, 0), pod = orderstats(o).delivered, open = FX.expanded.includes(o.id), rows = [`<tr class="fxparent"><td></td><td><button class="link" aria-expanded="${open}" onclick="fxToggle(${jsArg(o.id)})">${open ? '▾' : '▸'} ${esc(fxPO(o))} · ${esc(o.s)}</button><br><span class="muted">${esc(sname(o.s))} · ${o.parts.filter(p => p.stage !== 'Unconfirmed').length} matched fragments</span></td><td>${cname(o.c)}</td><td><b>${fmt(o.qty)}</b></td><td class="${un ? 'badtext' : ''}">${fmt(un)}</td><td>${week(o.requested)}</td><td colspan="3"><span class="fxsegments">${o.parts.map(p => `<i style="flex:${p.qty};background:${p.stage === 'Unconfirmed' ? '#d97706' : p.stage === 'Delivered' ? '#087f77' : '#6495c8'}"></i>`).join('')}</span><span class="muted">Matched ${fmt(o.qty - un)} · POD ${fmt(pod)} · Open ${fmt(o.qty - pod)}</span></td><td>${pill(pod === o.qty ? 'Delivered' : un ? 'Open / unmatched' : 'Scheduled / executing', un ? 'warn' : 'blue')}</td><td><button class="small" onclick="fxOpenOrder(${jsArg(o.id)})">Details</button></td></tr>`];
        if (open) {
            let pp = [...o.parts].sort((a, b) => (a.stage === 'Unconfirmed') - (b.stage === 'Unconfirmed') || a.w - b.w);
            for (let p of pp) {
                let st = fxStatus(o, p), unmatched = p.stage === 'Unconfirmed';
                rows.push(`<tr class="fxchild ${allowed.has(p.id) ? '' : 'fxcontext'}"><td><input type="checkbox" ${FX.selected.includes(p.id) ? 'checked' : ''} ${!editable() || st !== 'Ready to Push' || !allowed.has(p.id) ? 'disabled' : ''} onchange="fxSelect(${jsArg(p.id)},this.checked)"></td><td><span class="fxbranch">↳</span> <button class="link" onclick="fxDetail(${jsArg(o.id)},${jsArg(p.id)})">${unmatched ? 'Unmatched balance' : esc(fxPlan(p))}</button><br><span class="muted fxindent">${unmatched ? esc(p.shortage || 'Awaiting supply match') : esc(p.capId || p.resourceId || 'Committed supply')}</span></td><td></td><td>${fmt(p.qty)}</td><td>${unmatched ? fmt(p.qty) : '—'}</td><td>${week(p.req)}</td><td>${unmatched ? '—' : week(p.w)}</td><td>${p.stage === 'Confirmed' ? esc(p.pushDate || fxDate(p.w, -3)) : '—'}</td><td>${esc(fxSORef(o, p) || '—')} / ${esc(fxSL(p) || '—')}</td><td>${pill(st, fxColor(st))}</td><td>${fxActionFor(o, p, st)}</td></tr>`);
            }
        }
        return rows.join('');
    }).join('') || '<tr><td colspan="11" class="empty">No records in this view.</td></tr>'}</tbody></table></div>`;
}
function fulfillmentPage(d) {
    let all = fxRows(d), tabs = [['work', 'Delivery workbench'], ['inbox', 'PO inbox'], ['book', 'Open order book'], ['schedule', 'Schedule line planning'], ['ship', 'Shipment tracking'], ['performance', 'Delivery performance']], active = all.filter(x => x.status !== 'Delivered'), qty = rs => rs.reduce((a, x) => a + x.p.qty, 0), list = fxVisible(d), counts = s => qty(all.filter(x => x.status === s));
    let nav = `<div class="hubtabs">${tabs.map(([t, n]) => `<button class="${FX.tab === t ? 'primary' : ''}" onclick="fxTab('${t}')">${n}</button>`).join('')}</div>`, body = '';
    if (FX.tab === 'performance') {
        let closed = all.filter(x => x.status === 'Delivered'), on = closed.filter(({ p }) => p.w <= p.req);
        body = `<div class="cards">${kpi('Delivered units', fmt(qty(closed)))}${kpi('On-time delivered units', pct(qty(closed) ? qty(on) / qty(closed) : null), 'Weekly due date basis · not full OTIF')}${kpi('Open units', fmt(qty(active)))}${kpi('Late projected units', fmt(qty(active.filter(({ p }) => p.w > p.req && p.stage !== 'Unconfirmed'))))}</div>` + panel('Order event history', table(['Time', 'Operation', 'Details'], d.audit.filter(a => a.op.startsWith('Fulfillment')).map(a => [esc(a.time), esc(a.op), esc(a.detail)])));
    }
    else {
        body = `<div class="fxstats">${['Not Scheduled', 'Shortage', 'Not Due', 'Stock Shortage', 'Blocked', 'Ready to Push', 'SO Pending', 'Pushed'].map(st => `<button class="fxstat ${FX.status === st ? 'chosen' : ''}" onclick="fxFilter('${FX.status === st ? 'All' : st}')"><span>${st === 'SO Pending' ? 'Pushed · SO pending' : st}</span><b class="${fxColor(st) === 'bad' ? 'badtext' : fxColor(st) === 'ok' ? 'oktext' : ''}">${fmt(counts(st))}</b><small>units</small></button>`).join('')}</div><div class="banner">Customer PO → planned schedule line → physical stock check → push → record SAP SO → DN / PGI / POD. Expand a PO × SKU to see every schedule line and unmatched quantity. ERP references are recorded only after push.</div>` + panel('PO × SKU · ' + fmt(list.length) + ' matching fragments', `<div class="panelbody fxcontrols"><input placeholder="Search PO / SO / SKU / DN" value="${esc(orderSearch)}" onchange="orderSearch=this.value;FX.selected=[];render()"><select onchange="fxFilter(this.value)">${['All', ...fxStatuses].map(st => opt(st, st === 'SO Pending' ? 'Pushed · SO pending' : st, FX.status)).join('')}</select><label>Execution date <input type="date" min="2026-11-30" max="2026-12-06" value="${FX.date}" onchange="fxSetDate(this.value)"></label><button onclick="FX.expanded=[...new Set(fxVisible(view()).map(x=>x.o.id))];render()">Expand all</button><button onclick="FX.expanded=[];render()">Collapse all</button><label><input type="checkbox" onchange="fxSelectAll(this.checked)" ${list.some(x => x.status === 'Ready to Push') && list.filter(x => x.status === 'Ready to Push').every(x => FX.selected.includes(x.p.id)) ? 'checked' : ''} ${!editable() ? 'disabled' : ''}> Select ready (matching)</label><button ${!editable() || !FX.selected.length ? 'disabled' : ''} onclick="fxBatchPush()" class="primary">${D.erp?.mode === 'mock' ? 'Queue mock push' : 'Record push'} (${FX.selected.length})</button><button onclick="fxExportPush()">Export ready list</button></div>` + fxTree(d, list));
    }
    return head('Order fulfillment center', 'PO × SKU · planned schedules · daily push · shipment tracking', `<button onclick="fxExportOrders()">↓ Export ledger</button><button ${!editable() ? 'disabled' : ''} onclick="nPreview()">Auto-match orders</button><button class="primary" ${!editable() ? 'disabled' : ''} onclick="fxNewPO()">+ Register PO / SKU</button>`) + filterbar() + nav + body + `<div class="banner">Demo calendar: W49 (Nov 30–Dec 6, 2026). Actual POD is recorded in this open week only. Dates and stock evidence are synthetic; no SAP/WMS writeback.</div>`;
}
function fxSetDate(v) {
    if (v >= '2026-11-30' && v <= '2026-12-06') {
        FX.date = v;
        FX.selected = [];
        render();
    }
}
function fxSelectAll(v) {
    let rows = fxVisible(view()).filter(x => x.status === 'Ready to Push');
    FX.selected = v ? rows.map(x => x.p.id) : [];
    render();
}
function fxFind(oid, pid) {
    let o = D.orders.find(o => o.id === oid);
    return [o, o?.parts.find(p => p.id === pid)];
}
function fxLog(o, p, event, detail = '') {
    p.events ??= [];
    p.events.push({ time: now(), date: FX.date, event, detail });
    change('Fulfillment · ' + event, o.id + ' / ' + p.id + ' · ' + detail);
}
function fxDone(o, p, event, detail) {
    fxLog(o, p, event, detail);
    fxDetail(o.id, p.id);
    notify(event + ' recorded locally');
}
function fxNewPO() {
    if (!needDraft())
        return;
    drawer('Register customer PO', `<p>New PO consumes demand; it does not create physical supply or an ERP sales order.</p><form onsubmit="event.preventDefault();fxRegister(this)"><div class="formgrid"><div class="field"><label>Customer PO reference</label><input name="ref" required maxlength="60" pattern="[A-Za-z0-9._/-]+"></div><div class="field"><label>Channel</label><select name="c">${channels.map(c => opt(c.id, c.name, filter.c)).join('')}</select></div><div class="field"><label>SKU</label><select name="s">${skus.map(s => opt(s.id, s.name, filter.s)).join('')}</select></div><div class="field"><label>Quantity</label><input type="number" name="q" required min="1" max="1000000"></div><div class="field"><label>Requested SI week</label><select name="w">${future.map(w => opt(w, week(w), filter.w)).join('')}</select></div></div><p><button class="primary">Register PO</button></p></form>`);
}
function fxRegister(f) {
    if (!needDraft())
        return;
    let v = Object.fromEntries(new FormData(f)), q = +v.q, w = +v.w, ref = v.ref.trim();
    if (!/^[A-Za-z0-9._/\-]{1,60}$/.test(ref) || !Number.isInteger(q) || q < 1 || q > 1000000 || !future.includes(w) || !channels.some(c => c.id === v.c) || !skus.some(s => s.id === v.s) || D.orders.some(o => fxPO(o) === ref && o.c === v.c && o.s === v.s)) {
        notify('Invalid or duplicate PO × SKU for this channel', true);
        return;
    }
    let o = { id: D.orders.some(o => o.id === ref) ? 'PO-LINE-' + fxId() : ref, poRef: ref, c: v.c, s: v.s, qty: q, requested: w, sap: 'Pending', parts: [{ id: fxId(), qty: q, stage: 'Unconfirmed', sl: 'Pending', w, req: w, dn: '', hawb: '' }] };
    D.orders.push(o);
    FX.tab = 'inbox';
    FX.status = 'All';
    fxDone(o, o.parts[0], 'PO registered', q + ' units');
}
function fxSupplyCandidates(o, p) {
    return D.resources.filter(r => r.s === o.s && future.includes(r.w) && (D.network.allowLate || r.eta <= nDue(o, p))).map(r => ({ r, a: D.alloc.find(a => a.r === r.id && a.c === o.c) })).filter(({ r, a }) => a && a.qty > 0 && r.qty > 0).sort((a, b) => a.r.eta.localeCompare(b.r.eta));
}
function fxDetailManual(oid, pid) {
    let o = view().orders.find(o => o.id === oid), p = o?.parts.find(p => p.id === pid);
    if (!p)
        return;
    let st = fxStatus(o, p), can = editable(), un = p.stage === 'Unconfirmed', pre = p.stage === 'Confirmed' && !p.exec, opts = fxSupplyCandidates(o, p), btn = (label, action) => `<button class="small" onclick="${action}">${label}</button>`, args = `${jsArg(oid)},${jsArg(pid)}`, form = (action, fields, label) => `<form onsubmit="event.preventDefault();${action}(${args},this)">${fields}<p><button class="primary">${label}</button></p></form>`, field = (label, name, val = '', type = 'text', extra = '') => `<div class="field"><label>${label}</label><input type="${type}" name="${name}" value="${esc(val)}" required ${extra}></div>`;
    let b = '';
    if (can) {
        if (p.exec === 'Pushed' && !fxSO(o, p))
            b += panel('ERP sales order · after push', `<div class="panelbody">${form('fxRecordSO', field('SAP SO reference', 'ref') + `<div class="field"><label>ERP schedule line (optional)</label><input name="sl" maxlength="30"></div>`, 'Record existing SO')}</div>`);
        if (un) {
            b += panel('Match allocated supply', `<div class="panelbody">${opts.length ? form('fxMatch', `<div class="field"><label>Channel allocated resource</label><select name="r">${opts.map(({ r, a }) => opt(r.id, r.eta + ' · ' + fmt(Math.min(r.qty, a.qty)) + ' units · ' + nLoc[r.loc], '')).join('')}</select></div>` + field('Match quantity', 'qty', Math.min(p.qty, opts[0].a.qty), 'number', `min="1" max="${p.qty}"`), 'Match planned supply') : 'No allocated supply. Request additional capacity or allocation.'}<p><button class="primary" onclick="nPreview(${jsArg(oid)})">Auto-match PO (preview)</button></p><p>${btn('Request supply / flag shortage', `fxShortageDialog(${args})`)}</p></div>`);
        }
        if (pre) {
            b += panel('Schedule & warehouse readiness', `<div class="panelbody">${form('fxConfirmSL', `<div class="field"><label>Expected SI week</label><select name="w">${future.map(w => opt(w, week(w), p.w)).join('')}</select></div>` + field('Push date', 'push', p.pushDate || fxDate(p.w, -3), 'date'), 'Save planned dates')}${form('fxVerifyStock', field('WMS / warehouse reservation reference', 'ref', p.stockRef || '') + field('Physically verified quantity', 'qty', p.qty, 'number', `min="1" max="${p.qty}"`), 'Confirm reserved physical stock')}<div class="actions">${p.stockVerified ? btn('Clear stock confirmation', `fxClearStock(${args})`) : ''}${p.qty > 1 ? btn('Split fragment', `fxSplitDialog(${args})`) : ''}${btn('Flag / clear block', `fxBlockDialog(${args})`)}${st === 'Ready to Push' ? btn(D.erp?.mode === 'mock' ? 'Queue mock push' : 'Record push', `fxPushOne(${args})`) : ''}</div></div>`);
        }
        if (p.exec === 'Pushed' && fxSO(o, p))
            b += panel('Delivery document', `<div class="panelbody">${form('fxDN', field('Existing DN reference', 'ref'), 'Record DN')}</div>`);
        if (p.exec === 'DN Created')
            b += panel('Goods issue', `<div class="panelbody">${form('fxPGI', field('Shipment / HAWB reference', 'ref'), 'Record PGI / in transit')}</div>`);
        if (p.stage === 'In transit')
            b += panel('Shipment update / POD', `<div class="panelbody">${form('fxETA', `<div class="field"><label>New ETA week</label><select name="w">${future.map(w => opt(w, week(w), p.w)).join('')}</select></div>`, 'Update ETA')}${form('fxPOD', field('POD evidence reference', 'ref'), 'Record POD in W49')}</div>`);
    }
    drawer(fxPO(o) + ' · ' + o.s + ' · ' + (un ? 'Unmatched balance' : fxPlan(p)), `<p class="muted">${cname(o.c)} · ${sname(o.s)} · ${fmt(p.qty)} units · ${pill(st, fxColor(st))}</p><div class="cards" style="grid-template-columns:repeat(2,1fr)">${kpi('PO quantity', fmt(o.qty))}${kpi('Open quantity', fmt(orderstats(o).open))}${kpi('Requested week', week(p.req))}${kpi('Expected SI', p.stage === 'Unconfirmed' ? '—' : week(p.w))}</div><p>SO: ${esc(fxSORef(o, p) || '— (after push)')} · ERP SL: ${esc(fxSL(p) || '—')}<br>DN: ${esc(p.dn || '—')} · HAWB: ${esc(p.hawb || '—')}<br>Stock evidence: ${esc(p.stockRef || '—')} · Capacity: ${esc(p.capId || p.resourceId || '—')}<br>Supply source: ${esc(p.resourceId || '—')} · Earliest / planned POD: ${esc(p.etaDate || '—')}<br>Reason / block: ${esc(p.shortage || '—')} / ${esc(p.block || '—')}</p>${b}<div class="actions"><button onclick="fxOpenOrder(${jsArg(o.id)})">← PO × SKU summary</button>${o.parts.map(x => btn(fmt(x.qty) + ' · ' + fxStatus(o, x), `fxDetail(${jsArg(o.id)},${jsArg(x.id)})`)).join('')}</div>${panel('Fragment history', table(['Date', 'Event', 'Detail'], (p.events || []).map(e => [esc(e.date), esc(e.event), esc(e.detail)])))}<button onclick="jump('PSI Workspace','${o.c}','${o.s}',${o.requested})">Related PSI →</button>`);
}
function fxRecordSO(oid, pid, f) {
    if (!needDraft() || !ensureUnlocked(oid, pid))
        return;
    let [o, p] = fxFind(oid, pid), ref = f.ref.value.trim(), sl = f.sl?.value.trim() || '';
    if (!p || p.exec !== 'Pushed' || fxSO(o, p) || !ref || ['Pending', '—'].includes(ref)) {
        notify('Record the push first; a valid ERP SO is required', true);
        return;
    }
    p.sap = ref;
    p.sapSL = sl;
    fxDone(o, p, 'SO reference recorded', ref);
}
function fxSplit(o, p, q) {
    if (q === p.qty)
        return p;
    if (!Number.isInteger(q) || q < 1 || q >= p.qty)
        throw Error('Invalid quantity');
    p.qty -= q;
    let np = { ...clone(p), id: fxId(), qty: q };
    o.parts.push(np);
    return np;
}
function fxMatch(oid, pid, f) {
    if (!needDraft() || !ensureUnlocked(oid, pid))
        return;
    let [o, p] = fxFind(oid, pid), q = +f.qty.value, r = D.resources.find(r => r.id === f.r.value), a = D.alloc.find(a => a.r === r?.id && a.c === o?.c);
    if (!p || p.stage !== 'Unconfirmed' || !r || r.s !== o.s || !a || !Number.isInteger(q) || q < 1 || q > Math.min(p.qty, r.qty, a.qty) || !future.includes(r.w) || (!D.network.allowLate && r.eta > nDue(o, p))) {
        notify('Invalid match or delivery outside policy', true);
        return;
    }
    let np = nApplyMatch(D, o, p, r, q, q);
    fxDone(o, np, 'Supply matched', r.id + ' · ' + q + ' units · earliest POD ' + r.eta);
}
function fxConfirmSL(oid, pid, f) {
    if (!needDraft() || !ensureUnlocked(oid, pid))
        return;
    let [o, p] = fxFind(oid, pid), w = +f.w.value, push = f.push.value;
    if (!p || p.stage !== 'Confirmed' || p.exec || !future.includes(w) || !push || push > fxDate(w) || ((p.capId || p.resourceId) && w < p.w)) {
        notify('Invalid schedule; pegged supply cannot be moved earlier here', true);
        return;
    }
    if (p.w !== w) {
        p.stockVerified = false;
        p.stockRef = '';
    }
    Object.assign(p, { sl: 'PLANNED', w, pushDate: push, etaDate: p.etaDate && nWeek(p.etaDate) === w ? p.etaDate : fxDate(w) });
    p.shortage = w > p.req ? 'SUPPLY_DELAY' : '';
    fxDone(o, p, 'Planned dates saved', week(w));
}
function fxVerifyStock(oid, pid, f) {
    if (!needDraft() || !ensureUnlocked(oid, pid))
        return;
    let [o, p] = fxFind(oid, pid), q = +f.qty.value, ref = f.ref.value.trim();
    if (!p || p.stage !== 'Confirmed' || p.exec || !ref || !Number.isInteger(q) || q < 1 || q > p.qty || p.w > 0 || D.resources.find(r => r.id === p.resourceId)?.loc !== 'FR') {
        notify('Only physically received France stock and current-week planned supply can be verified; future capacity is not physical stock', true);
        return;
    }
    if (p.stockVerified) {
        notify('Clear existing stock confirmation first', true);
        return;
    }
    if (D.orders.some(o => o.parts.some(x => x !== p && x.stockVerified && x.stockRef === ref))) {
        notify('Reservation reference already in use; record a distinct warehouse allocation', true);
        return;
    }
    let np = fxSplit(o, p, q);
    np.stockVerified = true;
    np.stockRef = ref;
    fxDone(o, np, 'Physical stock verified', ref + ' · ' + q + ' units');
}
function fxClearStock(oid, pid) {
    if (!needDraft() || !ensureUnlocked(oid, pid))
        return;
    let [o, p] = fxFind(oid, pid);
    if (!p || p.exec || p.stage !== 'Confirmed')
        return;
    p.stockVerified = false;
    p.stockRef = '';
    fxDone(o, p, 'Stock confirmation cleared', '');
}
function fxSplitDialog(oid, pid) {
    let [o, p] = fxFind(oid, pid);
    drawer('Split fulfillment fragment', `<form onsubmit="event.preventDefault();fxSplitAction(${jsArg(oid)},${jsArg(pid)},this.qty.value)"><div class="field"><label>Quantity to separate</label><input name="qty" type="number" min="1" max="${p.qty - 1}" required></div><p><button class="primary">Split</button></p></form>`);
}
function fxSplitAction(oid, pid, v) {
    if (!needDraft() || !ensureUnlocked(oid, pid))
        return;
    let [o, p] = fxFind(oid, pid), q = +v;
    if (!p || p.stage !== 'Confirmed' || p.exec || p.stockVerified || !Number.isInteger(q) || q < 1 || q >= p.qty) {
        notify('Clear stock verification before splitting; only unpushed confirmed fragments can split', true);
        return;
    }
    let np = fxSplit(o, p, q);
    fxDone(o, np, 'Fragment split', q + ' units');
}
function fxShortageDialog(oid, pid) {
    drawer('Request additional supply', `<form onsubmit="event.preventDefault();fxShortage(${jsArg(oid)},${jsArg(pid)},this)"><div class="field"><label>Reason</label><select name="reason">${['CAP_SHORTAGE', 'NOT_ALLOCATED', 'SUPPLY_DELAY', 'STOCK_SHORTAGE', 'STOCK_BLOCKED', 'DEMAND_SPIKE'].map(x => opt(x, x, '')).join('')}</select></div><div class="field"><label>Note</label><input name="note" required></div><p><button class="primary">Create planning action</button></p></form>`);
}
function fxShortage(oid, pid, f) {
    if (!needDraft() || !ensureUnlocked(oid, pid))
        return;
    let [o, p] = fxFind(oid, pid);
    if (!p || p.stage !== 'Unconfirmed')
        return;
    p.shortage = f.reason.value;
    p.shortNote = f.note.value;
    D.actions.push({ id: 'ACT-' + fxId(), title: 'Supply request ' + oid + ' / ' + p.qty + ' units', owner: 'Country Planning', due: p.req, state: 'Open', note: p.shortage + ' · ' + p.shortNote });
    fxDone(o, p, 'Shortage escalated', p.shortage + ' · ' + p.shortNote);
}
function fxBlockDialog(oid, pid) {
    let [o, p] = fxFind(oid, pid);
    drawer('Delivery block', `<form onsubmit="event.preventDefault();fxBlock(${jsArg(oid)},${jsArg(pid)},this.reason.value)"><div class="field"><label>Block reason (blank to clear)</label><input name="reason" value="${esc(p.block || '')}"></div><p><button class="primary">Save</button></p></form>`);
}
function fxBlock(oid, pid, v) {
    if (!needDraft() || !ensureUnlocked(oid, pid))
        return;
    let [o, p] = fxFind(oid, pid);
    if (!p || p.exec || p.stage !== 'Confirmed')
        return;
    p.block = v.trim();
    fxDone(o, p, 'Delivery block updated', p.block || 'Cleared');
}
function fxPushOneManual(oid, pid) {
    if (!needDraft())
        return;
    let [o, p] = fxFind(oid, pid);
    if (!p || fxStatus(o, p) !== 'Ready to Push') {
        notify('Not eligible for push', true);
        return;
    }
    p.exec = 'Pushed';
    fxDone(o, p, 'Push recorded', FX.date);
}
function fxBatchPushManual() {
    if (!needDraft())
        return;
    let rs = fxRows(D).filter(x => FX.selected.includes(x.p.id));
    if (!rs.length || rs.length !== FX.selected.length || rs.some(x => x.status !== 'Ready to Push')) {
        notify('Selection changed; select eligible lines again', true);
        return;
    }
    if (!uiConfirm('Record push for ' + rs.length + ' fragments? No ERP action will be sent.'))
        return;
    for (let { o, p } of rs) {
        p.exec = 'Pushed';
        p.events ??= [];
        p.events.push({ time: now(), date: FX.date, event: 'Push recorded', detail: 'Batch' });
    }
    FX.selected = [];
    change('Fulfillment · batch push', rs.map(x => x.o.id + '/' + x.p.id).join(', '));
    notify('Batch push recorded');
}
function fxDNManual(oid, pid, f) {
    if (!needDraft())
        return;
    let [o, p] = fxFind(oid, pid), ref = f.ref.value.trim();
    if (!p || p.exec !== 'Pushed' || !fxSO(o, p) || !ref) {
        notify('Record the SO after push before DN', true);
        return;
    }
    p.dn = ref;
    p.exec = 'DN Created';
    fxDone(o, p, 'DN recorded', ref);
}
function fxPGIManual(oid, pid, f) {
    if (!needDraft())
        return;
    let [o, p] = fxFind(oid, pid), ref = f.ref.value.trim();
    if (!p || p.exec !== 'DN Created' || !ref || !p.stockVerified)
        return;
    p.hawb = ref;
    let r = D.resources.find(r => r.id === p.resourceId);
    if (!r || r.loc !== 'FR') {
        notify('No France warehouse reservation', true);
        return;
    }
    D.network.moves.unshift({ id: 'MOV-' + fxId(), source: p.id, sku: o.s, from: 'FR', to: 'CUSTOMER', date: FX.date, qty: p.qty, ref });
    p.stage = 'In transit';
    p.exec = 'PGI';
    fxDone(o, p, 'PGI recorded', ref);
}
function fxETA(oid, pid, f) {
    if (!needDraft() || !ensureUnlocked(oid, pid))
        return;
    let [o, p] = fxFind(oid, pid), w = +f.w.value;
    if (!p || p.stage !== 'In transit' || !future.includes(w))
        return;
    p.w = w;
    fxDone(o, p, 'ETA updated', week(w));
}
function fxPOD(oid, pid, f) {
    if (!needDraft() || !ensureUnlocked(oid, pid))
        return;
    let [o, p] = fxFind(oid, pid), ref = f.ref.value.trim();
    if (!p || p.stage !== 'In transit' || !ref)
        return;
    D.network.moves.unshift({ id: 'MOV-' + fxId(), source: p.id, sku: o.s, from: 'CUSTOMER', to: 'Channel ' + o.c, date: FX.date, qty: p.qty, ref });
    p.stage = 'Delivered';
    p.exec = 'POD';
    p.w = 0;
    p.podRef = ref;
    fxDone(o, p, 'POD recorded', ref);
    if (D.hub.current[key(o.c, o.s, 0)]?.si != null)
        notify('POD saved; imported SI remains authoritative. Reconcile through Data Hub.', true);
}
function fxExportPush() {
    let rs = fxVisible(view()).filter(x => x.status === 'Ready to Push');
    download('GTM_Push_List.csv', csv([['PO', 'planned_schedule', 'channel', 'SKU', 'qty', 'push_date'], ...rs.map(({ o, p }) => [fxPO(o), fxPlan(p), o.c, o.s, p.qty, p.pushDate || fxDate(p.w, -3)])]));
}
function fxExportOrders() {
    download('GTM_Fulfillment.csv', csv([['PO', 'fragment', 'channel', 'SKU', 'SO', 'SL', 'qty', 'queue', 'requested_week', 'ETA', 'DN', 'HAWB', 'POD', 'stock_evidence', 'reason'], ...fxRows(view()).map(({ o, p, status }) => [fxPO(o), p.id, o.c, o.s, fxSORef(o, p), fxSL(p), p.qty, status, week(p.req), p.stage === 'Unconfirmed' ? '' : week(p.w), p.dn, p.hawb, p.podRef, p.stockRef, p.shortage || p.block])]));
}
// Route existing order deep-links to the richer fragment drawer.
function fxOpenOrder(id) {
    let o = view().orders.find(o => o.id === id);
    if (!o)
        return;
    let un = o.parts.filter(p => p.stage === 'Unconfirmed').reduce((n, p) => n + p.qty, 0);
    drawer(fxPO(o) + ' · ' + o.s, `<p class="muted">${cname(o.c)} · ${sname(o.s)} · requested ${week(o.requested)}</p><div class="cards" style="grid-template-columns:repeat(2,1fr)">${kpi('PO qty', fmt(o.qty))}${kpi('Matched', fmt(o.qty - un))}${kpi('Unmatched', fmt(un))}${kpi('Delivered', fmt(orderstats(o).delivered))}</div><div class="fxsegments">${o.parts.map(p => `<i style="flex:${p.qty};background:${p.stage === 'Unconfirmed' ? '#d97706' : p.stage === 'Delivered' ? '#087f77' : '#6495c8'}"></i>`).join('')}</div>${panel('Schedule lines & unmatched balance', table(['Line', 'Qty', 'Expected SI', 'Status', 'SO / SL', 'Action'], [...o.parts].sort((a, b) => (a.stage === 'Unconfirmed') - (b.stage === 'Unconfirmed') || a.w - b.w).map(p => [p.stage === 'Unconfirmed' ? 'Unmatched balance' : esc(fxPlan(p)), fmt(p.qty), p.stage === 'Unconfirmed' ? '—' : week(p.w), pill(fxStatus(o, p), fxColor(fxStatus(o, p))), esc(fxSORef(o, p) || '—') + ' / ' + esc(fxSL(p) || '—'), fxActionFor(o, p, fxStatus(o, p))])))}<button onclick="jump('PSI Workspace','${o.c}','${o.s}',${o.requested})">Related PSI →</button>`);
}
function orderDetail(id) {
    fxOpenOrder(id);
}
