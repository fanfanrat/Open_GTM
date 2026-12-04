// v0.5: physical supply provenance, route-aware matching and commercial master data.
const NDATE = MARKET.cutoff, NDAY = DAY_MS, NBASE = BASE_DAY;
const nDate = (w, day = 0) => new Date(NBASE + (w * 7 + day) * NDAY).toISOString().slice(0, 10);
const nAdd = (date, days) => new Date(Date.parse(date + 'T00:00:00Z') + days * NDAY).toISOString().slice(0, 10);
const nWeek = date => Math.floor((Date.parse(date + 'T00:00:00Z') - NBASE) / (7 * NDAY));
const nISO = date => {
    let t = new Date(date + 'T00:00:00Z');
    t.setUTCDate(t.getUTCDate() + 3 - (t.getUTCDay() + 6) % 7);
    return t.getUTCFullYear() + '-W' + String(Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / NDAY + 1) / 7)).padStart(2, '0');
};
const nValidDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
const nWeeks = y => {
    let d = new Date(Date.UTC(y, 0, 4));
    d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
    let a = [];
    while (nISO(d.toISOString().slice(0, 10)).startsWith(y + '-')) {
        let date = d.toISOString().slice(0, 10);
        a.push({ iso: nISO(date), date, w: nWeek(date) });
        d.setUTCDate(d.getUTCDate() + 7);
    }
    return a;
};
const nLoc = { CAP: 'Future capacity', CN: 'China central warehouse', INT: 'International transit', EU: 'EU regional warehouse', FR: 'France local warehouse', CUSTOMER: 'Customer transit' };
const nRoutes = () => ({ AIR: { name: 'Air · CN → FR', days: 18, cost: 12 }, RAIL: { name: 'Rail · CN → FR', days: 28, cost: 7 }, SEA: { name: 'Sea · CN → FR', days: 42, cost: 3 }, EU: { name: 'Road · EU → FR', days: 2, cost: 2 }, LOCAL: { name: 'France → customer', days: 3, cost: 1 } });
const nEAN = body => body + ((10 - [...body].reduce((a, c, i) => a + Number(c) * (i % 2 ? 3 : 1), 0) % 10) % 10);
function nInit(d, old = false) {
    if (d.network)
        return d;
    d.network = { routes: nRoutes(), rule: 'due', allowLate: true, free: false, priority: { A: 1, B: 2, C: 3 }, moves: [], imports: [], date: NDATE };
    d.commercial = { products: {}, costs: {}, calendar: {} };
    skus.forEach((s, i) => {
        d.commercial.products[s.id] = { ean: nEAN('02000000000' + (i + 1)), color: 'Black', market: 'EU', route: 'AIR' };
        d.commercial.costs[s.id] = [{ from: '2026-W01', factory: Math.round(s.brand * .59), handling: 5, freight: 12, duty: 3, inbound: 5 }];
    });
    for (let r of d.resources) {
        let l = d.cap?.lines.find(l => l.r === r.id);
        if (l) {
            r.loc = (r.w === 3 && ['X1', 'X2'].includes(r.s)) ? 'CN' : 'CAP';
            r.available = r.loc === 'CN' ? NDATE : nDate(l.pw);
            r.route = 'AIR';
        }
        else if (r.w === 0) {
            r.loc = 'FR';
            r.available = NDATE;
            r.route = 'LOCAL';
        }
        else if (r.w === 1 && ['X1', 'X2', 'P1'].includes(r.s)) {
            r.loc = 'EU';
            r.available = NDATE;
            r.route = 'EU';
        }
        else {
            r.loc = 'INT';
            r.available = nDate(r.w);
            r.route = 'AIR';
            r.destination = 'FR';
        }
        r.blocked = 0;
        r.eta = nEta(d, r);
        r.w = nWeek(r.eta);
    }
    // Independently committed legacy order fragments are existing supply, not additional residual capacity.
    for (let o of d.orders)
        for (let p of o.parts) {
            if (p.stage !== 'Confirmed')
                continue;
            let r = d.resources.find(r => r.id === p.resourceId) || d.resources.find(r => d.cap?.lines.some(l => l.id === p.capId && l.r === r.id));
            if (!r) {
                r = { id: 'LOT-' + p.id, s: o.s, qty: 0, blocked: 0, loc: p.w === 0 ? 'FR' : 'INT', available: p.w === 0 ? NDATE : nDate(p.w), route: p.w === 0 ? 'LOCAL' : 'AIR', destination: 'FR', type: 'Legacy committed stock', w: p.w };
                r.eta = nEta(d, r);
                d.resources.push(r);
            }
            p.resourceId = r.id;
            p.etaDate = p.w === r.w ? r.eta : fxDate(p.w);
        }
    if (!old) {
        for (let c of channels)
            for (let sku of skus) {
                let k = c.id + '|' + norm(c.id + '-CUSTOMER-' + sku.id);
                d.hub.aliases[k] ??= sku.id;
            }
        for (let v of d.versions || []) {
            nInit(v, true);
            v.frozenAliases = clone(d.hub.aliases);
        }
    }
    return d;
}
function nEta(d, r) {
    let routes = d.network.routes, local = routes.LOCAL.days;
    return nAdd(r.available < NDATE ? NDATE : r.available, r.loc === 'CAP' || r.loc === 'CN' ? routes[r.route || 'AIR'].days + local : r.loc === 'EU' ? routes.EU.days + local : r.loc === 'INT' ? (r.destination === 'EU' ? routes.EU.days : 0) + local : local);
}
function nPeg(d, r) {
    return d.orders.flatMap(o => o.parts.filter(p => p.resourceId === r.id || (!p.resourceId && p.capId && d.cap?.lines.some(l => l.id === p.capId && l.r === r.id))).map(p => ({ o, p })));
}
function nReserved(d, r) {
    return nPeg(d, r).filter(x => x.p.stage === 'Confirmed').reduce((a, x) => a + x.p.qty, 0);
}
function nSourceTotal(d, r) {
    return r.qty + nReserved(d, r) + (r.blocked || 0);
}
function nVisible(d) {
    return d.resources.filter(r => filter.s === 'all' || r.s === filter.s);
}
function nEarliest(d, r) {
    return r.eta || nEta(d, r);
}
function nRefresh(d, r) {
    r.eta = nEta(d, r);
    r.w = nWeek(r.eta);
    for (let { p } of nPeg(d, r)) {
        if (p.stage !== 'Confirmed' || p.exec || p.stockVerified)
            continue;
        let min = r.eta;
        if (!p.etaDate || p.etaDate < min) {
            p.w = Math.max(p.w, r.w);
            p.etaDate = nWeek(min) < p.w ? fxDate(p.w) : min;
            delete p.pushDate;
            p.shortage = p.etaDate > nDue(d.orders.find(o => o.parts.includes(p)), p) ? 'SUPPLY_DELAY' : '';
        }
    }
}
function nChangeRoute(id, days, cost) {
    if (!needDraft())
        return;
    let v = +days, k = +cost;
    if (!D.network.routes[id] || !Number.isInteger(v) || v < 0 || v > 90 || !Number.isFinite(k) || k < 0 || k > 10000) {
        notify('Invalid route days / cost', true);
        render();
        return;
    }
    if (!uiConfirm('Recalculate open supply dates? Confirmed physical / pushed / shipped fragments are protected. Unexecuted planned lines may move later.')) {
        render();
        return;
    }
    Object.assign(D.network.routes[id], { days: v, cost: k });
    D.cap.lead = Math.ceil((D.network.routes.AIR.days + D.network.routes.LOCAL.days) / 7);
    for (let r of D.resources)
        nRefresh(D, r);
    capRecord(D, 'Route revised: ' + id);
    change('Transport route', id + ' · ' + v + ' days / EUR ' + k);
}
function nSourceRoute(id) {
    let r = D.resources.find(r => r.id === id);
    if (!needDraft() || !r || !['CAP', 'CN'].includes(r.loc))
        return;
    drawer('Source route · ' + esc(id), `<p>Change the transport mode of this source only. All unexecuted linked schedule lines will be checked against the new earliest POD.</p><form onsubmit="event.preventDefault();nSourceRouteSave(${jsArg(id)},this.route.value)"><div class="field"><label>Transport mode</label><select name="route">${selectOpts(['AIR', 'RAIL', 'SEA'].map(k => [k, D.network.routes[k].name + ' · ' + D.network.routes[k].days + ' days']), r.route)}</select></div><button class="primary">Save & replan</button></form>`);
}
function nSourceRouteSave(id, k) {
    if (!needDraft())
        return;
    let r = D.resources.find(r => r.id === id);
    if (!r || !['CAP', 'CN'].includes(r.loc) || !['AIR', 'RAIL', 'SEA'].includes(k))
        return;
    r.route = k;
    nRefresh(D, r);
    if (D.cap.lines.some(l => l.r === r.id))
        capRecord(D, 'Source route revised: ' + id);
    closeDrawer();
    change('Source route', id + ' → ' + k + ' · ' + r.eta);
}
function nMoveDialog(id) {
    if (!needDraft())
        return;
    let r = D.resources.find(r => r.id === id);
    if (!r)
        return;
    let actions = r.loc === 'CAP' ? [['CN', 'Production complete → China warehouse']] : r.loc === 'CN' || r.loc === 'EU' ? [['INT', 'Dispatch → international / regional transit']] : r.loc === 'INT' ? [['FR', 'Receive → France warehouse']] : [];
    drawer('Move source · ' + esc(id), `<p>${esc(sname(r.s))} · ${fmt(nSourceTotal(D, r))} units including reserved and blocked. Whole source movement only; quantities remain unchanged.</p>${actions.length ? `<form onsubmit="event.preventDefault();nMove(${jsArg(id)},this)"><div class="field"><label>Next stage</label><select name="loc">${selectOpts(actions, '')}</select></div><div class="field"><label>Actual event date (demo cutoff ${NDATE})</label><input name="date" type="date" max="${NDATE}" value="${NDATE}" required></div>${r.loc === 'CN' || r.loc === 'EU' ? `<div class="field"><label>Route</label><select name="route">${selectOpts((r.loc === 'EU' ? ['EU'] : ['AIR', 'RAIL', 'SEA']).map(k => [k, D.network.routes[k].name]), r.route)}</select></div><div class="field"><label>Expected France receipt</label><input name="eta" type="date" required value="${nAdd(NDATE, D.network.routes[r.loc === 'EU' ? 'EU' : r.route || 'AIR'].days)}"></div>` : ''}<div class="field"><label>Movement / warehouse evidence</label><input name="ref" required maxlength="80"></div><button class="primary">Record movement</button></form>` : '<p>Local stock leaves via order PGI, not a transfer edit.</p>'}`);
}
function nMove(id, f) {
    if (!needDraft())
        return;
    let r = D.resources.find(r => r.id === id), v = Object.fromEntries(new FormData(f));
    let valid = { CAP: 'CN', CN: 'INT', EU: 'INT', INT: 'FR' };
    if (!r || valid[r.loc] !== v.loc || !nValidDate(v.date) || v.date > NDATE || v.date < (r.lastEvent || nDate(-26)) || !v.ref.trim() || nSourceTotal(D, r) <= 0 || nPeg(D, r).some(({ p }) => p.stockVerified && p.stage === 'Confirmed' || p.exec && p.stage === 'Confirmed')) {
        notify('Invalid event, date, or protected warehouse reservation', true);
        return;
    }
    if (['CAP', 'CN', 'EU'].includes(r.loc) && v.date < r.available) {
        notify('Cannot record production before planned availability in this demo', true);
        return;
    }
    if (v.loc === 'INT' && (!nValidDate(v.eta) || v.eta < nAdd(v.date, D.network.routes[v.route]?.days ?? 999) || !['AIR', 'RAIL', 'SEA', 'EU'].includes(v.route) || (r.loc === 'EU') !== (v.route === 'EU'))) {
        notify('Receipt must respect route lead time', true);
        return;
    }
    let from = r.loc, q = nSourceTotal(D, r);
    r.loc = v.loc;
    r.lastEvent = v.date;
    r.available = v.loc === 'INT' ? v.eta : v.date;
    r.destination = 'FR';
    r.route = v.loc === 'INT' ? v.route : v.loc === 'FR' ? 'LOCAL' : r.route;
    r.type = nLoc[r.loc];
    nRefresh(D, r);
    D.network.moves.unshift({ id: 'MOV-' + fxId(), source: id, sku: r.s, from, to: r.loc, date: v.date, qty: q, ref: v.ref });
    closeDrawer();
    change('Inventory movement', id + ' ' + from + ' → ' + r.loc + ' · ' + q + ' units');
}
let NI = { tab: 'network', paste: '', preview: [], error: '', checked: false }, NA = { preview: [], sig: '', error: '', scope: 'all' }, NC = { year: 2027, channel: 'A', sku: 'X1', tab: 'calendar' };
function nRows(d) {
    return nVisible(d).map(r => ({ r, free: r.qty - allocated(d, r.id), allocated: allocated(d, r.id), reserved: nReserved(d, r), blocked: r.blocked || 0, total: nSourceTotal(d, r) }));
}
function nInvPage(d) {
    let rs = nRows(d), sum = (a, k) => a.reduce((t, x) => t + x[k], 0), groups = Object.keys(nLoc).filter(k => k !== 'CUSTOMER').map(k => ({ k, rows: rs.filter(x => x.r.loc === k) })), phys = rs.filter(x => ['CN', 'EU', 'FR'].includes(x.r.loc)), transit = d.orders.filter(o => filter.s === 'all' || o.s === filter.s).flatMap(o => o.parts.filter(p => p.stage === 'In transit')).reduce((a, p) => a + p.qty, 0), max = Math.max(1, ...groups.filter(g => g.k !== 'CAP').map(g => sum(g.rows, 'total')));
    let tabs = `<div class="hubtabs">${[['network', 'Inventory network'], ['lots', 'Source lots'], ['moves', 'Movement log'], ['import', 'Stock intake']].map(([k, t]) => `<button class="${NI.tab === k ? 'primary' : ''}" onclick="NI.tab='${k}';render()">${t}</button>`).join('')}</div>`;
    let body = '';
    if (NI.tab === 'network') {
        body = `<div class="cards">${kpi('Brand warehouse on-hand', fmt(sum(phys, 'total')), 'CN + EU + FR')}${kpi('Unallocated on-hand', fmt(sum(phys, 'free')), 'Excludes channel allocations / reservations / blocked')}${kpi('Transfer in transit', fmt(sum(groups.find(g => g.k === 'INT').rows, 'total')), 'Expected receiving dates')}${kpi('Customer in transit', fmt(transit), 'PGI → POD')}</div>` + panel('Inventory network · distinct source positions (capacity has separate scale)', `<div class="panelbody n-net">${groups.map(g => {
            let total = sum(g.rows, 'total');
            return `<div class="n-node"><div><b>${nLoc[g.k]}</b><span>${fmt(total)} units</span></div><div class="n-track"><i style="width:${g.k === 'CAP' ? 100 : total / max * 100}%;background:${g.k === 'CAP' ? '#8799ad' : g.k === 'INT' ? '#568fc7' : '#087f77'}"></i></div><small>${fmt(sum(g.rows, 'free'))} unallocated · ${fmt(sum(g.rows, 'allocated'))} allocated · ${fmt(sum(g.rows, 'reserved'))} order reserved · ${fmt(sum(g.rows, 'blocked'))} blocked</small></div>`;
        }).join('')}<div class="n-node"><div><b>Customer transit</b><span>${fmt(transit)} units</span></div><small>Excluded from warehouse and transfer stock.</small></div></div>`) + panel('On-hand warehouse composition', `<div class="panelbody">${['CN', 'EU', 'FR'].map(k => {
            let a = rs.filter(x => x.r.loc === k), total = sum(a, 'total');
            return `<div class="n-stackrow"><b>${nLoc[k]}</b><span>${fmt(total)} units</span><div class="n-stack">${[['free', '#087f77'], ['allocated', '#568fc7'], ['reserved', '#8b7ab8'], ['blocked', '#d97706']].map(([f, c]) => `<i title="${f}: ${fmt(sum(a, f))}" style="width:${total ? sum(a, f) / total * 100 : 0}%;background:${c}"></i>`).join('')}</div><small>${fmt(sum(a, 'free'))} free · ${fmt(sum(a, 'allocated'))} allocated · ${fmt(sum(a, 'reserved'))} order reserved · ${fmt(sum(a, 'blocked'))} blocked</small></div>`;
        }).join('')}<div class="n-legend"><span style="color:#087f77">● Free</span><span style="color:#568fc7">● Channel allocated</span><span style="color:#8b7ab8">● Order reserved</span><span style="color:#d97706">● Blocked</span></div></div>`) + panel('Warehouse / SKU matrix', table(['SKU', ...groups.map(g => nLoc[g.k]), 'Customer transit'], skus.filter(s => filter.s === 'all' || s.id === filter.s).map(s => [sname(s.id), ...groups.map(g => fmt(sum(g.rows.filter(x => x.r.s === s.id), 'total'))), fmt(d.orders.filter(o => o.s === s.id).flatMap(o => o.parts.filter(p => p.stage === 'In transit')).reduce((a, p) => a + p.qty, 0))]))) + panel('Projected France supply readiness by week', table(['Week', 'Available / planned arrivals (gross open source)', 'Already allocated', 'Order reserved'], future.slice(0, 12).map(w => {
            let a = rs.filter(x => x.r.w === w);
            return [week(w), fmt(sum(a, 'total') - sum(a, 'blocked')), fmt(sum(a, 'allocated')), fmt(sum(a, 'reserved'))];
        })) + `<div class="panelbody muted">This is a time-phased source readiness view, not a forecast of warehouse closing balances. Channel stock remains in PSI.</div>`);
    }
    else if (NI.tab === 'lots') {
        body = panel('Source lots · residual and linked order quantities', table(['Source', 'SKU', 'Position', 'Route', 'Available / receipt', 'Earliest POD', 'Unallocated', 'Channel allocated', 'Order reserved', 'Blocked', 'Action'], rs.map(({ r, free, allocated, reserved, blocked }) => [esc(r.id), r.s, nLoc[r.loc], esc(r.route || '—'), r.available, esc(r.eta), fmt(free), fmt(allocated), fmt(reserved), fmt(blocked), editable() && r.loc !== 'FR' ? `<button class="small" onclick="nMoveDialog(${jsArg(r.id)})">Move</button> ${['CAP', 'CN'].includes(r.loc) ? `<button class="small" onclick="nSourceRoute(${jsArg(r.id)})">Route</button>` : ''}` : '—'])));
    }
    else if (NI.tab === 'moves') {
        body = panel('Stock movements', table(['Date', 'Source / fragment', 'SKU', 'From', 'To', 'Units', 'Evidence'], d.network.moves.map(m => [m.date, esc(m.source), m.sku, nLoc[m.from] || m.from, nLoc[m.to] || m.to, fmt(m.qty), esc(m.ref)])));
    }
    else {
        body = nImportPanel();
    }
    return head('Inventory control tower', 'Brand-owned sources · physical inventory · warehouse transfers · no duplicate supply') + filterbar() + tabs + body + `<div class="banner">Inventory positions are synthetic, distinct and scoped to the France workspace. Capacity is not stock. Allocated and reserved quantities are included in source totals, not added to them. Warehouse quantities are not downstream channel inventory. The SKU filter applies to this page; warehouse stock is not filtered by channel or focus week. All actual events use the fixed demo cutoff ${NDATE}.</div>`;
}
function nImportPanel() {
    return panel('New stock lots · validated intake', `<div class="panelbody"><p>Paste or upload a standard XLSX/CSV/TSV with Lot, SKU, Warehouse (CN / EU / FR), Quantity, Blocked. New independent physical lots only; no replacement of existing lots or capacity. Quantity includes blocked stock. Confirm provenance before committing.</p><input type="file" accept=".xlsx,.csv,.tsv" onchange="nFile(this)"><textarea class="hubpaste" oninput="NI.paste=this.value;NI.preview=[];NI.checked=false">${esc(NI.paste)}</textarea><button onclick="NI.paste='Lot\\tSKU\\tWarehouse\\tQuantity\\tBlocked\\nNEW-CN-001\\tX1\\tCN\\t500\\t20';NI.preview=[];NI.checked=false;render()">Load sample</button> <button class="primary" onclick="nValidate()">Preview & validate</button><p class="badtext">${esc(NI.error)}</p></div>` + (NI.preview.length ? table(['Lot', 'SKU', 'Warehouse', 'New usable', 'Blocked', 'Earliest POD'], NI.preview.map(r => [esc(r.id), r.s, nLoc[r.loc], fmt(r.qty), fmt(r.blocked), r.eta])) + `<div class="panelbody"><label><input type="checkbox" ${NI.checked ? 'checked' : ''} onchange="NI.checked=this.checked;render()"> Confirm these lots are not already represented by capacity or stock</label> <button class="primary" ${!editable() || !NI.checked || NI.error ? 'disabled' : ''} onclick="nCommit()">Commit new stock</button></div>` : ''));
}
async function nFile(el) {
    let file = el.files[0];
    if (!file)
        return;
    try {
        if (file.size > 15e6)
            throw Error('File too large');
        let rows = /\.xlsx$/i.test(file.name) ? (await readXlsx(file))[0].rows : parseDelimited(await file.text());
        NI.paste = rows.map(r => r.join('\t')).join('\n');
        NI.preview = [];
        NI.checked = false;
        NI.error = '';
        render();
    }
    catch (e) {
        notify(e.message, true);
    }
}
function nValidate() {
    NI.preview = [];
    NI.checked = false;
    NI.error = '';
    try {
        let rows = parseDelimited(NI.paste), h = rows.shift().map(norm), cols = ['lot', 'sku', 'warehouse', 'quantity', 'blocked'].map(k => h.indexOf(k));
        if (cols.includes(-1))
            throw Error('Required headers: Lot, SKU, Warehouse, Quantity, Blocked');
        let seen = new Set(D.resources.map(r => r.id));
        for (let a of rows) {
            if (!a.some(x => String(x).trim()))
                continue;
            let [id, s, loc, q, b] = cols.map(i => String(a[i] ?? '').trim());
            if (!/^[A-Za-z0-9._-]{1,60}$/.test(id) || seen.has(id) || !skus.some(x => x.id === s) || !['CN', 'EU', 'FR'].includes(loc) || !q || !b || !Number.isInteger(+q) || !Number.isInteger(+b) || +q <= 0 || +q > 1e8 || +b < 0 || +b > +q)
                throw Error('Invalid or duplicate lot: ' + id);
            seen.add(id);
            let r = { id, s, loc, qty: +q - +b, blocked: +b, available: NDATE, route: loc === 'CN' ? D.commercial.products[s].route : loc === 'EU' ? 'EU' : 'LOCAL', type: 'Imported physical lot' };
            r.eta = nEta(D, r);
            r.w = nWeek(r.eta);
            NI.preview.push(r);
        }
        if (!NI.preview.length)
            throw Error('No rows');
    }
    catch (e) {
        NI.error = e.message;
        NI.preview = [];
    }
    render();
}
function nCommit() {
    if (!needDraft() || !NI.checked || NI.error || !NI.preview.length)
        return;
    if (NI.preview.some(r => D.resources.some(x => x.id === r.id) || nEta(D, r) !== r.eta)) {
        notify('Source or routes changed; revalidate', true);
        return;
    }
    D.resources.push(...clone(NI.preview));
    D.network.imports.unshift({ id: 'INV-' + fxId(), date: now(), rows: clone(NI.preview) });
    let q = NI.preview.reduce((a, r) => a + r.qty, 0);
    NI.preview = [];
    NI.checked = false;
    NI.tab = 'lots';
    if (H.tab === 'stock') {
        H.tab = 'inbox';
        page = 'Inventory';
    }
    change('Inventory intake', q + ' new usable units · no channel allocation yet');
}
// Global allocation preview consumes only residual pools. No stealing other channel allocations.
function nDue(o, p) {
    return o.poImport?.requestedDate || fxDate(p.req);
}
function nMatchPlan(d, scope = NA.scope) {
    return computeAllocation(d, scope, { c: filter.c, s: filter.s });
}
function nSig(d) {
    return JSON.stringify([d.resources, d.alloc, d.orders, d.network, filter.c, filter.s, NA.scope]);
}
function nPreview(scope = 'all') {
    if (!needDraft())
        return;
    NA.scope = scope;
    NA.preview = nMatchPlan(D, scope);
    NA.sig = nSig(D);
    NA.error = '';
    if (page !== 'Allocation Engine')
        go('Allocation Engine');
    else
        render();
}
function nApplyMatch(d, o, p, r, q, used) {
    let a = d.alloc.find(a => a.r === r.id && a.c === o.c), np = fxSplit(o, p, q), l = d.cap.lines.find(l => l.r === r.id);
    Object.assign(np, { stage: 'Confirmed', sl: 'PLANNED', w: r.w, etaDate: r.eta, resourceId: r.id, ...(l ? { capId: l.id } : {}), shortage: r.eta > nDue(o, p) ? 'SUPPLY_DELAY' : '', stockVerified: false, stockRef: '' });
    delete np.pushDate;
    r.qty -= q;
    if (a)
        a.qty -= used;
    return np;
}
function nCommitAllocation() {
    if (!needDraft() || !NA.preview.length || NA.sig !== nSig(D)) {
        notify('Preview expired; regenerate before commit', true);
        return;
    }
    let rows = NA.preview.filter(x => !x.unmatched);
    if (!rows.length) {
        notify('No eligible supply', true);
        return;
    }
    if (!commitDraft(next => {
        for (let x of rows) {
            let o = next.orders.find(o => o.id === x.oid), p = o?.parts.find(p => p.id === x.pid), r = next.resources.find(r => r.id === x.r);
            if (!p || !r || erpLock(p) || p.stage !== 'Unconfirmed' || x.q > p.qty || x.q > r.qty)
                throw Error('Allocation source or order changed');
            nApplyMatch(next, o, p, r, x.q, x.used);
        }
    }, 'Automatic allocation', rows.length + ' schedule fragments · ' + rows.reduce((a, x) => a + x.q, 0) + ' units'))
        return;
    NA.preview = [];
    NA.sig = '';
    render();
    notify('Schedule lines created; PO quantities preserved');
}
function nRule(k, v) {
    if (!needDraft())
        return;
    D.network[k] = v;
    NA.preview = [];
    change('Allocation policy', k + ' → ' + v);
}
function nAllocationPage(d) {
    let rows = NA.preview, tot = k => rows.filter(k).reduce((a, x) => a + x.q, 0);
    return head('Allocation engine', 'Deterministic matching · source location + route lead time + customer due date') + filterbar() + panel('Allocation policy', `<div class="panelbody"><div class="filters"><div class="field"><label>Order priority</label><select onchange="nRule('rule',this.value)" ${editable() ? '' : 'disabled'}>${selectOpts([['due', 'Requested delivery first'], ['fifo', 'PO entry order (FIFO)'], ['priority', 'Channel priority first']], d.network.rule)}</select></div>${channels.map(c => `<div class="field"><label>${c.name} priority</label><input type="number" min="1" max="99" value="${d.network.priority[c.id]}" ${editable() ? '' : 'disabled'} onchange="nPriority(${jsArg(c.id)},this.value)"></div>`).join('')}</div><label><input type="checkbox" ${d.network.allowLate ? 'checked' : ''} ${editable() ? '' : 'disabled'} onchange="nRule('allowLate',this.checked)"> Allow late supply</label> · <label><input type="checkbox" ${d.network.free ? 'checked' : ''} ${editable() ? '' : 'disabled'} onchange="nRule('free',this.checked)"> Allow unallocated country supply (never other channel allocations)</label><p><button class="primary" ${editable() ? '' : 'disabled'} onclick="nPreview()">Generate matching preview</button> <button onclick="NA.preview=[];render()">Clear</button></p><p class="muted">Uses earliest feasible POD first. Firm reservations and blocked units cannot be consumed. Partial deliveries permitted in this demo.</p></div>`) + panel('Transport route configuration', table(['Route', 'Days', 'Freight EUR / unit', 'Edit'], Object.entries(d.network.routes).map(([k, r]) => [r.name, r.days, dec(r.cost), editable() ? `<button class="small" onclick="nRouteDialog('${k}')">Edit</button>` : '—']))) + (rows.length ? `<div class="cards">${kpi('On-time matched', fmt(tot(x => !x.unmatched && !x.late)))}${kpi('Late matched', fmt(tot(x => !x.unmatched && x.late)))}${kpi('Unmatched', fmt(tot(x => x.unmatched)))}${kpi('New allocation', fmt(rows.filter(x => !x.unmatched).reduce((a, x) => a + x.q - x.used, 0)), 'Previously unallocated supply')}</div>` + panel('Schedule line proposal · ' + (NA.scope === 'all' ? 'filtered orders' : esc(NA.scope)), table(['PO', 'SKU', 'Channel', 'Source', 'Requested POD', 'Earliest POD', 'Qty', 'Outcome'], rows.map(x => [esc(fxPO(D.orders.find(o => o.id === x.oid))), x.s, cname(x.c), esc(x.r || '—'), x.due, x.eta || '—', fmt(x.q), pill(x.unmatched ? 'Unmatched' : x.late ? 'Late' : 'On time', x.unmatched ? 'bad' : x.late ? 'warn' : 'ok')])) + `<div class="panelbody"><button class="primary" ${!editable() || !rows.some(x => !x.unmatched) || NA.sig !== nSig(D) ? 'disabled' : ''} onclick="nCommitAllocation()">Confirm schedule lines</button> <button onclick="go('Order Tracker')">View orders</button></div>`) : '') + `<div class="banner">The engine uses planned source dates, not actual WMS availability. Only physically received France stock may be verified for push. Existing route and capacity records share the same resource ID; source quantities are consumed once.</div>`;
}
function nPriority(c, v) {
    if (!needDraft())
        return;
    if (!Number.isInteger(+v) || +v < 1 || +v > 99) {
        render();
        return;
    }
    D.network.priority[c] = +v;
    NA.preview = [];
    change('Channel priority', c + ' → ' + v);
}
function nRouteDialog(k) {
    let r = D.network.routes[k];
    drawer('Transport route · ' + r.name, `<form onsubmit="event.preventDefault();nChangeRoute('${k}',this.days.value,this.cost.value);closeDrawer()"><div class="field"><label>Calendar days</label><input name="days" type="number" min="0" max="90" value="${r.days}" required></div><div class="field"><label>Indicative freight EUR / unit</label><input name="cost" type="number" min="0" step="0.01" value="${r.cost}" required></div><button class="primary">Save & replan</button></form>`);
}
// Commercial assumptions: rolling horizon uses existing PSI plan object as single source.
function nCost(d, s, iso) {
    let a = d.commercial.costs[s].filter(x => x.from <= iso).sort((a, b) => b.from.localeCompare(a.from))[0];
    return a || null;
}
function nCostTotal(a) {
    return a ? ['factory', 'handling', 'freight', 'duty', 'inbound'].reduce((t, k) => t + a[k], 0) : null;
}
function nCommercialRecord(d, c, s, x) {
    return allweeks.includes(x.w) ? (x.w < 0 ? d.history[key(c, s, x.w)] : d.plans[key(c, s, x.w)]) : d.commercial.calendar[c + '|' + s + '|' + x.iso] || null;
}
function nPriceEdit(c, s, iso, w, f, v) {
    if (!needDraft())
        return;
    if (allweeks.includes(w)) {
        if (w >= 0)
            planEdit(c, s, w, f, v);
        return;
    }
    let k = c + '|' + s + '|' + iso, sku = skus.find(x => x.id === s), p = { ...(D.commercial.calendar[k] || { brand: sku.brand, retail: sku.price, rebate: 0, promo: '' }) };
    if (f === 'promo')
        v = v.slice(0, 100);
    else {
        if (String(v).trim() === '' || !Number.isFinite(+v) || +v < 0 || +v > 1e7) {
            notify('Invalid price', true);
            render();
            return;
        }
        v = +v;
    }
    p[f] = v;
    if (p.rebate > p.brand) {
        notify('Rebate exceeds brand price', true);
        render();
        return;
    }
    D.commercial.calendar[k] = p;
    change('Commercial calendar', k + ' ' + f + ' → ' + v);
}
function nCommercialPage(d) {
    let ws = nWeeks(NC.year), c = NC.channel, s = NC.sku, vals = ws.map(x => ({ ...x, p: nCommercialRecord(d, c, s, x) })), sku = skus.find(x => x.id === s), edit = (x, f) => {
        let val = x.p?.[f] ?? (f === 'promo' ? '' : f === 'brand' ? sku.brand : f === 'retail' ? sku.price : 0);
        let historical = x.date < nDate(0);
        return editable() && !historical ? `<input style="width:${f === 'promo' ? 145 : 83}px" type="${f === 'promo' ? 'text' : 'number'}" ${f === 'promo' ? 'maxlength="100"' : 'min="0" step="0.01"'} value="${esc(val)}" onchange="nPriceEdit('${c}','${s}','${x.iso}',${x.w},'${f}',this.value)">` : x.p ? esc(val) : '—';
    };
    let bar = vals.map(x => `<div title="${x.iso} · ${esc(x.p?.promo || 'No campaign')}" class="n-calweek ${x.p?.promo && x.p.promo !== '—' ? 'campaign' : ''}">${x.iso.slice(-2)}</div>`).join('');
    return head('Commercial calendar', 'Channel × SKU × ISO week · annual prices, rebate and promotions') + filterbar() + `<div class="filters"><div class="field"><label>ISO year</label><select onchange="NC.year=+this.value;render()">${selectOpts([[2026, 2026], [2027, 2027]], NC.year)}</select></div><div class="field"><label>Channel</label><select onchange="NC.channel=this.value;render()">${selectOpts(channels.map(c => [c.id, c.name]), c)}</select></div><div class="field"><label>SKU</label><select onchange="NC.sku=this.value;render()">${selectOpts(skus.map(s => [s.id, s.name]), s)}</select></div><button onclick="nExportCommercial()">Export annual calendar</button></div>` + panel('Annual promotion timeline', `<div class="panelbody"><div class="n-calendar">${bar}</div><p class="muted">Highlighted weeks contain a promotion. Historical missing weeks are unknown, not zero. Outside the rolling horizon, default input values are suggestions until saved.</p></div>`) + panel('Weekly price and promotion matrix', table(['ISO week', 'Plan source', 'Retail price', 'Brand SI price', 'Rebate / unit', 'Net SI price', 'Promotion', 'SO forecast', 'Unit landed cost'], vals.map(x => [x.iso, x.w < 0 ? (x.p ? 'Historical' : 'No record') : future.includes(x.w) ? 'PSI linked' : x.p ? 'Annual draft' : 'Not planned', edit(x, 'retail'), edit(x, 'brand'), edit(x, 'rebate'), x.p ? eur(x.p.brand - x.p.rebate) : '—', edit(x, 'promo'), future.includes(x.w) ? fmt(x.p.so) : '—', eur(nCostTotal(nCost(d, s, x.iso)))]))) + `<div class="banner">Prices inside the 26-week horizon share the PSI draft; changes immediately affect SMR revenue estimates. Promotions do not automatically change demand. Retail price is consumer-facing, brand price ex-tax.</div>`;
}
function nExportCommercial() {
    let d = view(), c = NC.channel, s = NC.sku;
    download('GTM_commercial_' + NC.year + '_' + c + '_' + s + '.csv', csv([['week', 'channel', 'sku', 'brand', 'retail', 'rebate', 'promotion'], ...nWeeks(NC.year).map(x => {
            let p = nCommercialRecord(d, c, s, x);
            return [x.iso, c, s, p?.brand ?? '', p?.retail ?? '', p?.rebate ?? '', p?.promo ?? ''];
        })]));
}
function nMasterPage(d) {
    return head('Product & commercial master', 'Product identifiers · channel SKU dictionary · cost versions') + filterbar() + panel('Product master', table(['SKU', 'Product', 'EAN-13 (synthetic)', 'Color', 'Market', 'Default CN route', 'Action'], skus.map(s => {
        let p = d.commercial.products[s.id];
        return [s.id, s.name, esc(p.ean), esc(p.color), esc(p.market), esc(p.route), editable() ? `<button class="small" onclick="nProductDialog(${jsArg(s.id)})">Edit</button>` : '—'];
    }))) + panel('Customer SKU dictionary', table(['Channel', 'Customer SKU / alias (normalized)', 'Internal SKU', 'Action'], Object.entries(d.frozenAliases || d.hub.aliases).map(([k, s]) => [cname(k.split('|')[0]), esc(k.split('|').slice(1).join('|')), s, editable() ? `<button class="small" data-key="${esc(k)}" onclick="nAliasDelete(this.dataset.key)">Remove</button>` : '—'])) + `<div class="panelbody"><button ${editable() ? '' : 'disabled'} onclick="nAliasDialog()">+ Add customer SKU</button></div>`) + panel('Effective-dated landed cost · EUR/unit', table(['SKU', 'Effective ISO week', 'Factory', 'Domestic handling', 'Freight', 'Duty', 'Inbound', 'Total', 'Action'], skus.flatMap(s => d.commercial.costs[s.id].map(a => [s.id, a.from, dec(a.factory), dec(a.handling), dec(a.freight), dec(a.duty), dec(a.inbound), eur(nCostTotal(a)), editable() ? `<button class="small" onclick="nCostDialog(${jsArg(s.id)},${jsArg(a.from)})">Edit</button>` : '—'])))) + `<div class="panelbody"><button ${editable() ? '' : 'disabled'} onclick="nCostDialog('${filter.s === 'all' ? 'X1' : filter.s}','')">+ Cost version</button></div>` + `<div class="banner">EAN values are illustrative (not real product identifiers). Customer codes are channel-scoped and shared with Excel/PDF mapping. Cost versions are estimates, not accounting postings.</div>`;
}
function nProductDialog(s) {
    let p = D.commercial.products[s];
    drawer('Product master · ' + s, `<form onsubmit="event.preventDefault();nProductSave('${s}',this)"><div class="field"><label>EAN-13</label><input name="ean" value="${esc(p.ean)}" maxlength="13" pattern="[0-9]{13}" required></div><div class="field"><label>Color</label><input name="color" value="${esc(p.color)}" required></div><div class="field"><label>Market version</label><input name="market" value="${esc(p.market)}" required></div><div class="field"><label>Default CN route (new stock lots)</label><select name="route">${selectOpts(['AIR', 'RAIL', 'SEA'].map(k => [k, D.network.routes[k].name]), p.route)}</select></div><button class="primary">Save product</button></form>`);
}
function nProductSave(s, f) {
    if (!needDraft())
        return;
    let v = Object.fromEntries(new FormData(f));
    if (!/^\d{13}$/.test(v.ean) || nEAN(v.ean.slice(0, 12)) !== v.ean || Object.entries(D.commercial.products).some(([k, p]) => k !== s && p.ean === v.ean) || Object.entries(D.hub.aliases).some(([k, x]) => k.split('|')[1] === norm(v.ean) && x !== s)) {
        notify('Invalid, duplicate or conflicting EAN', true);
        return;
    }
    D.commercial.products[s] = v;
    closeDrawer();
    change('Product master', s + ' updated');
}
function nAliasDialog() {
    drawer('Add customer SKU', `<form onsubmit="event.preventDefault();nAliasSave(this)"><div class="field"><label>Channel</label><select name="c">${selectOpts(channels.map(c => [c.id, c.name]), filter.c)}</select></div><div class="field"><label>External SKU</label><input name="external" required maxlength="100"></div><div class="field"><label>Internal SKU</label><select name="s">${selectOpts(skus.map(s => [s.id, s.name]), filter.s)}</select></div><button class="primary">Save mapping</button></form>`);
}
function nAliasSave(f) {
    if (!needDraft())
        return;
    let v = Object.fromEntries(new FormData(f)), n = norm(v.external), k = v.c + '|' + n, known = nIdentity(D, v.c, v.external);
    if (!n || known && known !== v.s) {
        notify('Conflicting product identity; remove old alias first', true);
        return;
    }
    D.hub.aliases[k] = v.s;
    closeDrawer();
    change('Customer SKU mapping', k + ' → ' + v.s);
}
function nAliasDelete(k) {
    if (!needDraft() || !uiConfirm('Remove this customer alias? Existing imported records remain unchanged.'))
        return;
    delete D.hub.aliases[k];
    change('Customer SKU mapping removed', k);
}
function nIdentity(d, c, x) {
    let n = norm(x);
    return d.hub?.aliases[c + '|' + n] || Object.entries(d.commercial?.products || {}).find(([s, p]) => p.ean === String(x).trim())?.[0] || skus.find(s => norm(s.id) === n || norm(s.name) === n)?.id || '';
}
function nCostDialog(s, iso) {
    let a = iso ? D.commercial.costs[s].find(x => x.from === iso) : nCost(D, s, '2027-W01');
    drawer('Cost version · ' + s, `<form onsubmit="event.preventDefault();nCostSave('${s}','${iso}',this)"><div class="field"><label>Effective ISO week</label><input name="from" value="${iso || '2027-W01'}" required ${iso ? 'readonly' : ''}></div>${['factory', 'handling', 'freight', 'duty', 'inbound'].map(k => `<div class="field"><label>${k}</label><input name="${k}" type="number" step="0.01" min="0" max="1000000" value="${a?.[k] || 0}" required></div>`).join('')}<button class="primary">Save cost version</button></form>`);
}
function nCostSave(s, old, f) {
    if (!needDraft())
        return;
    let a = Object.fromEntries(new FormData(f)), ks = ['factory', 'handling', 'freight', 'duty', 'inbound'];
    if (!/^(2026|2027)-W\d{2}$/.test(a.from) || !nWeeks(+a.from.slice(0, 4)).some(x => x.iso === a.from) || ks.some(k => !Number.isFinite(+a[k]) || +a[k] < 0 || +a[k] > 1e6) || (!old && D.commercial.costs[s].some(x => x.from === a.from))) {
        notify('Invalid or duplicate cost version', true);
        return;
    }
    ks.forEach(k => a[k] = +a[k]);
    D.commercial.costs[s] = D.commercial.costs[s].filter(x => x.from !== old).concat(a);
    closeDrawer();
    change('Cost version', s + ' · ' + a.from);
}
function nMarginPanel(d) {
    let rows = pairs().map(([c, s]) => {
        let x = series(d, c, s).find(x => x.w === filter.w), cost = nCostTotal(nCost(d, s, week(filter.w))), rev = x.netRevenue, cogs = cost == null ? null : cost * x.si;
        return { c, s, x, cost, rev, cogs, gp: cogs == null ? null : rev - cogs };
    });
    let rev = rows.reduce((a, x) => a + x.rev, 0), known = rows.every(x => x.gp !== null), gp = rows.reduce((a, x) => a + (x.gp || 0), 0);
    return panel('Estimated gross margin · ' + week(filter.w), `<div class="panelbody cards">${kpi('Net sales estimate', eur(rev))}${kpi('COGS estimate', known ? eur(rev - gp) : '—')}${kpi('Gross profit estimate', known ? eur(gp) : '—')}${kpi('Gross margin', known && rev ? pct(gp / rev) : '—')}</div>` + table(['Channel', 'SKU', 'SI', 'Landed cost / unit', 'Net revenue', 'Est. COGS', 'Est. gross profit', 'Margin'], rows.map(r => [cname(r.c), r.s, fmt(r.x.si), eur(r.cost), eur(r.rev), eur(r.cogs), eur(r.gp), r.gp != null && r.rev ? pct(r.gp / r.rev) : '—'])) + `<div class="panelbody muted">Planning estimate only: SI × effective landed cost. Freight in product cost is a standard assumption, not automatically replaced by transport route quotes. Excludes operating expenses and other financial adjustments.</div>`);
}
