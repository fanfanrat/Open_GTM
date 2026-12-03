function allocated(d, r) {
    return d.alloc.filter(a => a.r === r).reduce((t, a) => t + a.qty, 0);
}
function parts(d, c, s) {
    return d.orders.filter(o => o.c === c && o.s === s).flatMap(o => o.parts.map(p => ({ ...p, order: o.id })));
}
function intentStats(d, c, s, w) {
    let list = d.intents.filter(i => i.c === c && i.s === s && i.w === w);
    let un = list.reduce((a, i) => a + i.qty - i.converted, 0), weighted = list.reduce((a, i) => a + (i.qty - i.converted) * i.p, 0);
    let actual = parts(d, c, s).filter(p => p.req === w).reduce((a, p) => a + p.qty, 0);
    let req = d.plans[key(c, s, w)].request;
    return { intent: un, weighted, po: actual, effective: Math.max(req, actual + weighted), uncovered: Math.max(0, req - actual - weighted) };
}
const dos = GTMCore.dos;
function seriesBase(d, c, s) {
    return computeSeries(d, c, s);
}
function aggregate(d, ps = pairs()) {
    return GTMCore.computeAggregate(d, ps, series, allweeks);
}
function orderstats(o) {
    let shipped = o.parts.filter(p => ['Delivered', 'In transit'].includes(p.stage)).reduce((a, p) => a + p.qty, 0), delivered = o.parts.filter(p => p.stage === 'Delivered').reduce((a, p) => a + p.qty, 0);
    return { shipped, delivered, transit: shipped - delivered, unshipped: o.qty - shipped, open: o.qty - delivered, status: delivered === o.qty ? 'Delivered' : delivered ? 'Partially delivered' : shipped === o.qty ? 'In transit' : shipped ? 'Partially shipped' : o.parts.every(p => p.stage === 'Unconfirmed') ? 'Unconfirmed' : 'Confirmed' };
}
function risks(d, ps = pairs()) {
    let out = [];
    for (const [c, s] of ps) {
        let rows = series(d, c, s);
        for (let r of rows.filter(x => x.w >= 0)) {
            let base = D.versions.at(-1)?.plans[key(c, s, r.w)], delta = base ? r.so - base.so : 0;
            let add = (type, severity, detail) => out.push({ id: `${type}|${c}|${s}|${r.w}`, type, severity, detail, c, s, w: r.w, owner: 'Country Planning' });
            if (r.closing < 0)
                add('Stockout risk', 'Critical', `${fmt(-r.closing)} units projected net shortage`);
            else if (!r.dos.lower && r.dos.n < D.thresholds.low)
                add('Low DOS', 'High', `${dec(r.dos.n)} days vs ${D.thresholds.low} target threshold`);
            if (r.dos.n > D.thresholds.high)
                add('Excess inventory', 'Medium', `${r.dos.lower ? '≥' : ''}${dec(r.dos.n)} days of supply`);
            if (r.gap > 0)
                add('Supply gap', 'High', `${fmt(r.gap)} units of SI demand uncovered`);
            if (base && Math.abs(delta) >= 50 && Math.abs(delta) / Math.max(1, base.so) > .2)
                add('Forecast change', 'Medium', `${delta > 0 ? '+' : ''}${fmt(delta)} units vs latest published`);
        }
    }
    for (let o of d.orders.filter(o => ps.some(x => x[0] === o.c && x[1] === o.s)))
        for (let p of o.parts)
            if (['In transit', 'Confirmed'].includes(p.stage) && p.w > p.req)
                out.push({ id: `ETA|${p.id}`, type: 'ETA delay', severity: 'High', detail: `${o.id} · ${fmt(p.qty)} units · ${short(p.req)} → ${short(p.w)}`, c: o.c, s: o.s, w: p.w, owner: 'Fulfillment', order: o.id });
    for (let o of d.orders.filter(o => ps.some(x => x[0] === o.c && x[1] === o.s)))
        for (let p of o.parts) {
            let st = fxStatus(o, p);
            if (['Shortage', 'Stock Shortage', 'Blocked'].includes(st))
                out.push({ id: 'FUL|' + p.id, type: 'Order ' + st, severity: 'High', detail: o.id + ' · ' + fmt(p.qty) + ' units · ' + (p.shortage || p.block || 'Physical stock not verified'), c: o.c, s: o.s, w: p.req, owner: st === 'Shortage' ? 'Country Planning' : 'Fulfillment', order: o.id });
        }
    return out.sort((a, b) => ['Critical', 'High', 'Medium'].indexOf(a.severity) - ['Critical', 'High', 'Medium'].indexOf(b.severity) || a.w - b.w);
}
function go(p) {
    if (!Object.hasOwn(pages, p))
        return;
    page = p;
    closeDrawer();
    render();
    window.scrollTo(0, 0);
}
function jump(p, c, s, w) {
    if (c)
        filter.c = c;
    if (s)
        filter.s = s;
    if (w != null)
        filter.w = w;
    go(p);
}
function setFilter(k, v) {
    let values = { c: ['all', ...channels.map(x => x.id)], s: ['all', ...skus.map(x => x.id)], w: allweeks, v: ['draft', ...D.versions.map(x => x.id), ...D.trade.scenarios.map(x => x.id)] };
    let x = k === 'w' ? Number(v) : v;
    if (!values[k]?.includes(x))
        return;
    filter[k] = x;
    render();
}
function opt(v, t, sel) {
    return `<option value="${esc(v)}" ${String(v) === String(sel) ? 'selected' : ''}>${esc(t)}</option>`;
}
function filterbar() {
    let scope = ({ Overview: 'Focus KPIs: channel / SKU / week. BP and trading rollups: country totals.', Inventory: 'Inventory uses SKU and plan version; warehouse positions are not channel stock.', 'Supply Planning': 'Capacity views use SKU / focus week or their own month selector; channel does not restrict regional supply.', 'Supply & Allocation': 'Source view uses SKU and focus week; channel allocations remain visible.', 'Allocation Engine': 'Matching scope: channel / SKU; order due dates determine eligibility.', 'Product Master': 'Master data is global to the synthetic market; version selects frozen assumptions.', 'Commercial Calendar': 'Calendar uses its own year / channel / SKU selectors.', 'Annual BP': 'Calendar BP covers annual targets and its own reporting period.' })[page];
    return `<div class="filters"><div class="field"><label>Market</label><select disabled><option>${esc(MARKET.name)} · ${esc(MARKET.currency)}</option></select></div><div class="field"><label>Channel</label><select onchange="setFilter('c',this.value)">${opt('all', 'All channels', filter.c)}${channels.map(c => opt(c.id, c.name, filter.c)).join('')}</select></div><div class="field"><label>SKU</label><select onchange="setFilter('s',this.value)">${opt('all', 'All products', filter.s)}${skus.map(s => opt(s.id, s.name, filter.s)).join('')}</select></div><div class="field"><label>Focus week</label><select onchange="setFilter('w',this.value)">${allweeks.map(w => opt(w, week(w), filter.w)).join('')}</select></div><div class="field"><label>Plan version</label><select onchange="setFilter('v',this.value)">${opt('draft', 'Live draft', filter.v)}${D.versions.slice().reverse().map(v => opt(v.id, v.id + ' · Published', filter.v)).join('')}${(D.trade?.scenarios || []).map(s => opt(s.id, s.id + ' · Trading simulation', filter.v)).join('')}</select></div><div class="spacer"></div><button class="small" onclick="filter={c:'all',s:'all',w:2,v:'draft'};render()">Clear filters</button></div>${scope ? `<div class="muted" style="margin:-5px 0 12px">Filter scope: ${esc(scope)}</div>` : ''}`;
}
function head(title, sub, buttons = '') {
    return `<div class="pagehead"><div><h1>${title}</h1><div class="sub">${sub}</div></div><div class="actions">${buttons}</div></div>`;
}
function panel(title, body, right = '', cls = '') {
    return `<section class="panel ${cls}"><div class="panelhead"><h2>${title}</h2>${right}</div>${body}</section>`;
}
function kpi(label, value, hint = '', cl = '') {
    return `<div class="kpi"><div class="eyebrow">${label}</div><div class="value ${cl}">${value}</div><div class="hint">${hint}</div></div>`;
}
function pill(t, cl = '') {
    return `<span class="pill ${cl}">${esc(t)}</span>`;
}
function table(headers, rows, cls = '') {
    return `<div class="scroll"><table class="${cls}"><thead><tr>${headers.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map(r => `<tr>${r.map(x => `<td>${x}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${headers.length}" class="empty">No records in this view.</td></tr>`}</tbody></table></div>`;
}
function dosText(r) {
    return r.dos.lower ? '≥' + dec(r.dos.n) : dec(r.dos.n);
}
function trend(rows) {
    let a = rows.filter(r => r.w >= 0).slice(0, 12), max = Math.max(1, ...a.flatMap(r => [r.si, r.so, r.physical])), x = i => 52 + i * 56, y = v => 174 - v / max * 143;
    return `<svg class="chart" viewBox="0 0 735 215" role="img" aria-label="Weekly SI SO and available inventory">${[0, .25, .5, .75, 1].map(f => `<line x1="42" x2="725" y1="${y(max * f)}" y2="${y(max * f)}" stroke="#e1e7ee"/><text x="36" y="${y(max * f) + 4}" text-anchor="end" font-size="10" fill="#63758a">${fmt(max * f)}</text>`).join('')}${a.map((r, i) => `<rect x="${x(i)}" y="${y(r.si)}" width="16" height="${174 - y(r.si)}" rx="2" fill="#5b92ce"/><rect x="${x(i) + 18}" y="${y(r.so)}" width="16" height="${174 - y(r.so)}" rx="2" fill="#dfac61"/><text x="${x(i) + 17}" y="191" text-anchor="middle" font-size="10" fill="#63758a">${short(r.w)}</text>`).join('')}<polyline points="${a.map((r, i) => `${x(i) + 17},${y(r.physical)}`).join(' ')}" fill="none" stroke="#087f77" stroke-width="2.5"/>${a.map((r, i) => `<circle cx="${x(i) + 17}" cy="${y(r.physical)}" r="3" fill="#087f77"/>`).join('')}</svg><div class="legend"><span><i style="background:#5b92ce"></i>SI actual + expected</span><span><i style="background:#dfac61"></i>SO forecast</span><span><i style="background:#087f77"></i>Projected available stock (sum of nonnegative channel stocks)</span></div>`;
}
function overview(d) {
    let rs = aggregate(d), r = rs.find(r => r.w === filter.w), risk = risks(d), open = risk.filter(x => D.exceptions[x.id] !== 'Resolved');
    return head('Country control tower', 'France · weekly supply, demand and execution visibility', `<button onclick="go('PSI Workspace')">Open PSI →</button><button class="primary" onclick="go('S&OP Workspace')">Weekly S&OP</button>`) + filterbar() + tdCountry(d) + bpPanel(d, channels.flatMap(c => skus.map(s => [c.id, s.id])), true) + q1Panel(d, channels.flatMap(c => skus.map(s => [c.id, s.id]))) + `<div class="cards">${kpi('Focus week SI', fmt(r.si), week(r.w) + ' · units')}${kpi('SO forecast / actual', fmt(r.so), 'End-consumer sell-out')}${kpi('Channel stock coverage', dosText(r) + ' d', 'Pooled DOS · not transferable stock')}${kpi('Uncovered SI demand', fmt(r.gap), 'Open risks: ' + open.length, r.gap ? 'badtext' : 'oktext')}</div><div class="cols">${panel('Supply & demand outlook', `<div class="panelbody">${trend(rs)}</div>`, pill('Next 12 weeks'))}${panel('Priority exceptions', `<div class="panelbody">${open.slice(0, 5).map(x => `<div class="item"><div><strong>${esc(x.type)} · ${short(x.w)}</strong><div class="muted">${esc(cname(x.c))} / ${esc(x.s)} · ${esc(x.detail)}</div></div><button class="small" onclick="jump('PSI Workspace','${x.c}','${x.s}',${x.w})">View</button></div>`).join('') || '<div class="empty">No open exceptions.</div>'}<button class="link" style="margin-top:12px" onclick="go('Exceptions')">All exceptions →</button></div>`)}</div>${panel('Channel performance · ' + week(filter.w), table(['Channel', 'SI units', 'SO units', 'Projected closing', 'DOS', 'SI gap', 'Brand estimate'], channels.filter(c => filter.c === 'all' || c.id === filter.c).map(c => {
        let t = aggregate(d, pairs().filter(x => x[0] === c.id)).find(x => x.w === filter.w);
        return [`<button class="link" onclick="jump('PSI Workspace',${jsArg(c.id)},filter.s,${filter.w})">${c.name}</button>`, fmt(t.si), fmt(t.so), fmt(t.closing), dosText(t), fmt(t.gap), eur(t.netRevenue)];
    })))}`;
}
const metrics = [['SUPPLY RESOURCES'], ['Regional confirmed capacity · production week', 'prodCapacity'], ['Country residual supply pool · SI week', 'capacity'], ['Country unallocated pool', 'unallocated'], ['DEMAND'], ['SO forecast / closed actual', 'so', 'input'], ['SO reported actual', 'soActual'], ['ST reported actual', 'stActual'], ['Reported closing inventory', 'stockActual'], ['KAM supply request', 'request', 'input'], ['Open intent (unweighted)', 'intent'], ['Weighted intent', 'weighted'], ['Formal PO · original due week', 'po'], ['Effective SI demand', 'effective'], ['Forecast not covered by PO / intent', 'uncovered'], ['Suggested incremental request', 'suggest'], ['FULFILLMENT'], ['Actual SI / POD', 'actual'], ['Expected SI', 'expected'], ['— Order fragments', 'orderSI'], ['— Residual allocations', 'alloc'], ['Total SI', 'si'], ['Uncovered SI demand', 'gap'], ['CHANNEL INVENTORY'], ['Opening net stock', 'opening'], ['ST · internal transfer', 'st'], ['Closing net stock / shortage', 'closing'], ['Available stock', 'physical'], ['DOS (days)', 'dos'], ['Target DOS', 'target', 'input'], ['COMMERCIAL'], ['Brand unit price (€)', 'brand', 'input'], ['Retail unit price (€)', 'retail', 'input'], ['Unit rebate (€)', 'rebate', 'input'], ['Promotion', 'promo', 'input'], ['Brand net sales estimate (€)', 'netRevenue'], ['Retail GMV estimate (€)', 'gmv']];
function metricVal(r, f) {
    if (f === 'dos')
        return dosText(r);
    if (f === 'promo')
        return esc(r.promo);
    if (['brand', 'retail', 'rebate'].includes(f))
        return r[f] == null ? '—' : dec(r[f]);
    return fmt(r[f]);
}
function planEdit(c, s, w, f, val) {
    if (!needDraft())
        return;
    let p = D.plans[key(c, s, w)];
    if (!p)
        return;
    if (f === 'promo')
        val = String(val).slice(0, 100);
    else {
        if (String(val).trim() === '' || !Number.isFinite(+val) || +val < 0 || (+val > 10000000) || (['so', 'request', 'target'].includes(f) && !Number.isInteger(+val))) {
            notify('Enter a valid nonnegative ' + (['so', 'request', 'target'].includes(f) ? 'whole number.' : 'number.'), true);
            render();
            return;
        }
        val = +val;
        if ((f === 'rebate' && val > p.brand) || (f === 'brand' && val < p.rebate)) {
            notify('Rebate cannot exceed the brand unit price.', true);
            render();
            return;
        }
    }
    let before = p[f];
    p[f] = val;
    change('Plan edit', `${c}/${s}/${week(w)} ${f}: ${before} → ${val}`);
    notify('Draft updated · PSI, SMR and exceptions recalculated');
}
function psi(d) {
    let ps = pairs(), rs = aggregate(d), one = ps.length === 1, [c, s] = ps[0], ww = rs.filter(r => (historyOn || r.w >= 0) && (psiExtended || r.w < 17));
    let r = rs.find(r => r.w === filter.w);
    return head('PSI workspace', '17-week visible plan · 26-week engine · 8 closed weeks · channel receipt basis', `<button onclick="exportPSI()">↓ Export CSV</button><button class="primary" onclick="go('S&OP Workspace')">Review & publish</button>`) + filterbar() + `<div class="cards">${kpi('Total SI', fmt(r.si), week(r.w))}${kpi('Net closing stock', fmt(r.closing), 'Negative = projected shortage', r.closing < 0 ? 'badtext' : '')}${kpi('DOS', dosText(r) + ' days', 'Forward consumption')}${kpi('SI demand gap', fmt(r.gap), 'Residual order and forecast demand', r.gap ? 'badtext' : '')}</div><div class="banner">${one ? (editable() ? 'Green cells are editable inputs. Changes recalculate all related workspaces.' : 'Published plan: frozen inputs and supply assumptions. Read-only.') : 'Select a single channel and SKU to edit plan cells. Country totals are computed, never manually entered.'} Current-week SO forecast is full-week; separately reported actuals are not added to it. Current-week stock snapshots are informational. Distributor C assumes complete combined downstream coverage; ST is internal and not deducted twice. Country residual pools exclude committed order fragments.</div>${panel('Weekly planning matrix', `<div class="scroll" id="psiscroll"><table class="matrix"><thead><tr><th>Metric / unit</th>${ww.map(x => `<th class="${x.w < 0 ? 'historical' : x.w === 0 ? 'current' : ''}" title="${week(x.w)}">${week(x.w)}<br><span style="font-weight:400">${x.w < 0 ? 'Actual' : x.w === 0 ? 'Current' : 'Plan'}</span></th>`).join('')}</tr></thead><tbody>${metrics.map(m => m.length === 1 ? `<tr class="section"><td colspan="${ww.length + 1}">${m[0]}</td></tr>` : `<tr><td>${m[0]}</td>${ww.map(x => {
        let f = m[1], can = one && editable() && x.w >= 0 && m[2], risk = (f === 'dos' && !x.dos.lower && x.dos.n < D.thresholds.low) || (f === 'closing' && x.closing < 0) || (f === 'gap' && x.gap > 0);
        let v = can ? `<input aria-label="${m[0]} ${week(x.w)}" ${f === 'promo' ? 'type="text"' : 'type="number" min="0" step="' + (['so', 'request', 'target'].includes(f) ? '1' : '.01') + '"'} value="${esc(d.plans[key(c, s, x.w)][f])}" onchange="planEdit('${c}','${s}',${x.w},'${f}',this.value)">` : metricVal(x, f);
        return `<td class="${risk ? 'risk ' : ''}${x.w < 0 ? 'historical ' : ''}${x.w === 0 ? 'current ' : ''}" ${!can && one ? `onclick="cellDetail('${c}','${s}',${x.w},'${f}')" style="cursor:pointer"` : ''}>${v}</td>`;
    }).join('')}</tr>`).join('')}</tbody></table></div><div class="panelbody legend"><span><i style="background:#e6f4f1"></i>Editable / healthy</span><span><i style="background:#fce8e9"></i>Exception</span><span>≥ = lower bound, no extrapolation</span><span>Click computed cells to inspect lineage.</span></div>`, `<button class="small" onclick="historyOn=!historyOn;render()">${historyOn ? 'Hide history' : 'Show 8 historical weeks'}</button> <button class="small" onclick="psiExtended=!psiExtended;render()">${psiExtended ? 'Show 17 weeks' : 'Extend to 26 weeks'}</button>`)}${panel('Inventory trajectory', `<div class="panelbody">${trend(rs)}</div>`)}`;
}
function cellDetail(c, s, w, f) {
    let d = view(), r = series(d, c, s).find(x => x.w === w);
    let mf = ({ actual: 'si', soActual: 'so', stActual: 'st', stockActual: 'closing', so: w < 0 ? 'so' : 'forecast', si: 'si', st: 'st', closing: 'closing' })[f] || f;
    let l = D.hub.lineage[key(c, s, w) + '|' + mf];
    drawer(`${sname(s)} · ${week(w)}`, `<p class="muted">${cname(c)} · ${esc(f)} · ${filter.v}</p><div class="cards" style="grid-template-columns:repeat(2,1fr)">${kpi('Selected value', metricVal(r, f))}${kpi('SO forecast', fmt(r.so))}${kpi('Order SI expected', fmt(r.orderSI))}${kpi('Residual allocation', fmt(r.alloc))}</div>${l ? `<h3>Data Hub lineage · latest live import</h3><p>${esc(l.batch)} · ${esc(l.source)} · ${esc(l.previous ?? '—')} → ${esc(l.value)}</p><button onclick="hubBatch('${l.batch}')">View import batch →</button>` : ''}<h3>Order fragments contributing to this week</h3>${table(['PO', 'Fragment', 'Qty', 'Stage', 'Original due'], parts(d, c, s).filter(p => p.w === w).map(p => [`<button class="link" onclick="orderDetail('${p.order}')">${p.order}</button>`, p.id, fmt(p.qty), p.stage, short(p.req)]))}<h3 style="margin-top:20px">Demand calculation</h3><p>Effective SI = max(request, formal PO + weighted open intent). Closing net stock = opening + total SI − SO. DOS uses subsequent forecast consumption.</p><button onclick="jump('Supply & Allocation','${c}','${s}',${w})">Inspect resource allocations →</button>`);
}
