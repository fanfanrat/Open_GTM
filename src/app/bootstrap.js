const computeAllocation = createAllocationEngine({ channels, erpLock, nDue, nEarliest });
const { tdFund, tdSim } = createTradingEngine({ tdRecords, tdPairs, tdWeeks, tdTotal, tdSum, tdState, tdModel, tdMonth, tdSnapshotMetrics, seriesBase, actualCurrent, allocated, tdMonthBP, tdModelSpend, TD_MODELS, future, key, now });
const computeSeries = GTMCore.createSeriesEngine({ past, future, key, parts, intentStats, actualCurrent });
/* One initialization / migration path. No feature-level persistence or render calls. */
function ensureUnlocked(oid, pid) {
    const [, p] = fxFind(oid, pid);
    if (!p || erpLock(p)) {
        notify('ERP task or backorder locked / missing', true);
        return false;
    }
    return true;
}
function initializeState(d) {
    initV2(d);
    initV3(d);
    fxInit(d);
    nInit(d);
    tdInit(d);
    for (const v of d.versions) {
        if (!v.trade)
            v.trade = clone({ ...d.trade, actions: [], scenarios: [], reviews: [] });
    }
    erpInit(d);
    return d;
}
function createDemoState() {
    return initializeState(seed());
}
function resetTransientState() {
    filter = { c: 'all', s: 'all', w: 2, v: 'draft' };
    historyOn = true;
    orderSearch = '';
    exceptionOnly = true;
    selectedOrder = '';
    accuracyLag = 2;
    psiExtended = false;
    H = { tab: 'inbox', raw: [], sheets: [], sheet: 0, name: 'Pasted data', channel: 'A', layout: 'long', header: 0, skuCol: 0, weekCol: 1, metricCol: 1, year: 2026, map: {}, aliases: {}, rows: [], issues: [], save: true, templateName: '', rawText: '' };
    CAP = { tab: 'monthly', month: 2, paste: '', preview: [], errors: [], raw: [], source: 'Pasted capacity', confirmed: false };
    FX = { tab: 'work', status: 'All', selected: [], date: FX_DATE, expanded: ['PO-DEMO-008'] };
    PI = poFresh();
    NI = { tab: 'network', paste: '', preview: [], error: '', checked: false };
    NA = { preview: [], sig: '', error: '', scope: 'all' };
    NC = { year: 2027, channel: 'A', sku: 'X1', tab: 'calendar' };
    TD = { tab: 'cockpit', model: 'X', sku: 'all', c: 'all', month: '2026-12', clock: 'life', actions: [], preview: null, objective: 'profit', show: '', error: '' };
    closeDrawer();
}
function loadState() {
    let raw = null;
    try {
        raw = localStorage.getItem(KEY) ?? localStorage.getItem(PREVIOUS_KEY);
        if (raw !== null) {
            let d = JSON.parse(raw);
            validateState(d);
            initializeState(d);
            validateState(d);
            return d;
        }
    }
    catch (e) {
        loadWarning = 'Saved data could not be loaded: ' + e.message + '. Using a synthetic session; original browser records are not overwritten.';
        storageOK = false;
        return createDemoState();
    }
    return createDemoState();
}
function validateState(d) {
    const fail = x => {
        throw Error('Invalid state: ' + x);
    };
    if (!d || typeof d !== 'object' || Array.isArray(d))
        fail('root');
    for (const k of ['plans', 'history', 'opening', 'histForecast', 'exceptions', 'thresholds'])
        if (!d[k] || typeof d[k] !== 'object' || Array.isArray(d[k]))
            fail(k);
    for (const k of ['resources', 'alloc', 'orders', 'intents', 'actions', 'versions', 'audit', 'imports'])
        if (!Array.isArray(d[k]))
            fail(k);
    for (const c of channels)
        for (const s of skus) {
            for (const w of future) {
                let p = d.plans[key(c.id, s.id, w)];
                if (!p || !['so', 'request', 'brand', 'retail', 'rebate', 'target'].every(k => Number.isFinite(p[k]) && p[k] >= 0))
                    fail('plan ' + key(c.id, s.id, w));
            }
            for (const w of past) {
                let h = d.history[key(c.id, s.id, w)];
                if (!h || !['si', 'so', 'closing', 'brand', 'retail', 'rebate'].every(k => Number.isFinite(h[k])))
                    fail('history ' + key(c.id, s.id, w));
            }
            if (!Number.isFinite(d.opening[key(c.id, s.id, 0)]))
                fail('opening inventory');
        }
    const safeId = x => typeof x === 'string' && /^[A-Za-z0-9._:/|\-]+$/.test(x), ids = new Set();
    for (const o of d.orders) {
        if (!safeId(o.id) || ids.has(o.id) || !channels.some(c => c.id === o.c) || !skus.some(s => s.id === o.s) || !Number.isInteger(o.qty) || o.qty < 0 || !Array.isArray(o.parts) || o.parts.reduce((n, p) => n + p.qty, 0) !== o.qty)
            fail('order ' + o.id);
        ids.add(o.id);
        for (const p of o.parts) {
            if (!safeId(p.id) || ids.has(p.id) || !Number.isInteger(p.qty) || p.qty <= 0 || !['Confirmed', 'Unconfirmed', 'In transit', 'Delivered'].includes(p.stage))
                fail('order fragment');
            ids.add(p.id);
        }
    }
    const resources = new Map();
    for (const r of d.resources) {
        if (!safeId(r.id) || resources.has(r.id) || !Number.isFinite(r.qty) || r.qty < 0 || !skus.some(s => s.id === r.s))
            fail('resource ' + r.id);
        resources.set(r.id, r);
    }
    let totals = new Map();
    for (const a of d.alloc) {
        if (!resources.has(a.r) || !Number.isFinite(a.qty) || a.qty < 0 || !channels.some(c => c.id === a.c))
            fail('allocation');
        totals.set(a.r, (totals.get(a.r) || 0) + a.qty);
    }
    for (const [id, n] of totals)
        if (n > resources.get(id).qty + 1e-8)
            fail('allocation exceeds residual supply ' + id);
    return true;
}
// Atomic in-memory draft commits: validate a detached candidate before replacing the live model.
// Local storage remains best-effort, not a transactional database.
function commitDraft(mutate, operation, detail) {
    if (!needDraft())
        return false;
    let candidate = clone(D);
    try {
        mutate(candidate);
        validateState(candidate);
    }
    catch (e) {
        notify('Operation rejected: ' + e.message, true);
        return false;
    }
    D = candidate;
    change(operation, detail);
    return true;
}
// Corrupt prior state stays untouched until the user explicitly resets.
function bootstrap() {
    D = loadState();
    try {
        render();
    }
    catch (e) {
        if (loadWarning)
            throw e;
        loadWarning = 'Saved state failed to render: ' + e.message + '. Original browser records preserved.';
        storageOK = false;
        D = createDemoState();
        resetTransientState();
        render();
    }
    if (!loadWarning)
        persist();
    if (loadWarning)
        notify(loadWarning, true);
}
// Public query facade for future AI/API adapters. Read-only results are detached from live state.
function queryScope(scope = {}) {
    const c = scope.channel ?? 'all', s = scope.sku ?? 'all';
    if (!['all', ...channels.map(x => x.id)].includes(c) || !['all', ...skus.map(x => x.id)].includes(s))
        throw Error('Unknown channel or SKU');
    return channels.filter(x => c === 'all' || x.id === c).flatMap(x => skus.filter(y => s === 'all' || y.id === s).map(y => [x.id, y.id]));
}
function queryVersion(id = 'draft') {
    if (id === 'draft')
        return D;
    let t = D.trade.scenarios.find(x => x.id === id);
    if (t)
        return t.state;
    let v = D.versions.find(x => x.id === id);
    if (!v)
        throw Error('Unknown version');
    return { ...D, ...v };
}
function simulateTradingRequest(input) {
    const { month, actions } = input || {};
    if (!Object.hasOwn(D.trade.months, month) || !Array.isArray(actions) || actions.length < 1 || actions.length > 5)
        throw Error('Provide a budget month and one to five actions');
    for (const a of actions) {
        if (!a || !channels.some(c => c.id === a.c) || !skus.some(s => s.id === a.s) || !future.includes(a.w) || tdMonth(a.w) !== month || typeof a.label !== 'string' || a.label.length > 80 || !['all', 'increment'].includes(a.basis))
            throw Error('Invalid action scope or label');
        for (const [k, max] of Object.entries({ retail: 10000, uplift: 300, conversion: 100, rebate: 10000, siRebate: 10000, fee: 10000000 })) {
            if (!Number.isFinite(a[k]) || a[k] < 0 || a[k] > max)
                throw Error('Invalid action parameter: ' + k);
        }
    }
    const result = tdSim(D, clone(actions), month, 'API-PREVIEW', false);
    return clone(result);
}
const GTMOS = Object.freeze({ version: '0.8.0', simulateTrading: simulateTradingRequest, getMarket: () => clone(MARKET), getPSI: (scope = {}) => clone(aggregate(queryVersion(scope.version), queryScope(scope))), getTradeFund: (month, version = 'draft') => {
        let d = queryVersion(version);
        if (!Object.hasOwn(d.trade.months, month))
            throw Error('Unknown budget month');
        return clone(tdFund(d, month));
    }, getLifecycle: (model, channel = 'all', sku = 'all', version = 'draft') => {
        let d = queryVersion(version);
        if (!Object.hasOwn(d.trade.models, model))
            throw Error('Unknown model');
        queryScope({ channel, sku });
        return clone(tdLife(d, model, channel, sku));
    } });
Object.defineProperty(window, 'GTMOS', { value: GTMOS, writable: false, configurable: false });
const pages = { 'ERP Integration': erpPage, 'Product Trading': tdProductPage, 'Inventory': nInvPage, 'Allocation Engine': nAllocationPage, 'Commercial Calendar': nCommercialPage, 'Product Master': nMasterPage, 'Overview': overview, 'Annual BP': bpPage, 'Data Hub': hubPage, 'Order Tracker': fulfillmentPage, 'Supply & Allocation': supplyPage, 'Supply Planning': capacityPage, 'Demand Planning': demandPage, 'PSI Workspace': psi, 'S&OP Workspace': sop, 'Planning Accuracy': accuracy, 'SMR': smr, 'Exceptions': exceptions, 'Settings & Imports': settings };
function render() {
    let old = document.getElementById('psiscroll'), scroll = old ? [old.scrollLeft, old.scrollTop] : null;
    document.getElementById('nav').innerHTML = navs.map(([p, i, g]) => `${g ? `<div class="navlabel">${g}</div>` : ''}<button class="nav ${p === page ? 'active' : ''}" onclick="go('${p}')"><b>${i}</b>${p}</button>`).join('');
    document.getElementById('crumb').textContent = page;
    document.getElementById('status').textContent = storageOK ? 'Local storage' : 'Session only';
    document.getElementById('app').innerHTML = (loadWarning ? `<div class="banner">${esc(loadWarning)}</div>` : '') + pages[page](view()) + `<div class="foot">GTM OS Prototype 0.8.0 · Architecture Foundation · Synthetic France workspace · Planning cycle 2026-W49 · ${filter.v === 'draft' ? 'Live draft' : filter.v + ' frozen'} · Updated ${new Date(D.updated).toLocaleString()} · Not connected to SAP</div>`;
    applyUiLanguage();
    let fresh = document.getElementById('psiscroll');
    if (fresh && scroll) {
        fresh.scrollLeft = scroll[0];
        fresh.scrollTop = scroll[1];
    }
}
bootstrap();
