/* Deterministic calculations. No DOM, storage, app state or network. */
const GTMCore = (() => {
    function dos(stock, out) {
        if (stock <= 0)
            return { n: 0, lower: false };
        let rem = stock;
        for (let i = 0; i < out.length; i++) {
            if (out[i] > 0 && rem <= out[i])
                return { n: i * 7 + rem / out[i] * 7, lower: false };
            rem -= out[i];
        }
        return { n: out.length * 7, lower: true };
    }
    const tdSum = (a, f) => a.reduce((t, x) => t + (x[f] ?? 0), 0);
    function tdTotal(rows) {
        let t = {};
        for (let f of ['si', 'so', 'rev', 'gp', 'profit', 'cogs', 'opex', 'baseRev', 'request', 'gap'])
            t[f] = tdSum(rows, f);
        t.gm = t.rev > 0 ? t.gp / t.rev : null;
        t.spend = rows.reduce((a, r) => a + r.trade.forecast, 0);
        t.actualSpend = rows.reduce((a, r) => a + r.trade.actual, 0);
        t.commit = rows.reduce((a, r) => a + r.trade.commit, 0);
        t.stockRisk = rows.filter(r => r.closing < 0).length;
        t.actualSI = tdSum(rows, 'actualSI');
        t.actualSO = tdSum(rows, 'actualSO');
        return t;
    }
    function computeAggregate(d, ps, series, allweeks) {
        let rows = ps.map(([c, s]) => series(d, c, s));
        return allweeks.map((w, i) => {
            let rs = rows.map(r => r[i]);
            let t = { w };
            for (let f of ['opening', 'actual', 'soActual', 'stActual', 'stockActual', 'expected', 'alloc', 'orderSI', 'si', 'so', 'st', 'closing', 'physical', 'gap', 'suggest', 'request', 'effective', 'po', 'intent', 'weighted', 'uncovered', 'netRevenue', 'gmv'])
                t[f] = rs.every(r => r[f] == null) ? null : rs.reduce((a, r) => a + (r[f] ?? 0), 0);
            let units = t.si || 0;
            t.brand = units ? rs.reduce((a, r) => a + r.brand * r.si, 0) / units : null;
            t.rebate = units ? rs.reduce((a, r) => a + r.rebate * r.si, 0) / units : null;
            t.retail = t.so ? t.gmv / t.so : null;
            if (rs.length === 1) {
                t.brand = rs[0].brand;
                t.retail = rs[0].retail;
                t.rebate = rs[0].rebate;
            }
            t.target = rs.length === 1 ? rs[0].target : null;
            t.promo = rs.length === 1 ? rs[0].promo : 'Mixed';
            t.capacity = d.resources.filter(r => r.w === w && ps.some(x => x[1] === r.s)).reduce((a, r) => a + r.qty, 0);
            if (w < 0)
                t.capacity = null;
            t.prodCapacity = w < 0 ? null : (d.cap?.lines || []).filter(r => r.pw === w && ps.some(x => x[1] === r.s)).reduce((a, r) => a + r.qty, 0);
            t.unallocated = d.resources.filter(r => r.w === w && ps.some(x => x[1] === r.s)).reduce((a, r) => a + r.qty - d.alloc.filter(a => a.r === r.id).reduce((t, a) => t + a.qty, 0), 0);
            if (w < 0)
                t.unallocated = null;
            return t;
        }).map((t, i, arr) => ({ ...t, dos: dos(t.physical, arr.slice(i + 1).map(x => x.so)) }));
    }
    function createSeriesEngine({ past, future, key, parts, intentStats, actualCurrent }) {
        function computeSeries(d, c, s) {
            let a = [], stock = d.opening[key(c, s, 0)], pp = parts(d, c, s);
            for (let w of past) {
                let h = d.history[key(c, s, w)];
                a.push({ ...h, w, soActual: h.so, stActual: h.st, stockActual: h.closing, actual: h.si, expected: 0, request: null, effective: null, alloc: null, po: null, intent: null, weighted: null, uncovered: null, gap: null, suggest: null, netRevenue: h.si * (h.brand - h.rebate), gmv: h.so * h.retail, physical: h.closing });
            }
            for (let w of future) {
                let closed = w === 0 && d.trade?.closed?.[key(c, s, w)] && d.hub.current[key(c, s, w)]?.si != null && d.hub.current[key(c, s, w)]?.so != null, p = closed ? { ...d.plans[key(c, s, w)], so: actualCurrent(d, c, s).so } : d.plans[key(c, s, w)], st = intentStats(d, c, s, w), actual = w === 0 ? actualCurrent(d, c, s).si : pp.filter(x => x.stage === 'Delivered' && x.w === w).reduce((t, x) => t + x.qty, 0), orderSI = closed ? 0 : pp.filter(x => ['In transit', 'Confirmed'].includes(x.stage) && x.w === w).reduce((t, x) => t + x.qty, 0), alloc = closed ? 0 : d.alloc.filter(x => x.c === c && d.resources.some(r => r.id === x.r && r.s === s && r.w === w)).reduce((t, x) => t + x.qty, 0), expected = orderSI + alloc, si = actual + expected, opening = stock, closing = closed && d.hub.current[key(c, s, w)]?.closing != null ? d.hub.current[key(c, s, w)].closing : opening + si - p.so, next = d.plans[key(c, s, w + 1)]?.so ?? p.so, target = p.target * next / 7, suggest = Math.max(0, Math.ceil(target + p.so - opening - si)), gap = Math.max(0, st.effective - si);
                stock = closing;
                a.push({ ...p, ...st, w, soActual: w === 0 ? actualCurrent(d, c, s).so : null, stActual: w === 0 ? actualCurrent(d, c, s).st : null, stockActual: w === 0 ? actualCurrent(d, c, s).closing : null, opening, actual, expected, alloc, orderSI, si, st: c === 'C' ? Math.round(p.so * 1.05) : 0, closing, physical: Math.max(0, closing), gap, suggest, netRevenue: si * (p.brand - p.rebate), gmv: p.so * p.retail });
            }
            a.forEach((r, i) => r.dos = dos(r.physical, a.slice(i + 1).map(x => x.so)));
            return a;
        }
        return computeSeries;
    }
    return Object.freeze({ dos, computeAggregate, tdTotal, createSeriesEngine });
})();
if (typeof module !== "undefined" && module.exports)
    module.exports = GTMCore;
