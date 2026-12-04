function seed() {
    let d = { plans: {}, history: {}, histForecast: {}, opening: {}, resources: [], alloc: [], orders: [], intents: [], actions: [], audit: [], imports: [], exceptions: {}, versions: [], nextVersion: 2, stage: 'Draft', thresholds: { low: 14, high: 42 }, updated: now() };
    for (let ci = 0; ci < 3; ci++)
        for (let si = 0; si < 5; si++) {
            let c = channels[ci].id, s = skus[si], stock = 600 + ci * 90 - si * 70;
            for (let w = -8; w < 0; w++) {
                let so = 180 + ci * 37 + (4 - si) * 40 + rng(ci, si, w), siq = so + (rng(si, ci, w + 8) % 91 - 45);
                let st = c === 'C' ? Math.round(so * 1.05) : 0;
                d.history[key(c, s.id, w)] = { opening: stock, si: siq, so, st, closing: stock + siq - so, brand: s.brand, retail: s.price, rebate: 10, promo: '—' };
                stock += siq - so;
                for (let lag = 1; lag <= 8; lag++)
                    d.histForecast[key(c, s.id, w) + '|' + lag] = Math.max(0, Math.round(so * (1 + (rng(ci + lag, si, w) - 50) / 100 * (.15 + lag * .075))));
            }
            d.opening[key(c, s.id, 0)] = stock;
            for (let w = 0; w < 26; w++) {
                let so = 180 + ci * 37 + (4 - si) * 40 + rng(ci, si, w) + (w === 3 ? 80 : 0);
                if (c === 'A' && s.id === 'X1' && w === 2)
                    so = 500;
                d.plans[key(c, s.id, w)] = { so, request: so + 50, brand: s.brand, retail: s.price - (w === 3 ? 30 : 0), rebate: w === 3 ? 20 : 10, promo: w === 3 ? 'Holiday promo' : '—', target: 21 };
                if (c === 'A' && s.id === 'X1' && w === 2)
                    d.plans[key(c, s.id, w)].request = 1000;
            }
        }
    for (const s of skus)
        for (let w = 0; w < 26; w++) {
            let qty = s.id === 'X1' && w === 2 ? 1000 : Math.round(channels.reduce((a, c) => a + d.plans[key(c.id, s.id, w)].request, 0) * (.72 + (rng(w, skus.indexOf(s), 1) % 25) / 100));
            let id = `R-${s.id}-${w}`;
            d.resources.push({ id, s: s.id, w, qty, type: w === 0 ? 'Available stock' : w === 1 ? 'Inbound supply' : 'Production allocation' });
            if (s.id === 'X1' && w === 2) {
                d.alloc.push({ id: 'AL-DEMO-A', r: id, c: 'A', qty: 600 }, { id: 'AL-DEMO-B', r: id, c: 'B', qty: 400 });
            }
            else {
                let rem = qty;
                for (const c of channels) {
                    let q = Math.min(rem, Math.round(d.plans[key(c.id, s.id, w)].request * .78));
                    if (q > 0)
                        d.alloc.push({ id: `AL-${s.id}-${w}-${c.id}`, r: id, c: c.id, qty: q });
                    rem -= q;
                }
            }
        }
    d.orders = [{ id: 'PO-A-001', c: 'A', s: 'X1', sap: '51000001', requested: 0, qty: 1000, parts: [{ id: 'F001', sl: '001', qty: 350, stage: 'Delivered', w: 0, req: 0, dn: 'DN-80001', hawb: 'HAWB-FR-001' }, { id: 'F002', sl: '001', qty: 250, stage: 'In transit', w: 1, req: 0, dn: 'DN-80002', hawb: 'HAWB-FR-002' }, { id: 'F003', sl: '002', qty: 400, stage: 'Confirmed', w: 2, req: 2, dn: '', hawb: '' }] }, { id: 'PO-B-002', c: 'B', s: 'X2', sap: '51000002', requested: 1, qty: 280, parts: [{ id: 'F004', sl: '001', qty: 280, stage: 'In transit', w: 2, req: 1, dn: 'DN-80003', hawb: 'HAWB-FR-003' }] }, { id: 'PO-C-003', c: 'C', s: 'L1', sap: '51000003', requested: 1, qty: 220, parts: [{ id: 'F005', sl: '001', qty: 220, stage: 'Confirmed', w: 1, req: 1, dn: '', hawb: '' }] }, { id: 'PO-A-004', c: 'A', s: 'X1', sap: '51000004', requested: 2, qty: 200, parts: [{ id: 'F006', sl: '001', qty: 200, stage: 'Confirmed', w: 2, req: 2, dn: '', hawb: '' }] }];
    // Supply pools represent residual unlinked supply; order fragments represent separately committed stock.
    d.intents = [{ id: 'INT-001', c: 'A', s: 'X1', w: 2, qty: 300, converted: 0, p: .8 }, { id: 'INT-002', c: 'B', s: 'X2', w: 3, qty: 180, converted: 0, p: .65 }, { id: 'INT-003', c: 'C', s: 'L1', w: 4, qty: 250, converted: 0, p: .6 }];
    d.actions = [{ id: 'ACT-001', title: 'Review Nova X W51 allocation', owner: 'Country Planning', due: 2, state: 'Open', note: 'Review channel priorities and residual supply.' }, { id: 'ACT-002', title: 'Confirm late shipment PO-B-002', owner: 'Fulfillment', due: 1, state: 'Open', note: 'Check revised ETA with logistics.' }];
    let snap = makeSnapshot(d, 'V1', 'Initial consensus');
    d.versions.push(snap);
    return d;
}
function makeSnapshot(d, id, note) {
    return { id, note, time: now(), plans: clone(d.plans), resources: clone(d.resources), alloc: clone(d.alloc), orders: clone(d.orders), intents: clone(d.intents), ...(d.cap ? { cap: clone(d.cap) } : {}), ...(d.network ? { network: clone(d.network), commercial: clone(d.commercial), frozenAliases: clone(d.hub.aliases) } : {}), ...(d.trade ? { trade: clone({ ...d.trade, scenarios: [], reviews: [] }) } : {}), ...(d.erp ? { erp: clone(d.erp) } : {}), ...(d.hub ? { history: clone(d.history), histForecast: clone(d.histForecast), opening: clone(d.opening), hub: clone(d.hub), bp: clone(d.bp) } : {}) };
}
let D;
let page = 'Overview', filter = { c: 'all', s: 'all', w: 2, v: 'draft' }, historyOn = true, orderSearch = '', exceptionOnly = true, selectedOrder = '', accuracyLag = 2;
let storageOK = true, loadWarning = '';
function persist() {
    if (loadWarning)
        return;
    try {
        localStorage.setItem(KEY, JSON.stringify(D));
        storageOK = true;
    }
    catch (e) {
        storageOK = false;
    }
}
function notify(msg, error = false) {
    let el = document.getElementById('toast');
    el.className = 'toast' + (error ? ' error' : '');
    el.textContent = msg;
    uiLocalize(el);
    clearTimeout(notify.t);
    notify.t = setTimeout(() => {
        el.className = '';
        el.textContent = '';
    }, 4000);
}
function audit(op, detail) {
    D.audit.unshift({ time: now(), op, detail });
    D.updated = now();
    persist();
}
function change(op, detail) {
    D.stage = 'Draft';
    audit(op, detail);
    render();
}
function view() {
    let s = D.trade?.scenarios.find(x => x.id === filter.v);
    if (s)
        return { ...s.state, versions: D.versions, audit: D.audit, imports: D.imports };
    let v = D.versions.find(v => v.id === filter.v);
    return v ? { ...D, ...v } : D;
}
function editable() {
    return filter.v === 'draft';
}
function needDraft() {
    if (!editable()) {
        notify('Published versions are read-only. Switch to Live draft.', true);
        return false;
    }
    return true;
}
function pairs() {
    return channels.filter(c => filter.c === 'all' || c.id === filter.c).flatMap(c => skus.filter(s => filter.s === 'all' || s.id === filter.s).map(s => [c.id, s.id]));
}
