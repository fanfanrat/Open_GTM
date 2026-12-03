/* Economic evaluation and scenario engine. Explicit dependencies; no UI state or ERP writes. */
function createTradingEngine({ tdRecords, tdPairs, tdWeeks, tdTotal, tdSum, tdState, tdModel, tdMonth, tdSnapshotMetrics, seriesBase, actualCurrent, allocated, tdMonthBP, tdModelSpend, TD_MODELS, future, key, now }) {
    function tdFund(d, m) {
        let cfg = d.trade.months[m], rows = tdRecords(d, tdPairs(), tdWeeks(m)), t = tdTotal(rows), pre = t.baseRev - t.cogs - t.opex, gmCap = t.baseRev - t.cogs / (1 - cfg.gm / 100), pnlCap = pre - cfg.target, forecastCap = Math.min(cfg.budget, cfg.mode === 'fixed' ? cfg.allowance * t.si : Infinity, gmCap, pnlCap);
        let ar = rows.filter(r => r.actualSI != null), asi = tdSum(ar, 'actualSI'), arev = ar.reduce((a, r) => a + r.actualSI * (r.brand - r.rebate), 0), acost = ar.reduce((a, r) => a + r.actualSI * r.cost, 0), apre = arev - acost - d.trade.opex * asi, apnl = apre - cfg.target * asi / Math.max(1, t.si), agm = arev - acost / (1 - cfg.gm / 100), earnedCap = Math.min(cfg.budget, cfg.mode === 'fixed' ? cfg.allowance * asi : Infinity, apnl, agm);
        let used = t.actualSpend + t.commit + cfg.reserve;
        return { cfg, t, forecastCap, earnedCap, gmCap, pnlCap, used, remaining: forecastCap - used, earned: earnedCap - used, available: Math.max(0, (cfg.forecast ? forecastCap : Math.min(earnedCap, forecastCap)) - used), asi };
    }
    function tdSim(d, actions, month, id = 'PREVIEW', includeState = true) {
        let state = tdState(d), fund = tdFund(d, month), before = tdTotal(tdRecords(d, tdPairs(), tdWeeks(month))), results = [], errors = [], seen = new Set();
        for (let x of [...actions].sort((a, b) => a.w - b.w)) {
            let k = key(x.c, x.s, x.w), l = state.trade.models[tdModel(x.s).id];
            if (!future.includes(x.w) || tdMonth(x.w) !== month || x.w < l.start || x.w > l.end || seen.has(k) || state.trade.closed?.[k] || state.trade.actions.some(a => key(a.c, a.s, a.w) === k)) {
                errors.push('Invalid, duplicate or already approved action: ' + k);
                continue;
            }
            seen.add(k);
            let p = state.plans[k], base = tdSnapshotMetrics(d, x.c, x.s, x.w), r = seriesBase(state, x.c, x.s).find(r => r.w === x.w), act = x.w === 0 ? actualCurrent(state, x.c, x.s) : { so: 0, si: 0 };
            let startSO = act.so ?? 0, startSI = act.si ?? 0, remaining = Math.max(0, p.so - startSO), desired = Math.round(remaining * x.uplift / 100), requested = Math.round(desired * x.conversion / 100), added = 0, allocs = [];
            if (startSO > p.so) {
                errors.push('Reported SO exceeds baseline forecast: ' + k);
                continue;
            }
            for (let source of state.resources.filter(r => r.s === x.s && r.w === x.w).sort((a, b) => a.id.localeCompare(b.id))) {
                let q = Math.min(requested - added, source.qty - allocated(state, source.id));
                if (q <= 0)
                    continue;
                let a = state.alloc.find(a => a.r === source.id && a.c === x.c);
                if (a)
                    a.qty += q;
                else
                    state.alloc.push({ id: 'TD-' + id + '-' + source.id + '-' + x.c, r: source.id, c: x.c, qty: q });
                allocs.push({ r: source.id, q });
                added += q;
                if (added >= requested)
                    break;
            }
            let inc = Math.min(desired, Math.max(0, r.closing + added));
            p.so += inc;
            p.request += requested;
            p.retail = x.retail;
            p.promo = x.label;
            let a = { ...x, id: id + '-' + results.length, scenario: id, startSO, startSI, baseSO: base.so, status: 'approved', approvedSpend: 0 };
            state.trade.actions.push(a);
            let result = tdSnapshotMetrics(state, x.c, x.s, x.w);
            a.approvedSpend = result.spend;
            results.push({ a, base, result, desired, inc, requested, added, allocs });
        }
        let after = tdTotal(tdRecords(state, tdPairs(), tdWeeks(month))), spend = results.reduce((a, r) => a + r.result.spend, 0), bp = tdMonthBP(d, tdPairs(), month);
        if (spend > fund.available + .00001)
            errors.push('Spend exceeds frozen category headroom');
        if (after.gm == null || after.gm < fund.cfg.gm / 100 - 1e-8)
            errors.push('Category gross margin floor not met');
        if (after.profit < fund.cfg.target - 1e-8)
            errors.push('Category contribution target not met');
        for (let m of TD_MODELS) {
            let e = fund.cfg.envelopes[m.id], extra = results.filter(r => tdModel(r.a.s).id === m.id).reduce((a, r) => a + r.result.spend, 0);
            if (e != null && tdModelSpend(d, month, m.id) + extra > e + 1e-8)
                errors.push(m.name + ' envelope exceeded');
        }
        let stockBefore = tdTotal(tdRecords(d, tdPairs(), future)), stockAfter = tdTotal(tdRecords(state, tdPairs(), future));
        let baselineShort = tdRecords(d, tdPairs(), future).reduce((a, r) => a + Math.max(0, -r.closing), 0), newShort = tdRecords(state, tdPairs(), future).reduce((a, r) => a + Math.max(0, -r.closing), 0);
        let warning = newShort > baselineShort ? 'Projected cumulative channel shortage worsens outside / within action weeks; inspect PSI before approval.' : '';
        return { id, month: month, results, before, after, spend, bp, fund: fund.available, errors, warning, stockBefore: stockBefore.stockRisk, stockAfter: stockAfter.stockRisk, ...(includeState ? { state } : {}), time: now() };
    }
    return Object.freeze({ tdFund, tdSim });
}
if (typeof module !== 'undefined' && module.exports)
    module.exports = { createTradingEngine };
