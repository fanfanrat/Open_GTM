// v0.6 — integrated lifecycle and trading sandbox. No external services.
const TD_MODELS = [{ id: 'X', name: 'Nova X Series', skus: ['X1', 'X2'], start: -8, end: 25 }, { id: 'L', name: 'Nova Lite', skus: ['L1'], start: -12, end: 20 }, { id: 'P', name: 'Nova Pro', skus: ['P1'], start: -2, end: 25 }, { id: 'E', name: 'Nova E', skus: ['E1'], start: -15, end: 6 }];
const tdPairs = () => channels.flatMap(c => skus.map(s => [c.id, s.id]));
const tdMonth = w => {
    let [y, m] = weekMonth(w);
    return y + '-' + String(m + 1).padStart(2, '0');
};
const tdMonths = [...new Set(allweeks.map(tdMonth))];
const tdWeeks = m => allweeks.filter(w => tdMonth(w) === m);
const tdIso = w => nISO(nDate(w));
const tdSum = (a, f) => a.reduce((t, x) => t + (x[f] ?? 0), 0);
const tdMoney = v => Number.isFinite(v) ? eur(v) : '—';
const tdRatio = (a, b) => b > 0 ? pct(a / b) : '—';
function tdInit(d) {
    if (d.trade)
        return d;
    d.trade = { models: {}, targets: {}, months: {}, actions: [], scenarios: [], reviews: [], weights: {}, closed: {}, opex: 24 };
    for (let model of TD_MODELS) {
        d.trade.models[model.id] = { start: model.start, end: model.end };
        for (let sku of model.skus) {
            let base = tdPairs().filter(p => p[1] === sku).flatMap(([c, s]) => seriesBase(d, c, s).filter(r => r.w >= model.start && r.w <= model.end));
            let n = model.end - model.start + 1, coverage = new Set(base.map(r => r.w)).size, scale = n / Math.max(1, coverage);
            let si = Math.round(tdSum(base, 'si') * scale * 1.04), so = Math.round(tdSum(base, 'so') * scale * 1.05), rev = tdSum(base, 'netRevenue') * scale;
            let cost = base.reduce((a, r) => a + r.si * nCostTotal(nCost(d, sku, tdIso(r.w))), 0) * scale;
            d.trade.targets[sku] = { si, so, profit: Math.max(0, Math.round((rev - cost - si * 24) * .95)) };
            d.trade.weights[sku] = {};
            for (let w = model.start; w <= model.end; w++) {
                let rr = base.filter(r => r.w === w);
                d.trade.weights[sku][w] = { si: rr.length ? Math.max(1, tdSum(rr, 'si')) : Math.max(1, tdSum(base, 'si') / Math.max(1, coverage)), so: rr.length ? Math.max(1, tdSum(rr, 'so')) : Math.max(1, tdSum(base, 'so') / Math.max(1, coverage)), profit: rr.length ? Math.max(1, rr.reduce((a, r) => a + r.netRevenue - r.si * (nCostTotal(nCost(d, sku, tdIso(r.w))) + 24), 0)) : Math.max(1, (rev - cost - si * 24) / Math.max(1, n)) };
            }
        }
    }
    for (let m of tdMonths) {
        let rows = tdPairs().flatMap(([c, s]) => seriesBase(d, c, s).filter(r => tdMonth(r.w) === m).map(r => ({ ...r, s })));
        let rev = tdSum(rows, 'netRevenue'), cost = rows.reduce((a, r) => a + r.si * nCostTotal(nCost(d, r.s, tdIso(r.w))), 0), si = tdSum(rows, 'si'), pre = rev - cost - si * 24;
        d.trade.months[m] = { budget: Math.max(0, Math.round(pre * .5)), reserve: Math.max(0, Math.round(pre * .025)), target: Math.max(0, Math.round(pre * .65)), gm: 20, mode: 'dynamic', allowance: 20, forecast: true, envelopes: Object.fromEntries(TD_MODELS.map(x => [x.id, null])) };
    }
    return d;
}
function tdCharges(d, c, s, w, r) {
    let out = { contra: 0, fee: 0, actual: 0, commit: 0, forecast: 0 };
    for (let a of d.trade?.actions || []) {
        if (a.c !== c || a.s !== s || a.w !== w)
            continue;
        let settled = a.status === 'settled', contra = settled ? a.actualContra : Math.max(0, a.basis === 'all' ? r.so - a.startSO : r.so - a.baseSO) * a.rebate + Math.max(0, r.si - a.startSI) * a.siRebate, fee = settled ? a.actualFee : a.fee;
        let estimate = contra + fee;
        out.contra += contra;
        out.fee += fee;
        out.forecast += estimate;
        if (settled)
            out.actual += estimate;
        else
            out.commit += Math.max(a.approvedSpend || 0, estimate);
    }
    return out;
}
function series(d, c, s) {
    return seriesBase(d, c, s).map(r => {
        let a = tdCharges(d, c, s, r.w, r);
        return { ...r, netRevenue: r.netRevenue - a.contra, tradeSpend: a.forecast, tradeService: a.fee };
    });
}
function tdRecords(d, ps = tdPairs(), ws = allweeks) {
    let opex = d.trade?.opex ?? 24;
    return ps.flatMap(([c, s]) => seriesBase(d, c, s).filter(r => ws.includes(r.w)).map(r => {
        let a = tdCharges(d, c, s, r.w, r), cost = nCostTotal(nCost(d, s, tdIso(r.w))), cogs = r.si * cost, rev = r.netRevenue - a.contra, profit = rev - cogs - opex * r.si - a.fee;
        let actualSI = r.w < 0 ? r.si : r.w === 0 ? actualCurrent(d, c, s).si : null, actualSO = r.w < 0 ? r.so : r.w === 0 ? actualCurrent(d, c, s).so : null;
        return { ...r, c, s, cost, cogs, rev, gp: rev - cogs, profit, baseRev: r.netRevenue, opex: opex * r.si, trade: a, actualSI, actualSO };
    }));
}
const tdTotal = GTMCore.tdTotal;
function tdModel(s) {
    return TD_MODELS.find(m => m.skus.includes(s));
}
function tdModelSpend(d, m, id) {
    let rows = tdRecords(d, tdPairs().filter(x => tdModel(x[1]).id === id), tdWeeks(m)), t = tdTotal(rows);
    return t.actualSpend + t.commit;
}
function tdTarget(d, ss) {
    return ss.reduce((a, s) => {
        let b = d.trade.targets[s];
        for (let k of ['si', 'so', 'profit'])
            a[k] += b[k];
        return a;
    }, { si: 0, so: 0, profit: 0 });
}
function tdPhased(d, ss, w) {
    let out = { si: 0, so: 0, profit: 0 };
    for (let sku of ss) {
        let m = d.trade.models[tdModel(sku).id], weeks = Array.from({ length: m.end - m.start + 1 }, (_, i) => m.start + i);
        if (!weeks.includes(w))
            continue;
        for (let k of ['si', 'so', 'profit']) {
            let saved = d.trade.weights?.[sku] || {}, known = Object.values(saved), avg = known.length ? known.reduce((a, x) => a + x[k], 0) / known.length : 1, weights = weeks.map(x => Math.max(1, saved[x]?.[k] ?? avg)), total = weights.reduce((a, b) => a + b, 0), goal = d.trade.targets[sku][k], idx = w - m.start, prior = weights.slice(0, idx).reduce((a, b) => a + b, 0);
            out[k] += Math.round(goal * (prior + weights[idx]) / total) - Math.round(goal * prior / total);
        }
    }
    return out;
}
function tdLife(d, id, channel = 'all', sku = 'all') {
    let md = TD_MODELS.find(x => x.id === id), l = d.trade.models[id], ss = md.skus.filter(s => sku === 'all' || s === sku), ps = tdPairs().filter(([c, s]) => ss.includes(s) && (channel === 'all' || channel === c)), ws = allweeks.filter(w => w >= l.start && w <= l.end), rows = tdRecords(d, ps, ws), t = tdTotal(rows);
    return { md, l, ss, ps, ws, rows, t, target: channel === 'all' ? tdTarget(d, ss) : null, complete: ws.length === l.end - l.start + 1 };
}
function tdMonthBP(d, ps, m) {
    let [y, mo] = m.split('-').map(Number), k = mo - 1;
    if (y === 2026 && k >= 10)
        return ps.reduce((a, [c, s]) => {
            let b = d.bp.targets[key(c, s, k)];
            a.si += b.si;
            a.so += b.so;
            return a;
        }, { si: 0, so: 0 });
    if (y === 2027 && k < 3)
        return ps.reduce((a, [c, s]) => {
            let b = d.cap.bp[key(c, s, k)];
            a.si += b.si;
            a.so += b.so;
            return a;
        }, { si: 0, so: 0 });
    return null;
}
let TD = { tab: 'cockpit', model: 'X', sku: 'all', c: 'all', month: '2026-12', clock: 'life', actions: [], preview: null, objective: 'profit', show: '', error: '' };
function tdSet(k, v) {
    TD[k] = v;
    if (k === 'model')
        TD.sku = 'all';
    if (k === 'month')
        TD.actions = [];
    TD.preview = null;
    TD.error = '';
    render();
}
function tdSelectModel(id) {
    TD.model = id;
    TD.sku = 'all';
    TD.c = 'all';
    TD.tab = 'cockpit';
    TD.preview = null;
    go('Product Trading');
}
function tdControls(d) {
    let m = TD_MODELS.find(x => x.id === TD.model);
    return `<div class="filters"><div class="field"><label>Product family</label><select onchange="tdSet('model',this.value)">${TD_MODELS.map(x => opt(x.id, x.name, TD.model)).join('')}</select></div><div class="field"><label>SKU</label><select onchange="tdSet('sku',this.value)">${opt('all', 'All variants', TD.sku)}${m.skus.map(s => opt(s, sname(s), TD.sku)).join('')}</select></div><div class="field"><label>Channel</label><select onchange="tdSet('c',this.value)">${opt('all', 'All channels', TD.c)}${channels.map(c => opt(c.id, c.name, TD.c)).join('')}</select></div><div class="field"><label>Budget period</label><select onchange="tdSet('month',this.value)">${tdMonths.map(m => opt(m, m, TD.month)).join('')}</select></div><div class="field"><label>Plan version</label><select onchange="setFilter('v',this.value)">${tdVersionOpts()}</select></div></div>`;
}
function tdVersionOpts() {
    return opt('draft', 'Live draft', filter.v) + D.versions.slice().reverse().map(v => opt(v.id, v.id + ' · Published', filter.v)).join('') + D.trade.scenarios.map(v => opt(v.id, v.id + ' · Trading simulation', filter.v)).join('');
}
function tdTabs() {
    return `<div class="hubtabs">${[['cockpit', 'Product cockpit'], ['sheet', 'Lifecycle trading sheet'], ['fund', 'Category fund'], ['simulate', 'Trading Desk'], ['review', 'Scenario library & review']].map(([k, t]) => `<button class="${TD.tab === k ? 'primary' : ''}" onclick="tdSet('tab','${k}')">${t}</button>`).join('')}</div>`;
}
function tdKpis(t, target, complete = true) {
    return `<div class="cards">${kpi('SO outlook', fmt(t.so), target ? (complete ? tdRatio(t.so, target.so) + ' of target' : 'Partial coverage · target ' + fmt(target.so)) : 'No channel-level lifecycle target', target && complete && t.so < target.so ? 'badtext' : '')}${kpi('SI outlook', fmt(t.si), target ? (complete ? tdRatio(t.si, target.si) + ' of target' : 'Partial coverage · target ' + fmt(target.si)) : 'Units')}${kpi('Estimated gross margin', pct(t.gm), tdMoney(t.gp) + ' gross profit')}${kpi('Operating contribution', tdMoney(t.profit), target ? (complete ? tdRatio(t.profit, target.profit) + ' of target' : 'Partial horizon') : 'Management estimate')}</div>`;
}
function tdChart(rows, target, life) {
    let by = Object.values(rows.reduce((a, r) => {
        let k = r.w;
        a[k] ??= { w: r.w, so: 0, act: 0 };
        a[k].so += r.so;
        a[k].act += r.actualSO ?? 0;
        return a;
    }, {})).sort((a, b) => a.w - b.w);
    if (!by.length)
        return '<p>No covered weeks.</p>';
    let sum = 0, actual = 0, pts = by.map(r => ({ w: r.w, so: sum += r.so, act: actual += r.act })), max = Math.max(1, sum, target?.so || 0), x = i => 52 + i * 660 / Math.max(1, pts.length - 1), y = v => 190 - v / max * 165;
    let path = (f, list = pts) => list.map((r, i) => `${x(i)},${y(r[f])}`).join(' ');
    let known = pts.filter(r => r.w < 0), targetLine = target ? `<line x1="52" x2="712" y1="${y(target.so)}" y2="${y(target.so)}" stroke="#d97706" stroke-dasharray="5 4"/><text x="710" y="${y(target.so) - 5}" text-anchor="end" font-size="11" fill="#a05d09">Lifecycle total target ${fmt(target.so)}</text>` : '';
    return `<svg class="chart" viewBox="0 0 740 225" aria-label="Cumulative sell-out by lifecycle week">${[0, .25, .5, .75, 1].map(f => `<line x1="52" x2="712" y1="${y(max * f)}" y2="${y(max * f)}" stroke="#e1e7ee"/><text x="46" y="${y(max * f) + 4}" text-anchor="end" fill="#63758a" font-size="10">${fmt(max * f)}</text>`).join('')}${targetLine}<polyline fill="none" stroke="#568fc7" stroke-width="3" points="${path('so')}"/>${known.length ? `<polyline fill="none" stroke="#087f77" stroke-width="4" points="${path('act', known)}"/>` : ''}${pts.map((r, i) => i % Math.max(1, Math.ceil(pts.length / 8)) === 0 || i === pts.length - 1 ? `<text x="${x(i)}" y="208" font-size="10" fill="#63758a" text-anchor="middle">${tdIso(r.w).slice(5)}</text>` : '').join('')}</svg><div class="legend"><span><i style="background:#087f77"></i>Closed actual</span><span><i style="background:#568fc7"></i>Closed actual + PSI outlook</span><span><i style="background:#d97706"></i>Lifecycle total target</span></div>`;
}
function tdCockpit(d) {
    let x = tdLife(d, TD.model, TD.c, TD.sku), f = tdFund(d, TD.month), used = tdModelSpend(d, TD.month, TD.model), en = f.cfg.envelopes[TD.model], rem = en == null ? f.available : Math.max(0, Math.min(f.available, en - used));
    let phase = x.l.end < 0 ? 'Closed' : 0 < x.l.start ? 'Pre-launch' : (0 - x.l.start) / (x.l.end - x.l.start || 1) < .15 ? 'Launch' : (0 - x.l.start) / (x.l.end - x.l.start || 1) < .5 ? 'Growth' : (0 - x.l.start) / (x.l.end - x.l.start || 1) < .85 ? 'Maturity' : 'EOL';
    let t = x.target;
    return `<div class="banner"><strong>${x.md.name} · ${phase}</strong> · ${tdIso(x.l.start)} → ${tdIso(x.l.end)} · ${x.ws.length}/${x.l.end - x.l.start + 1} lifecycle weeks have PSI data. ${x.complete ? 'Full configured horizon covered.' : 'Missing weeks are not assumed to be zero; full lifecycle attainment is unavailable.'} Current W49 is a full-week forecast except reviewed channel/SKU pairs with confirmed final actuals.</div>` + tdKpis(x.t, t, x.complete) + `<div class="cards">${kpi('Closed / reported SO', fmt(x.t.actualSO), 'W41–W48 + reported W49 only')}${kpi('Category available budget', tdMoney(f.available), TD.month + ' · ' + (f.cfg.forecast ? 'forecast authorized assumption' : 'earned only'))}${kpi('Product usable headroom', tdMoney(rem), en == null ? 'Shared pool · not additive' : 'Product envelope less commitments')}${kpi('Product used / committed', tdMoney(used), TD.month + ' · all channels')}</div><div class="cols">${panel('Lifecycle cumulative SO', `<div class="panelbody">${tdChart(x.rows, t, x.l)}</div>`)}${panel('Lifecycle targets', `<div class="panelbody"><p class="muted">Independent from calendar BP. Edit product dates and SKU lifecycle targets; no duplicate actuals.</p>${table(['SKU', 'SI target', 'SO target', 'Contribution target'], x.ss.map(s => {
        let b = d.trade.targets[s];
        return [s, fmt(b.si), fmt(b.so), tdMoney(b.profit)];
    }))}<button onclick="tdTargetDialog()" ${editable() ? '' : 'disabled'}>Edit lifecycle targets</button></div>`)}</div>` + panel('Monthly product performance · ' + TD.month, tdMonthTable(d, x.ps, TD.month), `<button class="small" onclick="tdSet('tab','sheet')">Open lifecycle sheet →</button>`) + tdCockpitReviews(d, x) + panel('Next action', `<div class="panelbody"><p>Use Trading Desk to test a price or rebate adjustment against the same PSI, supply and costs. No live plan changes before approval.</p><button class="primary" onclick="tdSet('tab','simulate')">Simulate trading action →</button></div>`);
}
function tdCockpitReviews(d, x) {
    let rr = d.trade.reviews.flatMap(v => v.rows.map(r => ({ ...r, scenario: v.id }))).filter(r => x.ss.includes(r.s) && (TD.c === 'all' || r.c === TD.c) && r.w >= x.l.start && r.w <= x.l.end);
    return panel('Closed trading reviews · product scope', rr.length ? table(['Scenario / SKU', 'SO baseline', 'SO simulated', 'SO actual', 'Spend actual', 'Contribution variance'], rr.map(r => [esc(r.scenario) + ' / ' + r.s, fmt(r.base.so), fmt(r.sim.so), fmt(r.actual.so), tdMoney(r.actual.spend), tdMoney(r.actual.profit - r.sim.profit)])) : '<div class="panelbody muted">No reviewed activity in this product scope yet.</div>', `<button class="small" onclick="tdSet('tab','review')">Open reviews →</button>`);
}
function tdMonthTable(d, ps, m) {
    let rows = ps.map(([c, s]) => {
        let t = tdTotal(tdRecords(d, [[c, s]], tdWeeks(m))), b = tdMonthBP(d, [[c, s]], m);
        return [cname(c), s, fmt(t.si), b ? tdRatio(t.si, b.si) : '—', fmt(t.so), b ? tdRatio(t.so, b.so) : '—', tdMoney(t.rev), pct(t.gm), tdMoney(t.profit), tdMoney(t.spend)];
    });
    return table(['Channel', 'SKU', 'SI LE', 'SI / BP', 'SO LE', 'SO / BP', 'Net sales', 'GM', 'Contribution', 'Trade spend'], rows) + `<div class="panelbody muted">PSI-derived covered-week outlook; Nov 2026–Mar 2027 have supported calendar BP comparisons. Earlier/later partial months must not be interpreted as full attainment. Contribution = net sales − standard landed cost − allocated operating cost − service fees.</div>`;
}
function tdTargetDialog() {
    if (!needDraft())
        return;
    let m = TD_MODELS.find(x => x.id === TD.model), l = D.trade.models[m.id];
    drawer('Lifecycle plan · ' + m.name, `<form onsubmit="event.preventDefault();tdTargetSave(this)"><div class="formgrid"><div class="field"><label>Launch week · relative to W49</label><input name="start" type="number" min="-104" max="103" value="${l.start}" required></div><div class="field"><label>EOL week · relative to W49</label><input name="end" type="number" min="-104" max="103" value="${l.end}" required></div></div><p class="muted">−8 = ${tdIso(-8)}, 0 = ${tdIso(0)}, 25 = ${tdIso(25)}. Outside PSI coverage is explicitly missing.</p>${m.skus.map(s => `<h3>${sname(s)}</h3><div class="formgrid">${['si', 'so', 'profit'].map(k => `<div class="field"><label>${k.toUpperCase()} target</label><input name="${s}_${k}" type="number" min="0" max="1000000000" value="${D.trade.targets[s][k]}" required></div>`).join('')}</div>`).join('')}<button class="primary">Save targets</button></form>`);
}
function tdTargetSave(f) {
    if (!needDraft())
        return;
    let v = Object.fromEntries(new FormData(f)), m = TD_MODELS.find(x => x.id === TD.model), start = +v.start, end = +v.end;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < -104 || end > 103 || end < start || m.skus.some(s => ['si', 'so', 'profit'].some(k => !Number.isFinite(+v[s + '_' + k]) || +v[s + '_' + k] < 0)))
        return notify('Invalid lifecycle target', true);
    D.trade.models[m.id] = { start, end };
    for (let s of m.skus)
        D.trade.targets[s] = Object.fromEntries(['si', 'so', 'profit'].map(k => [k, +v[s + '_' + k]]));
    closeDrawer();
    change('Lifecycle target revision', m.id + ' ' + tdIso(start) + ' → ' + tdIso(end));
}
function tdSheet(d) {
    let x = tdLife(d, TD.model, TD.c, TD.sku), a = x.rows, rs = x.ws.map(w => {
        let r = a.filter(x => x.w === w), t = tdTotal(r), si = t.si, so = t.so;
        let phase = TD.c === 'all' ? tdPhased(d, x.ss, w) : null;
        return { ...t, w, siBP: phase?.si ?? null, soBP: phase?.so ?? null, profitBP: phase?.profit ?? null, soAtt: phase?.so ? so / phase.so : null, opening: tdSum(r, 'opening'), closing: tdSum(r, 'closing'), actualSO: r.every(x => x.actualSO != null) ? tdSum(r, 'actualSO') : null, actualSI: r.every(x => x.actualSI != null) ? tdSum(r, 'actualSI') : null, retail: so ? r.reduce((a, r) => a + r.so * r.retail, 0) / so : null, brand: si ? r.reduce((a, r) => a + r.si * r.brand, 0) / si : null, netASP: si ? t.rev / si : null, rebate: si ? r.reduce((a, r) => a + r.si * r.rebate, 0) / si : null, promo: [...new Set(r.map(x => x.promo).filter(p => p && p !== '—'))].join(', ') || '—', dos: aggregate(d, x.ps).find(z => z.w === w).dos };
    });
    let cum = 0, cbp = 0;
    rs.forEach(r => {
        r.cum = cum += r.so;
        r.cumBP = r.soBP == null ? null : cbp += r.soBP;
    });
    let defs = [['LIFECYCLE BP · FIXED BASELINE'], ['SI target', 'siBP'], ['SO target', 'soBP'], ['Cumulative covered SO target', 'cumBP'], ['SO outlook / phased target', 'soAtt'], ['Contribution target', 'profitBP'], ['PSI · SHARED DATA'], ['SI actual / projected', 'si'], ['SI actual reported', 'actualSI'], ['SI demand / request', 'request'], ['SO actual / forecast', 'so'], ['SO actual reported', 'actualSO'], ['Cumulative SO outlook', 'cum'], ['Opening channel inventory', 'opening'], ['Closing channel inventory', 'closing'], ['DOS (pooled)', 'dos'], ['Uncovered SI demand', 'gap'], ['PRICE & PROMOTION'], ['Retail ASP', 'retail'], ['Brand base ASP', 'brand'], ['Existing SI rebate', 'rebate'], ['Net brand ASP incl. trade spend', 'netASP'], ['Promotion', 'promo'], ['ECONOMICS'], ['Net sales', 'rev'], ['Standard COGS', 'cogs'], ['Gross profit', 'gp'], ['Gross margin', 'gm'], ['Allocated operating cost', 'opex'], ['Operating contribution', 'profit'], ['TRADE FUND · ACTIVITY'], ['Additional trade spend', 'spend'], ['Settled actual spend', 'actualSpend'], ['Outstanding commitment', 'commit']];
    let val = (r, k) => k === 'dos' ? dosText(r) : k === 'gm' || k === 'soAtt' ? pct(r[k]) : k === 'promo' ? esc(r.promo) : ['retail', 'brand', 'rebate', 'netASP', 'rev', 'cogs', 'gp', 'opex', 'profit', 'profitBP', 'spend', 'actualSpend', 'commit'].includes(k) ? tdMoney(r[k]) : fmt(r[k]);
    return panel('Lifecycle trading sheet · ' + x.md.name, `<div class="panelbody muted">${x.ws.length}/${x.l.end - x.l.start + 1} weeks available. Product total targets: ${x.target ? fmt(x.target.so) + ' SO / ' + tdMoney(x.target.profit) + ' contribution' : 'not allocated to individual channels'}. Weekly lifecycle targets are phased using frozen synthetic weights and rescaled to the lifecycle total; independent of calendar BP and rolling forecast. Trade pool is monthly and shared, not summed across weeks. Historical closed financial values remain estimates.</div><div class="actions" style="padding:0 16px 10px"><button onclick="tdSet('clock','${TD.clock === 'life' ? 'calendar' : 'life'}')">Switch to ${TD.clock === 'life' ? 'calendar' : 'launch-relative'} weeks</button><button onclick="tdExportSheet()">↓ Export CSV</button></div><div class="scroll"><table class="matrix"><thead><tr><th>Metric</th>${rs.map(r => `<th class="${r.w === 0 ? 'current' : r.w < 0 ? 'historical' : ''}">${TD.clock === 'life' ? 'L+' + (r.w - x.l.start) : tdIso(r.w)}<br><small>${TD.clock === 'life' ? tdIso(r.w) : 'L+' + (r.w - x.l.start)}</small></th>`).join('')}</tr></thead><tbody>${defs.map(([label, k]) => k ? `<tr><td><strong>${label}</strong></td>${rs.map(r => `<td class="${r.w === 0 ? 'current' : r.w < 0 ? 'historical' : ''} ${k === 'closing' && r.closing < 0 ? 'risk' : ''}">${val(r, k)}</td>`).join('')}</tr>` : `<tr><td colspan="${rs.length + 1}" style="background:#e8eef5;font-weight:bold">${label}</td></tr>`).join('')}</tbody></table></div>`);
}
function tdExportSheet() {
    let x = tdLife(view(), TD.model, TD.c, TD.sku);
    download('Lifecycle_' + TD.model + '.csv', csv([['week', 'lifecycle_week', 'channel', 'sku', 'si', 'so', 'actual_si', 'actual_so', 'closing', 'net_revenue', 'gross_profit', 'operating_contribution', 'trade_spend'], ...x.rows.map(r => [tdIso(r.w), r.w - x.l.start, r.c, r.s, r.si, r.so, r.actualSI, r.actualSO, r.closing, r.rev, r.gp, r.profit, r.trade.forecast])]));
}
function tdFundPage(d) {
    let f = tdFund(d, TD.month), cfg = f.cfg, t = f.t;
    return `<div class="cards">${kpi('Spendable headroom', tdMoney(f.available), cfg.forecast ? 'Forecast funding mode' : 'Earned-only funding mode', f.available ? 'oktext' : 'badtext')}${kpi('Earned headroom', tdMoney(f.earned), 'Actual SI · prorated target · estimate')}${kpi('Forecast headroom', tdMoney(f.remaining), 'May be negative if commitments exceed space', f.remaining < 0 ? 'badtext' : '')}${kpi('Operating contribution', tdMoney(t.profit), pct(t.gm) + ' gross margin')}</div><div class="cols equal">${panel('Monthly category fund · Smartphone', table(['Budget constraint', 'EUR'], [['Approved ceiling', tdMoney(cfg.budget)], ['Margin headroom', tdMoney(f.gmCap)], ['Contribution headroom', tdMoney(f.pnlCap)], ['Forecast fund cap', tdMoney(f.forecastCap)], ['Settled spend', tdMoney(t.actualSpend)], ['Outstanding commitment', tdMoney(t.commit)], ['Risk reserve', tdMoney(cfg.reserve)], ['Available for new actions', tdMoney(f.available)]]) + `<div class="panelbody muted">Cap = minimum of approved ceiling, financial headroom and fixed allowance (if chosen). Existing calendar rebate is already netted in base revenue. Additional spend is tracked once. Earned headroom uses available actual SI, prorated contribution target and standard costs, not cash or accounting accruals. Forecast authorization is a demo assumption.</div>`)}${panel('Fund settings', `<div class="panelbody"><form onsubmit="event.preventDefault();tdFundSave(this)"><div class="formgrid">${[['budget', 'Approved budget (€)'], ['reserve', 'Risk reserve (€)'], ['target', 'Monthly contribution target (€)'], ['gm', 'Minimum gross margin (%)'], ['allowance', 'Fixed allowance / SI (€)']].map(([k, n]) => `<div class="field"><label>${n}</label><input name="${k}" type="number" min="0" max="${k === 'gm' ? 95 : 1e9}" step="any" value="${cfg[k]}" required></div>`).join('')}<div class="field"><label>Operating cost / SI (€), all periods</label><input name="opex" type="number" min="0" max="100000" step="any" value="${d.trade.opex}" required></div><div class="field"><label>Funding method</label><select name="mode">${opt('dynamic', 'Dynamic residual', cfg.mode)}${opt('fixed', 'Fixed SI allowance + financial limits', cfg.mode)}</select></div><div class="field"><label>Funding basis</label><select name="forecast">${opt('yes', 'Forecast permitted', cfg.forecast ? 'yes' : 'no')}${opt('no', 'Earned only', cfg.forecast ? 'yes' : 'no')}</select></div></div><button class="primary" ${editable() ? '' : 'disabled'}>Save fund settings</button></form></div>`)}</div>` + panel('Product spending envelopes (optional ceilings, not separate funds)', table(['Product family', 'Used + committed', 'Envelope', 'Usable now'], TD_MODELS.map(m => {
        let used = tdModelSpend(d, TD.month, m.id), e = cfg.envelopes[m.id];
        return [m.name, tdMoney(used), `<input type="number" min="0" placeholder="Shared pool" style="width:130px" value="${e ?? ''}" ${editable() ? '' : 'disabled'} onchange="tdEnvelope(${jsArg(m.id)},this.value)">`, tdMoney(Math.max(0, Math.min(f.available, e == null ? Infinity : e - used)))];
    })) + `<div class="panelbody muted">Envelopes restrict spending but do not reserve the shared pool. Product headroom is not additive.</div>`) + panel('Approved / settled actions', table(['Scenario', 'Week', 'SKU / channel', 'Status', 'Approved amount', 'Actual amount'], d.trade.actions.filter(a => tdMonth(a.w) === TD.month).map(a => [esc(a.scenario), tdIso(a.w), a.s + ' / ' + a.c, pill(filter.v.startsWith('TD-') && a.status === 'approved' ? 'Scenario assumption' : a.status), tdMoney(a.approvedSpend), a.status === 'settled' ? tdMoney(a.actualContra + a.actualFee) : '—'])));
}
function tdFundSave(form) {
    if (!needDraft())
        return;
    let v = Object.fromEntries(new FormData(form)), fields = ['budget', 'reserve', 'target', 'gm', 'allowance', 'opex'];
    if (fields.some(k => !Number.isFinite(+v[k]) || +v[k] < 0) || +v.gm > 95)
        return notify('Invalid funding settings', true);
    let cfg = D.trade.months[TD.month];
    for (let k of fields.filter(k => k !== 'opex'))
        cfg[k] = +v[k];
    cfg.mode = v.mode;
    cfg.forecast = v.forecast === 'yes';
    D.trade.opex = +v.opex;
    TD.preview = null;
    change('Trading fund policy', TD.month);
}
function tdEnvelope(id, val) {
    if (!needDraft())
        return;
    if (val !== '' && (!Number.isFinite(+val) || +val < 0))
        return notify('Invalid envelope', true);
    D.trade.months[TD.month].envelopes[id] = val === '' ? null : +val;
    TD.preview = null;
    change('Trading product envelope', id + ' · ' + TD.month);
}
function tdFingerprint(d) {
    let str = JSON.stringify([d.plans, d.resources, d.alloc, d.orders, d.intents, d.history, d.opening, d.hub.current, d.commercial, d.trade.models, d.trade.targets, d.trade.weights, d.trade.months, d.trade.opex, d.trade.actions, d.trade.closed, d.bp, d.cap.bp]);
    let h = 2166136261;
    for (let i = 0; i < str.length; i++)
        h = Math.imul(h ^ str.charCodeAt(i), 16777619) >>> 0;
    return str.length + ':' + h;
}
function tdState(d) {
    let { versions, audit, imports, ...rest } = d;
    let state = clone({ ...rest, trade: { ...d.trade, scenarios: [], reviews: [] } });
    return state;
}
function tdSnapshotMetrics(d, c, s, w) {
    let r = tdRecords(d, [[c, s]], [w])[0];
    return { si: r.si, so: r.so, request: r.request, closing: r.closing, net: r.rev, gp: r.gp, profit: r.profit, spend: r.trade.forecast, retail: r.retail, brand: r.brand, baseRebate: r.rebate, cost: r.cost, opex: d.trade.opex };
}
function tdActionDialog() {
    if (!needDraft())
        return;
    let ws = future.filter(w => tdMonth(w) === TD.month);
    if (!ws.length)
        return notify('Select a future/current budget period', true);
    drawer('Add trading action', `<form onsubmit="event.preventDefault();tdActionSave(this)"><div class="formgrid"><div class="field"><label>Channel</label><select name="c">${channels.map(c => opt(c.id, c.name, TD.c === 'all' ? 'A' : TD.c)).join('')}</select></div><div class="field"><label>SKU</label><select name="s">${skus.map(s => opt(s.id, s.name, TD.sku === 'all' ? TD_MODELS.find(m => m.id === TD.model).skus[0] : TD.sku)).join('')}</select></div><div class="field"><label>Trading week</label><select name="w">${ws.map(w => opt(w, tdIso(w), ws[0])).join('')}</select></div><div class="field"><label>Campaign label</label><input name="label" value="Trading test" maxlength="80" required></div>${[['retail', 'Retail price (€)', 459, 0, 10000], ['uplift', 'Expected SO uplift (%)', 20, 0, 300], ['conversion', 'Incremental SO → SI request (%)', 100, 0, 100], ['rebate', 'Extra SO rebate (€ / unit)', 8, 0, 10000], ['siRebate', 'Extra SI rebate (€ / unit)', 0, 0, 10000], ['fee', 'Fixed service fee (€)', 0, 0, 10000000]].map(([k, n, v, min, max]) => `<div class="field"><label>${n}</label><input name="${k}" type="number" min="${min}" max="${max}" step="any" value="${v}" required></div>`).join('')}<div class="field"><label>SO rebate basis</label><select name="basis"><option value="all">All remaining eligible SO</option><option value="increment">SO above frozen baseline</option></select></div></div><p class="muted">SO response is a manual hypothesis, not a price elasticity model. Only same-week unallocated supply can be added; no other channel's allocation is taken. For W49, reported SO/SI to date is excluded from new all-unit rebates.</p><button class="primary">Add candidate</button></form>`);
}
function tdActionSave(f) {
    if (!needDraft())
        return;
    let x = Object.fromEntries(new FormData(f));
    for (let k of ['w', 'retail', 'uplift', 'conversion', 'rebate', 'siRebate', 'fee'])
        x[k] = +x[k];
    if (['retail', 'uplift', 'conversion', 'rebate', 'siRebate', 'fee'].some(k => !Number.isFinite(x[k]) || x[k] < 0) || x.conversion > 100 || x.uplift > 300 || !channels.some(c => c.id === x.c) || TD.actions.length >= 5 || !future.includes(x.w) || tdMonth(x.w) !== TD.month || !tdModel(x.s) || TD.actions.some(a => key(a.c, a.s, a.w) === key(x.c, x.s, x.w)))
        return notify('Maximum five distinct SKU/channel/week candidates', true);
    TD.actions.push(x);
    TD.preview = null;
    closeDrawer();
    render();
}
function tdSample() {
    if (!needDraft())
        return;
    let ws = future.filter(w => tdMonth(w) === TD.month);
    if (!ws.length)
        return notify('Select a planning month', true);
    let w = ws[0], sku = TD_MODELS.find(m => m.id === TD.model).skus[0];
    TD.actions = channels.map((c, i) => ({ c: c.id, s: sku, w, label: 'Sample trade action', retail: Math.max(0, D.plans[key(c.id, sku, w)].retail - 20), uplift: 15 + i * 5, conversion: 100, rebate: 5 + i, siRebate: 0, fee: 0, basis: 'increment' }));
    TD.preview = null;
    render();
}
function tdRun(optimize = false) {
    if (!needDraft())
        return;
    if (!TD.actions.length)
        return notify('Add at least one candidate', true);
    let combos = 0, best = null, feasible = 0, goal = TD.objective, score = r => goal === 'so' ? r.after.so : goal === 'minimum' ? -r.spend : r.after.profit;
    let consider = a => {
        let r = tdSim(D, a, TD.month, 'PREVIEW', false);
        combos++;
        if (!r.errors.length && (goal !== 'minimum' || r.bp && r.after.so >= r.bp.so)) {
            feasible++;
            if (!best || score(r) > score(best) || score(r) === score(best) && r.spend < best.spend)
                best = { ...r, selected: clone(a) };
        }
    };
    if (optimize) {
        for (let mask = 0; mask < 2 ** TD.actions.length; mask++)
            consider(TD.actions.filter((x, i) => mask & (1 << i)));
    }
    else {
        let r = tdSim(D, TD.actions, TD.month);
        best = { ...r, selected: clone(TD.actions) };
        combos = 1;
        feasible = r.errors.length ? 0 : 1;
    }
    if (!best) {
        TD.preview = null;
        TD.error = 'No feasible combination in ' + combos + ' tested choices. Check funding and financial targets.';
        render();
        return;
    }
    TD.preview = { ...tdSim(D, best.selected, TD.month), selected: best.selected, combos, feasible, signature: tdFingerprint(D) };
    TD.error = '';
    render();
}
function tdPreviewPanel(p) {
    return `<div class="cards">${kpi('SO forecast', fmt(p.after.so), 'Baseline ' + fmt(p.before.so) + ' · Δ ' + fmt(p.after.so - p.before.so))}${kpi('SI projected', fmt(p.after.si), 'Baseline ' + fmt(p.before.si) + ' · Δ ' + fmt(p.after.si - p.before.si))}${kpi('Gross margin', pct(p.after.gm), 'Baseline ' + pct(p.before.gm))}${kpi('Operating contribution', tdMoney(p.after.profit), 'Δ ' + tdMoney(p.after.profit - p.before.profit))}${kpi('Additional trade spend', tdMoney(p.spend), 'Frozen headroom ' + tdMoney(p.fund))}${kpi('Remaining frozen budget', tdMoney(p.fund - p.spend), p.errors.length ? 'Constraints failed' : 'Before further commitments', p.errors.length ? 'badtext' : 'oktext')}</div>` + panel('Simulation · category baseline vs scenario', table(['Metric', 'Baseline', 'Simulation', 'Delta'], [['SO', fmt(p.before.so), fmt(p.after.so), fmt(p.after.so - p.before.so)], ['SI', fmt(p.before.si), fmt(p.after.si), fmt(p.after.si - p.before.si)], ['SI demand', fmt(p.before.request), fmt(p.after.request), fmt(p.after.request - p.before.request)], ['Net sales', tdMoney(p.before.rev), tdMoney(p.after.rev), tdMoney(p.after.rev - p.before.rev)], ['Gross profit', tdMoney(p.before.gp), tdMoney(p.after.gp), tdMoney(p.after.gp - p.before.gp)], ['Operating contribution', tdMoney(p.before.profit), tdMoney(p.after.profit), tdMoney(p.after.profit - p.before.profit)], ['Negative stock pair-weeks (26W)', fmt(p.stockBefore), fmt(p.stockAfter), fmt(p.stockAfter - p.stockBefore)]]) + `<div class="panelbody">${p.errors.length ? `<p class="badtext">${p.errors.map(esc).join(' · ')}</p>` : '<p class="oktext">Financial and funding constraints satisfied.</p>'}${p.warning ? `<p class="badtext">${esc(p.warning)}</p>` : ''}<p class="muted">${p.combos ?? 1} candidate combinations tested; ${p.feasible ?? (p.errors.length ? 0 : 1)} feasible. SO remains a forecast; incremental units are capped by modeled stock, baseline shortages are not silently erased. No self-funded uplift.</p></div>`) + panel('Weekly actions & supply impact', table(['Channel / SKU', 'Week', 'Desired SO uplift', 'Feasible uplift', 'Extra SI request', 'Extra SI allocated', 'Spend', 'SO before → after', 'Stock after'], p.results.map(r => [r.a.c + ' / ' + r.a.s, tdIso(r.a.w), fmt(r.desired), fmt(r.inc), fmt(r.requested), fmt(r.added), tdMoney(r.result.spend), fmt(r.base.so) + ' → ' + fmt(r.result.so), fmt(r.result.closing)])));
}
function tdSimPage(d) {
    let p = TD.preview;
    return `<div class="banner">Trading Desk · deterministic sandbox. Uses live draft PSI, prices, standard costs and eligible unallocated supply; all changes are isolated until approval. Candidate search is a small binary portfolio comparison (max 32 combinations), not a continuous price optimizer.</div>` + panel('Candidate actions · ' + TD.month, `<div class="panelbody actions"><button onclick="tdActionDialog()" ${editable() ? '' : 'disabled'}>+ Add action</button><button onclick="tdSample()" ${editable() ? '' : 'disabled'}>Load sample actions</button><button onclick="TD.actions=[];TD.preview=null;render()">Clear</button></div>` + table(['Channel', 'SKU', 'Week', 'Retail price', 'SO uplift', 'SO / SI rebate', 'Fee', 'Basis', ''], TD.actions.map((a, i) => [cname(a.c), a.s, tdIso(a.w), tdMoney(a.retail), a.uplift + '%', tdMoney(a.rebate) + ' / ' + tdMoney(a.siRebate), tdMoney(a.fee), a.basis, `<button class="small" onclick="TD.actions.splice(${i},1);TD.preview=null;render()">Remove</button>`])) + `<div class="panelbody actions"><button class="primary" onclick="tdRun(false)" ${editable() ? '' : 'disabled'}>Simulate all actions</button><select onchange="TD.objective=this.value">${opt('profit', 'Max contribution', TD.objective)}${opt('so', 'Max SO', TD.objective)}${opt('minimum', 'Min spend to meet SO BP', TD.objective)}</select><button onclick="tdRun(true)" ${editable() ? '' : 'disabled'}>Compare combinations</button></div>${TD.error ? `<div class="panelbody badtext">${esc(TD.error)}</div>` : ''}`) + (p ? tdPreviewPanel(p) + `<div class="actions"><button class="primary" onclick="tdSaveScenario()" ${editable() ? '' : 'disabled'}>Save frozen simulation</button></div>` : '');
}
function tdSaveScenario() {
    if (!needDraft() || !TD.preview)
        return;
    let p = TD.preview;
    if (p.signature !== tdFingerprint(D))
        return notify('Live data changed; rerun simulation', true);
    let id = 'TD-' + Date.now(), r = tdSim(D, p.selected, p.month, id);
    let rec = { ...r, selected: clone(p.selected), signature: p.signature, combos: p.combos, feasible: p.feasible, status: 'Simulated' };
    D.trade.scenarios.unshift(rec);
    TD.preview = null;
    TD.tab = 'review';
    audit('Trading simulation saved', id);
    render();
    notify('Saved frozen scenario; no live changes');
}
function tdOpen(id, dest = 'PSI Workspace') {
    filter.v = id;
    let s = D.trade.scenarios.find(x => x.id === id);
    if (!s)
        return;
    TD.month = s.month;
    filter.c = 'all';
    filter.s = 'all';
    filter.w = s.results[0]?.a.w ?? 0;
    if (dest === 'Product Trading') {
        TD.tab = 'cockpit';
        if (s.results.length)
            TD.model = tdModel(s.results[0].a.s).id;
        TD.sku = 'all';
        TD.c = 'all';
    }
    go(dest);
}
function tdApprove(id) {
    if (!needDraft())
        return;
    let s = D.trade.scenarios.find(x => x.id === id);
    if (!s || s.status !== 'Simulated' || s.errors.length || !s.results.length)
        return notify('Only feasible nonempty simulations can be approved', true);
    if (s.signature !== tdFingerprint(D))
        return notify('Live data changed since simulation. Rerun before approval.', true);
    if (!uiConfirm('Apply this scenario to the live draft and reserve additional trade spend? Published versions remain unchanged.' + (s.warning ? '\n\nWarning: ' + s.warning : '')))
        return;
    if (!commitDraft(next => {
        let scenario = next.trade.scenarios.find(x => x.id === id);
        for (let r of scenario.results) {
            let a = r.a, k = key(a.c, a.s, a.w);
            next.plans[k] = clone(scenario.state.plans[k]);
            next.trade.actions.push(clone(a));
        }
        next.alloc = clone(scenario.state.alloc);
        scenario.status = 'Approved';
        scenario.approvedAt = now();
        scenario.approved = clone(scenario.results.map(r => ({ a: r.a, base: r.base, result: r.result })));
    }, 'Trading scenario approved', id + ' · ' + s.results.length + ' weekly actions'))
        return;
    notify('Draft PSI and commercial calendar updated; fund committed');
}
function tdReviewSample(id, c) {
    if (!needDraft())
        return;
    let s = D.trade.scenarios.find(x => x.id === id);
    if (!s || s.status !== 'Approved')
        return;
    let rr = s.results.filter(r => r.a.c === c && r.a.w === 0);
    if (!rr.length)
        return;
    H.tab = 'inbox';
    H.channel = c;
    H.layout = 'long';
    H.year = 2026;
    H.rawText = ['SKU\tWeek\tSI\tSO', ...rr.map(r => [r.a.s, tdIso(0), Math.max(actualCurrent(D, c, r.a.s).si, Math.round(r.result.si * .9)), Math.max(r.a.startSO, Math.round(r.base.so + (r.result.so - r.base.so) * .7))].join('\t'))].join('\n');
    H.raw = [];
    H.rows = [];
    H.issues = [];
    go('Data Hub');
    notify('Synthetic sample loaded. Identify, validate and commit to test review.');
}
function tdReviewDialog(id) {
    if (!needDraft())
        return;
    let s = D.trade.scenarios.find(x => x.id === id);
    if (!s || s.status !== 'Approved')
        return;
    let rs = s.results;
    if (rs.some(r => r.a.w !== 0 || D.hub.current[key(r.a.c, r.a.s, 0)]?.si == null || D.hub.current[key(r.a.c, r.a.s, 0)]?.so == null))
        return notify('Review requires complete shared SI and SO reports in Data Hub for W49. Future weeks cannot close in fixed demo calendar.', true);
    drawer('Close & review ' + id, `<form onsubmit="event.preventDefault();tdCloseReview(${jsArg(id)},this)"><p>Use SI/SO actuals from Data Hub. Enter confirmed additional rebates / service fees; no automatic attribution to the promotion.</p>${rs.map((r, i) => {
        let a = D.hub.current[key(r.a.c, r.a.s, 0)];
        return `<h3>${r.a.c} / ${r.a.s} · ${tdIso(r.a.w)}</h3><p>Reported SI ${fmt(a.si)} · SO ${fmt(a.so)}</p><div class="formgrid"><div class="field"><label>Actual extra revenue deductions (€)</label><input type="number" name="contra${i}" min="0" step="0.01" required value="${r.result.spend - r.a.fee}"></div><div class="field"><label>Actual service fees (€)</label><input type="number" name="fee${i}" min="0" step="0.01" required value="${r.a.fee}"></div></div>`;
    }).join('')}<p><label><input type="checkbox" name="confirmed" required> I confirm the imported figures are final for this activity period and the expenses are reconciled (demo).</label></p><button class="primary">Freeze actual review & settle</button></form>`);
}
function tdCloseReview(id, f) {
    if (!needDraft())
        return;
    let s = D.trade.scenarios.find(x => x.id === id), v = Object.fromEntries(new FormData(f));
    if (!s || s.status !== 'Approved' || !v.confirmed)
        return;
    let rows = [];
    for (let [i, r] of s.results.entries()) {
        let a = D.trade.actions.find(a => a.id === r.a.id), act = D.hub.current[key(r.a.c, r.a.s, 0)], contra = +v['contra' + i], fee = +v['fee' + i];
        if (!a || a.status !== 'approved' || r.a.w !== 0 || act?.si == null || act?.so == null || !Number.isFinite(contra) || !Number.isFinite(fee) || contra < 0 || fee < 0)
            return notify('Missing actuals or invalid settlement', true);
        let net = act.si * (r.result.brand - r.result.baseRebate) - contra, gp = net - act.si * r.result.cost, profit = gp - act.si * r.result.opex - fee;
        rows.push({ id: a.id, c: a.c, s: a.s, w: a.w, base: r.base, sim: r.result, actual: { si: act.si, so: act.so, spend: contra + fee, net, gp, profit }, contra, fee });
    }
    for (let r of rows) {
        let a = D.trade.actions.find(x => x.id === r.id);
        Object.assign(a, { status: 'settled', actualContra: r.contra, actualFee: r.fee });
        (D.trade.closed ??= {})[key(r.c, r.s, r.w)] = { review: id, time: now() };
    }
    s.status = 'Reviewed';
    D.trade.reviews.unshift({ id, time: now(), rows });
    closeDrawer();
    change('Trading review and settlement', id);
    notify('Actual review frozen; commitment replaced by settled amount');
}
function tdReviewPage(d) {
    let a = D.trade.scenarios;
    let scenarioRows = a.map(s => {
        let buttons = `<button class="small" onclick="tdOpen(${jsArg(s.id)})">PSI preview</button> <button class="small" onclick="tdOpen(${jsArg(s.id)},'Product Trading')">Cockpit</button> <button class="small" onclick="TD.show=${jsArg(s.id)};render()">Compare</button>`;
        if (s.status === 'Simulated')
            buttons += ` <button class="small primary" onclick="tdApprove(${jsArg(s.id)})" ${!editable() || s.errors.length || !s.results.length ? 'disabled' : ''}>Approve to draft</button>`;
        if (s.status === 'Approved') {
            buttons += ` <button class="small primary" onclick="tdReviewDialog(${jsArg(s.id)})" ${editable() ? '' : 'disabled'}>Close & review</button>`;
            for (let c of new Set(s.results.filter(r => r.a.w === 0).map(r => r.a.c)))
                buttons += ` <button class="small" onclick="tdReviewSample(${jsArg(s.id)},'${c}')" ${editable() ? '' : 'disabled'}>Sample actuals ${c}</button>`;
        }
        return [esc(s.id), s.month, pill(s.status), fmt(s.after.so - s.before.so), tdMoney(s.spend), s.errors.length ? '<span class="badtext">Failed</span>' : pill('Feasible'), buttons];
    });
    let reviewsHTML = D.trade.reviews.map(v => {
        let rows = v.rows.flatMap(r => ['si', 'so', 'spend', 'net', 'gp', 'profit'].map(k => {
            let f = ['si', 'so'].includes(k) ? fmt : tdMoney;
            return [r.c + ' / ' + r.s, k, f(r.base[k]), f(r.sim[k]), f(r.actual[k]), f(r.actual[k] - r.sim[k])];
        }));
        return `<div class="panelbody"><strong>${esc(v.id)}</strong> · ${esc(v.time)}</div>` + table(['Channel / SKU', 'Metric', 'Baseline', 'Approved simulation', 'Actual', 'Actual − simulation'], rows);
    }).join('');
    let library = panel('Saved trading scenarios', table(['Scenario', 'Month', 'Status', 'SO Δ', 'Spend', 'Constraints', 'Actions'], scenarioRows) + `<div class="panelbody muted">Frozen simulation remains immutable. Approval is blocked if the live inputs changed. Switch to Live draft to approve. The fixed W49 prototype permits actual review only after both SI and SO are imported for W49; future review requires a rolling calendar. Closing confirms final SI/SO for reviewed channel/SKU weeks in shared PSI. Unfulfilled order/supply records are not automatically rescheduled; other W49 pairs remain open. The global planning clock does not advance. Reviewed actual P&L uses approved price/cost assumptions, not finance postings.</div>`);
    let shown = a.find(s => s.id === TD.show);
    return library + (shown ? tdPreviewPanel(shown) : '') + panel('Actual vs approved plan', (reviewsHTML || '<div class="panelbody muted">No closed reviews yet. Import final W49 SI/SO through Data Hub, then close an approved W49 activity.</div>') + `<div class="panelbody muted">Actual above baseline is an observed difference, not causal promotion uplift.</div>`);
}
function tdProductPage(d) {
    return head('Product & category trading', 'France · shared PSI / lifecycle targets / commercial economics', `<button onclick="go('PSI Workspace')">Open PSI</button><button onclick="filter.v='draft';render()">Return to live draft</button>`) + '<div class="muted" style="margin-bottom:8px">Filter scope: product, SKU, channel, budget month and version. Category fund is shared; it is not reduced to the selected product.</div>' + tdControls(d) + tdTabs() + ({ cockpit: tdCockpit, sheet: tdSheet, fund: tdFundPage, simulate: tdSimPage, review: tdReviewPage }[TD.tab])(d);
}
function tdCountry(d) {
    let m = TD.month, ps = tdPairs(), t = tdTotal(tdRecords(d, ps, tdWeeks(m))), b = tdMonthBP(d, ps, m), f = tdFund(d, m);
    return panel('Country → category → product · ' + m, `<div class="panelbody"><div class="actions"><select onchange="tdSet('month',this.value)">${tdMonths.map(x => opt(x, x, m)).join('')}</select><button class="small" onclick="go('Product Trading')">Product trading →</button></div><div class="cards">${kpi('Calendar SO LE / BP', b ? tdRatio(t.so, b.so) : '—', fmt(t.so) + ' covered-week units')}${kpi('Category gross margin', pct(t.gm), tdMoney(t.gp))}${kpi('Contribution / target', tdRatio(t.profit, f.cfg.target), tdMoney(t.profit))}${kpi('Shared available trade fund', tdMoney(f.available), 'Smartphone only')}</div></div>` + table(['Category / family', 'SI LE / BP', 'SO LE / BP', 'Net sales', 'GM', 'Contribution', 'Trade spend / committed'], [['<strong>Smartphone · all products</strong>', b ? tdRatio(t.si, b.si) : '—', b ? tdRatio(t.so, b.so) : '—', tdMoney(t.rev), pct(t.gm), tdMoney(t.profit), tdMoney(t.spend) + ' / ' + tdMoney(t.commit)], ...TD_MODELS.map(mo => {
            let pp = ps.filter(x => mo.skus.includes(x[1])), r = tdTotal(tdRecords(d, pp, tdWeeks(m))), bp = tdMonthBP(d, pp, m);
            return [`<button class="link" onclick="tdSelectModel(${jsArg(mo.id)})">↳ ${mo.name} →</button>`, bp ? tdRatio(r.si, bp.si) : '—', bp ? tdRatio(r.so, bp.so) : '—', tdMoney(r.rev), pct(r.gm), tdMoney(r.profit), tdMoney(r.spend) + ' / ' + tdMoney(r.commit)];
        })]) + `<div class="panelbody muted">One real demo category (all existing SKUs are phones), no invented additional categories. Country sums product facts, not ratios. Calendar targets and lifecycle targets are independent. Partial months are explicitly covered-week estimates.</div>`);
}
