// Supply Planning: independent capacity source, residual resource, explicit order pegging.
function initV3(d) {
    if (d.cap)
        return d;
    d.cap = { lead: 3, lines: [], requests: [], versions: [], imports: [], bp: {} };
    for (let r of d.resources.filter(r => r.w >= 2)) {
        d.cap.lines.push({ id: 'CAP-' + r.s + '-' + (r.w - 3), s: r.s, pw: r.w - 3, qty: r.qty, r: r.id });
        r.type = 'Capacity-derived residual';
    }
    for (let c of channels)
        for (let s of skus)
            for (let m = 0; m < 3; m++) {
                let ws = future.filter(w => weekMonth(w)[0] === 2027 && weekMonth(w)[1] === m);
                let req = ws.reduce((a, w) => a + d.plans[key(c.id, s.id, w)].request, 0), so = ws.reduce((a, w) => a + d.plans[key(c.id, s.id, w)].so, 0);
                d.cap.bp[key(c.id, s.id, m)] = { si: Math.round(req * 1.03), so: Math.round(so * 1.05) };
            }
    d.cap.versions.push({ id: 'CAP-V1', time: now(), note: 'Initial regional capacity feedback', lead: 3, lines: clone(d.cap.lines) });
    for (let v of d.versions) {
        v.cap = clone(d.cap);
        v.resources = clone(d.resources);
    }
    return d;
}
let psiExtended = false;
let CAP = { tab: 'monthly', month: 2, paste: '', preview: [], errors: [], raw: [], source: 'Pasted capacity', confirmed: false };
function capTab(t) {
    CAP.tab = t;
    render();
}
function capLines(d) {
    return d.cap.lines.filter(l => filter.s === 'all' || filter.s === l.s);
}
function pegged(d, l) {
    return d.orders.flatMap(o => o.parts).filter(p => p.capId === l.id).reduce((a, p) => a + p.qty, 0);
}
function capResource(d, l) {
    return d.resources.find(r => r.id === l.r);
}
function capApply(d, l, q) {
    let r = capResource(d, l), locked = pegged(d, l);
    if (r.loc !== 'CAP')
        throw Error('Capacity already became physical stock');
    if (q < locked)
        throw Error('Confirmed order quantities are protected: ' + locked + ' units');
    l.qty = q;
    r.qty = q - locked;
    let rem = r.qty;
    for (let c of channels) {
        let a = d.alloc.find(a => a.r === r.id && a.c === c.id);
        if (a) {
            a.qty = Math.min(a.qty, rem);
            rem -= a.qty;
        }
    }
}
function capRecord(d, note) {
    d.cap.versions.unshift({ id: 'CAP-V' + (d.cap.versions.length + 1), time: now(), note, lead: d.cap.lead, lines: clone(d.cap.lines), ...(d.network ? { routes: clone(d.network.routes), sourceDates: d.resources.map(r => ({ id: r.id, loc: r.loc, eta: r.eta, route: r.route, w: r.w })) } : {}) });
}
function capEdit(id, v) {
    if (!needDraft())
        return;
    let l = D.cap.lines.find(x => x.id === id), q = +v;
    if (String(v).trim() === '' || !Number.isInteger(q) || q < 0 || q > 1e8) {
        notify('Invalid capacity', true);
        render();
        return;
    }
    let r = capResource(D, l), old = l.qty;
    if (r.loc !== 'CAP') {
        notify('Capacity already became physical stock; use inventory movements', true);
        render();
        return;
    }
    if (q < pegged(D, l)) {
        notify('Capacity cannot be below pegged confirmed orders', true);
        render();
        return;
    }
    if (q - pegged(D, l) < allocated(D, r.id) && !uiConfirm('Reduce unpegged channel allocations to fit revised capacity? A, B, C priority order is used in this demo.')) {
        render();
        return;
    }
    capApply(D, l, q);
    capRecord(D, 'Regional feedback revision: ' + id);
    change('Capacity revision', id + ' ' + old + ' → ' + q);
    notify('Capacity updated · PSI recalculated');
}
function leadEdit(v) {
    if (!needDraft())
        return;
    let n = +v;
    if (![2, 3, 4, 5].includes(n))
        return;
    let days = n * 7 - D.network.routes.LOCAL.days;
    if (days < 0) {
        notify('Local route exceeds requested end-to-end lead', true);
        render();
        return;
    }
    nChangeRoute('AIR', days, D.network.routes.AIR.cost);
}
function reqWeeks(m) {
    return future.filter(w => weekMonth(w)[0] === 2027 && weekMonth(w)[1] === m);
}
function capDemand(d, s, w) {
    return channels.reduce((a, c) => a + (d.plans[key(c.id, s, w)]?.request || 0), 0);
}
function countrySupply(d, s, w) {
    let res = d.resources.filter(r => r.s === s && r.w === w).reduce((a, r) => a + r.qty, 0), ord = channels.reduce((a, c) => a + parts(d, c.id, s).filter(p => ['In transit', 'Confirmed', 'Delivered'].includes(p.stage) && p.w === w).reduce((b, p) => b + p.qty, 0), 0);
    return res + ord;
}
function capNeed(d, s, w) {
    let existing = d.resources.filter(r => r.s === s && r.w === w && r.loc !== 'CAP').reduce((a, r) => a + r.qty, 0), ord = channels.reduce((a, c) => a + parts(d, c.id, s).filter(p => ['In transit', 'Confirmed', 'Delivered'].includes(p.stage) && p.w === w && (!p.capId || d.resources.find(r => r.id === p.resourceId)?.loc !== 'CAP')).reduce((b, p) => b + p.qty, 0), 0);
    return Math.max(0, capDemand(d, s, w) - existing - ord);
}
function monthlyRows(d, m) {
    let ws = reqWeeks(m);
    return skus.filter(s => filter.s === 'all' || s.id === filter.s).map(s => {
        let demand = ws.reduce((a, w) => a + capDemand(d, s.id, w), 0), supply = ws.reduce((a, w) => a + countrySupply(d, s.id, w), 0), need = ws.reduce((a, w) => a + capNeed(d, s.id, w), 0), regional = ws.reduce((a, w) => a + d.cap.lines.filter(l => l.s === s.id && capResource(d, l).w === w && capResource(d, l).loc === 'CAP').reduce((b, l) => b + l.qty, 0), 0), gap = ws.reduce((a, w) => a + Math.max(0, capDemand(d, s.id, w) - countrySupply(d, s.id, w)), 0), projected = channels.reduce((a, c) => a + series(d, c.id, s.id).filter(r => ws.includes(r.w)).reduce((b, r) => b + r.si, 0), 0);
        return { s: s.id, demand, supply, need, regional, gap, projected, net: supply - demand };
    });
}
function submitM3() {
    if (!needDraft())
        return;
    let ws = reqWeeks(2), rows = skus.flatMap(s => ws.map(w => ({ s: s.id, w, pw: w - D.cap.lead, request: capDemand(D, s.id, w), netCapacity: capNeed(D, s.id, w) })));
    D.cap.requests.unshift({ id: 'REQ-' + (D.cap.requests.length + 1), time: now(), cycle: '2026-12', target: '2027-03', psi: 'Live draft · captured', lead: D.cap.lead, sourcePlan: clone(Object.fromEntries(Object.entries(D.plans).filter(([k]) => ws.includes(Number(k.split('|')[2]))))), rows });
    audit('M+3 request submitted', 'March 2027 · ' + rows.length + ' frozen lines');
    render();
    notify('M+3 submission snapshot saved');
}
function exportM3() {
    let r = view().cap.requests[0];
    if (!r) {
        notify('Submit M+3 request first', true);
        return;
    }
    download(r.id + '-M3.csv', csv([['cycle', 'target', 'sku', 'SI_week', 'capacity_week', 'gross_SI_request', 'net_capacity_request'], ...r.rows.map(x => [r.cycle, r.target, x.s, week(x.w), week(x.pw), x.request, x.netCapacity])]));
}
function q1Panel(d, ps) {
    let rows = [0, 1, 2].map(m => {
        let ws = reqWeeks(m), si = 0, so = 0, sib = 0, sob = 0;
        for (let [c, s] of ps) {
            let b = d.cap.bp[key(c, s, m)];
            sib += b.si;
            sob += b.so;
            for (let r of series(d, c, s).filter(r => ws.includes(r.w))) {
                si += r.si;
                so += r.so;
            }
        }
        return [monthNames[m] + ' 2027', fmt(sib), fmt(si), bpRatio(si, sib), fmt(sob), fmt(so), bpRatio(so, sob)];
    });
    return panel('2027 Q1 · BP outlook', table(['Month', 'SI BP', 'Projected SI', 'SI LE / BP', 'SO BP', 'SO forecast', 'SO LE / BP'], rows) + `<div class="panelbody muted">Synthetic fixed Q1 target; no 2027 actuals yet. SO is unconstrained demand forecast, not guaranteed sales. Cross-month weeks follow ISO Thursday convention.</div>`);
}
function capSchedule(d) {
    return panel('Planned schedule lines · allocated residual capacity', table(['Capacity ID', 'SKU', 'Production week', 'Planned SI week', 'Channel', 'Open planned qty', 'Link to order'], capLines(d).flatMap(l => {
        let r = capResource(d, l);
        return d.alloc.filter(a => a.r === r.id && a.qty > 0).map(a => [l.id, sname(l.s), week(l.pw), week(r.w), cname(a.c), fmt(a.qty), editable() ? `<button class="small" onclick="pegDialog(${jsArg(l.id)},'${a.c}')">Match PO</button>` : '—']);
    }).filter(x => filter.c === 'all' || x[4] === cname(filter.c)))) + panel('Firm order links · capacity consumed', table(['Capacity', 'PO', 'Fragment', 'SKU', 'Channel', 'ETA', 'Qty'], d.orders.flatMap(o => o.parts.filter(p => p.capId).map(p => [p.capId, o.id, p.id, sname(o.s), cname(o.c), week(p.w), fmt(p.qty)]))));
}
function pegDialog(id, c) {
    if (!needDraft())
        return;
    let l = D.cap.lines.find(x => x.id === id), r = capResource(D, l), a = D.alloc.find(x => x.r === r.id && x.c === c), eligible = D.orders.filter(o => o.c === c && o.s === l.s).flatMap(o => o.parts.filter(p => p.stage === 'Unconfirmed').map(p => ({ o, p })));
    drawer('Match planned supply to formal PO', `<p>${esc(id)} · ${cname(c)} · ${week(r.w)} · open ${fmt(a.qty)} units. Only unconfirmed order fragments can consume this resource. The demo creates a confirmed planning fragment, not a SAP transaction.</p>${eligible.length ? `<form onsubmit="event.preventDefault();pegOrder(${jsArg(id)},'${c}',this.part.value,this.qty.value)"><div class="field"><label>Order fragment</label><select name="part">${eligible.map(({ o, p }) => opt(o.id + '|' + p.id, o.id + ' / ' + fmt(p.qty) + ' units / requested ' + week(p.req), '')).join('')}</select></div><div class="field"><label>Quantity to match</label><input name="qty" type="number" min="1" max="${a.qty}" required></div><p><button class="primary">Confirm match</button></p></form>` : '<p>No unconfirmed PO for this channel / SKU. Convert an intent to PO in Demand Planning first.</p>'}`);
}
function pegOrder(id, c, part, val) {
    if (!needDraft())
        return;
    let l = D.cap.lines.find(x => x.id === id), r = capResource(D, l), [oid, pid] = part.split('|'), [o, p] = fxFind(oid, pid);
    if (!p || o.c !== c || o.s !== l.s)
        return;
    fxMatch(oid, pid, { r: { value: r.id }, qty: { value: val } });
}
function capSample() {
    let l = D.cap.lines.find(l => l.s === 'X1' && l.pw === 10 && capResource(D, l).loc === 'CAP') || D.cap.lines.find(l => capResource(D, l).loc === 'CAP');
    CAP.paste = 'SKU\tCapacity Week\tConfirmed Capacity\n' + l.s + '\t' + week(l.pw) + '\t' + Math.max(pegged(D, l), l.qty - 100);
    CAP.preview = [];
    CAP.errors = [];
    render();
}
async function capFile(el) {
    let file = el.files[0];
    if (!file)
        return;
    try {
        let rows = /\.xlsx$/i.test(file.name) ? (await readXlsx(file))[0].rows : parseDelimited(await file.text());
        CAP.paste = rows.map(r => r.join('\t')).join('\n');
        CAP.source = file.name;
        CAP.preview = [];
        CAP.errors = [];
        render();
    }
    catch (e) {
        notify(e.message, true);
    }
}
function capValidate() {
    CAP.errors = [];
    CAP.preview = [];
    CAP.confirmed = false;
    let raw = parseDelimited(CAP.paste);
    CAP.raw = raw;
    let hdr = (raw[0] || []).map(norm), idx = groups => hdr.findIndex(x => groups.includes(x)), sidx = idx(['sku', 'material', 'materialcode', 'product']), widx = idx(['capacityweek', 'productionweek', 'week']), qidx = idx(['confirmedcapacity', 'capacity', 'confirmedqty', 'qty']);
    if ([sidx, widx, qidx].includes(-1)) {
        CAP.errors.push('Required fields: SKU / Capacity Week / Confirmed Capacity');
        render();
        return;
    }
    let seen = new Set();
    for (let i = 1; i < raw.length; i++) {
        let r = raw[i];
        if (!r.some(x => String(x).trim()))
            continue;
        let sku = skus.find(s => norm(s.id) === norm(r[sidx]) || norm(s.name) === norm(r[sidx])), w = Array.from({ length: 29 }, (_, j) => j - 3).find(w => week(w) === String(r[widx]).trim().toUpperCase()), q = Number(String(r[qidx] ?? '').trim()), l = D.cap.lines.find(x => x.s === sku?.id && x.pw === w);
        if (!l || capResource(D, l).loc !== 'CAP' || String(r[qidx] ?? '').trim() === '' || !Number.isInteger(q) || q < 0 || q > 1e8 || q < pegged(D, l) || seen.has(l.id)) {
            CAP.errors.push('Row ' + (i + 1) + ': invalid/duplicate SKU-week, quantity, or below protected PO qty');
            continue;
        }
        seen.add(l.id);
        CAP.preview.push({ id: l.id, old: l.qty, q, trim: Math.max(0, allocated(D, l.r) - (q - pegged(D, l))) });
    }
    if (!CAP.preview.length)
        CAP.errors.push('No valid capacity records');
    render();
}
function capCommit() {
    if (!needDraft() || CAP.errors.length || !CAP.preview.length || !CAP.confirmed)
        return;
    if (CAP.preview.some(x => {
        let l = D.cap.lines.find(l => l.id === x.id);
        return capResource(D, l).loc !== 'CAP' || l.qty !== x.old || x.q < pegged(D, l) || x.trim !== Math.max(0, allocated(D, l.r) - (x.q - pegged(D, l)));
    })) {
        notify('Data changed; validate again', true);
        return;
    }
    for (let x of CAP.preview)
        capApply(D, D.cap.lines.find(l => l.id === x.id), x.q);
    D.cap.imports.unshift({ id: 'CAP-IMP-' + Date.now(), time: now(), source: CAP.source, rows: clone(CAP.preview), raw: clone(CAP.raw) });
    capRecord(D, 'Imported regional feedback');
    CAP.preview = [];
    CAP.confirmed = false;
    CAP.tab = 'versions';
    change('Capacity import', 'Committed regional feedback batch');
    notify('Capacity data committed');
}
function capMatrix(d) {
    let ws = reqWeeks(CAP.month), ls = capLines(d);
    return panel('Capacity matrix · ' + monthNames[CAP.month] + ' SI target', `<div class="panelbody"><label>SI target month </label><select onchange="CAP.month=+this.value;render()">${[0, 1, 2].map(m => opt(m, monthNames[m], CAP.month)).join('')}</select> <span class="muted">Grouped by calculated SI week; edit individual production lines below. Required production weeks use the default air-route assumption.</span></div>` + table(['SKU / Metric', ...ws.map(w => week(w)), 'Total'], skus.filter(s => filter.s === 'all' || s.id === filter.s).flatMap(s => ['Requested capacity', 'Confirmed capacity', 'Capacity gap'].map(metric => {
        let vals = ws.map(w => {
            let q = ls.filter(l => l.s === s.id && capResource(d, l).w === w && capResource(d, l).loc === 'CAP').reduce((a, l) => a + l.qty, 0), req = capNeed(d, s.id, w);
            return metric === 'Requested capacity' ? req : metric === 'Confirmed capacity' ? q : Math.max(0, req - q);
        });
        return [sname(s.id) + '<br><span class="muted">' + metric + '</span>', ...vals.map(fmt), fmt(vals.reduce((a, b) => a + b, 0))];
    }))));
}
function capacityPage(d) {
    let nav = `<div class="hubtabs">${[['monthly', 'Monthly request'], ['weekly', 'Weekly capacity'], ['gap', 'Monthly gap'], ['schedule', 'Schedule lines'], ['import', 'Capacity upload'], ['versions', 'Versions & submissions']].map(([id, n]) => `<button class="${CAP.tab === id ? 'primary' : ''}" onclick="capTab(${jsArg(id)})">${n}</button>`).join('')}</div>`, body = '', sum = (rs, k) => rs.reduce((a, r) => a + r[k], 0), mons = [0, 1, 2];
    if (CAP.tab === 'monthly') {
        let rs = monthlyRows(d, CAP.month), prev = d.cap.requests[0];
        body = `<div class="cards">${mons.map(m => {
            let rr = monthlyRows(d, m);
            return kpi('M+' + (m + 1) + ' · ' + monthNames[m], fmt(sum(rr, 'demand')), 'Weekly gross SI request · shortage ' + fmt(sum(rr, 'gap')));
        }).join('')}</div>` + panel('Monthly SI request · ' + monthNames[CAP.month] + ' 2027', `<div class="panelbody"><select onchange="CAP.month=+this.value;render()">${mons.map(m => opt(m, 'M+' + (m + 1) + ' · ' + monthNames[m], CAP.month)).join('')}</select> <button class="primary" onclick="submitM3()">Submit March M+3 snapshot</button> <button onclick="exportM3()">Export submitted M+3 CSV</button></div>` + table(['SKU', 'Gross SI request', 'Previous M+3 gross', 'Net capacity request', 'Regional confirmed', 'Effective supply', 'Allocated / firm SI', 'Supply coverage', 'Weekly shortage'], rs.map(r => [sname(r.s), fmt(r.demand), CAP.month === 2 && prev ? fmt(prev.rows.filter(x => x.s === r.s).reduce((a, x) => a + x.request, 0)) : '—', fmt(r.need), fmt(r.regional), fmt(r.supply), fmt(r.projected), pct(r.demand ? (r.demand - r.gap) / r.demand : null), `<span class="badtext">${fmt(r.gap)}</span>`]).concat([['TOTAL', fmt(sum(rs, 'demand')), CAP.month === 2 && prev ? fmt(prev.rows.filter(x => rs.some(r => r.s === x.s)).reduce((a, x) => a + x.request, 0)) : '—', fmt(sum(rs, 'need')), fmt(sum(rs, 'regional')), fmt(sum(rs, 'supply')), fmt(sum(rs, 'projected')), pct(sum(rs, 'demand') ? (sum(rs, 'demand') - sum(rs, 'gap')) / sum(rs, 'demand') : null), `<b class="badtext">${fmt(sum(rs, 'gap'))}</b>`]])) + `<div class="panelbody muted">Country-level (channel filter ignored). Gross = PSI KAM supply request, not constrained SI. Net capacity request deducts non-capacity resources and separately committed orders, week by week. No cross-week carryover assumed. Latest submission freezes all March SKU/week values from the live draft.</div>`);
    }
    else if (CAP.tab === 'weekly') {
        let ls = capLines(d);
        body = capMatrix(d) + panel('Regional capacity feedback', `<div class="panelbody"><label>Capacity → SI lead time </label><select onchange="leadEdit(this.value)" ${editable() ? '' : 'disabled'}>${[2, 3, 4, 5].map(n => opt(n, n + ' weeks', d.cap.lead)).join('')}</select> <span class="muted">Default air + local route; physically verified / executed PO ETAs protected. Open plans may move later. Edit confirmed capacity to update PSI.</span></div>` + table(['SKU', 'Capacity week', 'Position', 'Target SI week', 'Net request', 'Confirmed capacity', 'PO pegged', 'Residual pool', 'Allocated', 'Gap to capacity request'], ls.map(l => {
            let r = capResource(d, l), w = r.w, req = capNeed(d, l.s, w);
            return [sname(l.s), week(l.pw), nLoc[r.loc], week(w), future.includes(w) ? fmt(req) : '—', editable() && r.loc === 'CAP' ? `<input type="number" min="0" style="width:90px" value="${l.qty}" onchange="capEdit(${jsArg(l.id)},this.value)">` : fmt(l.qty), fmt(pegged(d, l)), fmt(r.qty), fmt(allocated(d, r.id)), future.includes(w) ? fmt(Math.max(0, req - l.qty)) : '—'];
        })));
    }
    else if (CAP.tab === 'gap') {
        body = panel('Monthly supply gap · SKU matrix', table(['SKU', ...mons.flatMap(m => [monthNames[m] + ' net', monthNames[m] + ' shortage'])], skus.filter(s => filter.s === 'all' || s.id === filter.s).map(s => [sname(s.id), ...mons.flatMap(m => {
                let r = monthlyRows(d, m).find(x => x.s === s.id);
                return [`<span class="${r.net < 0 ? 'badtext' : 'oktext'}">${fmt(r.net)}</span>`, `<span class="badtext">${fmt(r.gap)}</span>`];
            })]).concat([['TOTAL', ...mons.flatMap(m => {
                    let r = monthlyRows(d, m);
                    return [fmt(sum(r, 'net')), fmt(sum(r, 'gap'))];
                })]]))) + panel('Weekly shortage drilldown', table(['SKU', 'SI week', 'Required capacity week', 'Requested SI', 'Effective supply', 'Shortage'], skus.filter(s => filter.s === 'all' || s.id === filter.s).flatMap(s => mons.flatMap(m => reqWeeks(m).map(w => [sname(s.id), week(w), week(w - d.cap.lead), fmt(capDemand(d, s.id, w)), fmt(countrySupply(d, s.id, w)), fmt(Math.max(0, capDemand(d, s.id, w) - countrySupply(d, s.id, w)))]))))) + q1Panel(d, pairs());
    }
    else if (CAP.tab === 'schedule')
        body = capSchedule(d);
    else if (CAP.tab === 'import') {
        body = panel('Regional capacity · staging and validation', `<div class="panelbody"><p class="muted">Paste Excel or upload XLSX/CSV/TSV. Standard rows with SKU, Capacity Week (YYYY-Wnn), Confirmed Capacity. First worksheet only. Only existing SKU/week rows are updated.</p><input type="file" accept=".xlsx,.csv,.tsv" onchange="capFile(this)"><textarea class="hubpaste" oninput="CAP.paste=this.value;CAP.preview=[];CAP.errors=[];CAP.confirmed=false">${esc(CAP.paste)}</textarea><button onclick="capSample()">Load sample</button> <button class="primary" onclick="capValidate()">Preview & validate</button></div>` + (CAP.errors.length ? `<div class="panelbody badtext">${CAP.errors.map(esc).join('<br>')}</div>` : '') + (CAP.preview.length ? table(['Capacity line', 'Current', 'Imported', 'Change', 'Allocations to release'], CAP.preview.map(x => [x.id, fmt(x.old), fmt(x.q), fmt(x.q - x.old), fmt(x.trim)])) + `<div class="panelbody"><label><input type="checkbox" ${CAP.confirmed ? 'checked' : ''} onchange="CAP.confirmed=this.checked;render()"> Confirm changes and any allocation reductions (A → B → C priority)</label> <button class="primary" ${CAP.errors.length || !CAP.confirmed || !editable() ? 'disabled' : ''} onclick="capCommit()">Commit capacity feedback</button></div>` : ''));
    }
    else {
        body = panel('Monthly request snapshots', table(['Version', 'Cycle', 'Target', 'Gross SI', 'Net capacity request', 'Lead time', 'Submitted'], d.cap.requests.map(r => [r.id, r.cycle, r.target, fmt(sum(r.rows, 'request')), fmt(sum(r.rows, 'netCapacity')), r.lead, new Date(r.time).toLocaleString()]))) + panel('Regional feedback history', table(['Version', 'Description', 'Lead time', 'Total capacity', 'Timestamp'], d.cap.versions.map(v => [v.id, esc(v.note), v.lead, fmt(sum(v.lines, 'qty')), new Date(v.time).toLocaleString()]))) + panel('Compare latest two capacity versions', table(['SKU', 'Production week', 'Previous qty', 'Latest qty', 'Change'], d.cap.versions.length > 1 ? d.cap.versions[0].lines.map(l => {
            let p = d.cap.versions[1].lines.find(x => x.id === l.id);
            return [sname(l.s), week(l.pw), fmt(p?.qty), fmt(l.qty), fmt(l.qty - (p?.qty || 0))];
        }).filter(r => r[4] !== '0') : [])) + panel('Capacity import history', table(['Batch', 'Source', 'Rows', 'Timestamp'], d.cap.imports.map(i => [i.id, esc(i.source), i.rows.length, new Date(i.time).toLocaleString()])));
    }
    return head('Supply planning', 'France · December 2026 cycle · M+1–M+3 · 26-week planning horizon') + filterbar() + nav + `<div class="banner">Capacity is measured at production availability; default SI is three weeks later. Residual resources exclude pegged order quantities. Weekly gap uses country supply, whereas projected SI uses allocations plus firm orders.</div>` + body;
}
