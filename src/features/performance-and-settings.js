function sop(d) {
    let rr = risks(d).filter(x => D.exceptions[x.id] !== 'Resolved');
    return head('S&OP workspace', 'Weekly review · decision log · immutable published planning versions', `<button onclick="newAction()">+ Decision / action</button><button class="primary" onclick="publishDialog()" ${!editable() ? 'disabled' : ''}>Publish plan</button>`) + filterbar() + `<div class="cards">${kpi('Current workflow', D.stage, 'Live draft')}${kpi('Latest published', D.versions.at(-1).id, 'Immutable snapshot')}${kpi('Open actions', D.actions.filter(a => a.state !== 'Done').length)}${kpi('Open exceptions', rr.length, 'Selected filters')}</div>${panel('Plan approval workflow', `<div class="panelbody"><div class="tabs">${['Draft', 'Submitted', 'Reviewed', 'Approved'].map(s => `<button class="${D.stage === s ? 'active' : ''}" ${!editable() ? 'disabled' : ''} onclick="advance('${s}')">${s}</button>`).join('')}</div><p class="muted">Workflow simulated locally. Any planning data edit resets approval to Draft. Publish requires Approved status.</p></div>`)}<div class="cols">${panel('Decision & action log', table(['Decision / action', 'Owner', 'Due', 'Status'], D.actions.map(a => [`<b>${esc(a.title)}</b><br><span class="muted">${esc(a.note)}</span>`, esc(a.owner), week(a.due), `<select onchange="actionState(${jsArg(a.id)},this.value)">${['Open', 'In progress', 'Done'].map(s => opt(s, s, a.state)).join('')}</select>`])))}${panel('Review agenda', `<div class="panelbody">${rr.slice(0, 7).map(x => `<div class="item"><div><strong>${x.type} · ${short(x.w)}</strong><span class="muted">${cname(x.c)} / ${x.s} · ${esc(x.detail)}</span></div><button class="small" onclick="jump('PSI Workspace','${x.c}','${x.s}',${x.w})">Review</button></div>`).join('')}</div>`)}</div>${panel('Version history', table(['Version', 'Published at', 'Note', ''], D.versions.slice().reverse().map(v => [pill(v.id, 'ok'), new Date(v.time).toLocaleString(), esc(v.note), `<button class="small" onclick="filter.v=${jsArg(v.id)};go('PSI Workspace')">Open frozen PSI</button>`])))}`;
}
function advance(s) {
    if (!needDraft())
        return;
    let seq = ['Draft', 'Submitted', 'Reviewed', 'Approved'];
    if (!seq.includes(s) || seq.indexOf(s) > seq.indexOf(D.stage) + 1) {
        notify('Complete the preceding review stage first.', true);
        return;
    }
    D.stage = s;
    audit('Workflow stage', s);
    render();
    notify('Workflow: ' + s);
}
function publishDialog() {
    if (!needDraft())
        return;
    if (D.stage !== 'Approved') {
        notify('Submit, review and approve the draft before publishing.', true);
        return;
    }
    drawer('Publish immutable plan', `<p>This will freeze the current 26-week plan, supply allocations and order assumptions as V${D.nextVersion}. Existing versions remain unchanged.</p><form onsubmit="event.preventDefault();publish(this.note.value)"><div class="field"><label>Decision note</label><input name="note" required placeholder="Weekly S&OP consensus"></div><p><button class="primary">Confirm publication</button></p></form>`);
}
function publish(note) {
    if (!needDraft())
        return;
    if (D.stage !== 'Approved')
        return;
    let id = 'V' + D.nextVersion++;
    D.versions.push(makeSnapshot(D, id, note));
    D.stage = 'Draft';
    audit('Publish', id + ' · ' + note);
    filter.v = id;
    closeDrawer();
    render();
    notify(id + ' published. Previous snapshots retained.');
}
function newAction() {
    drawer('New S&OP decision', `<form onsubmit="event.preventDefault();saveAction(this)"><div class="formgrid"><div class="field"><label>Decision / action</label><input name="title" required></div><div class="field"><label>Owner</label><input name="owner" required></div><div class="field"><label>Due week</label><select name="due">${future.map(w => opt(w, week(w), filter.w)).join('')}</select></div><div class="field"><label>Reason / note</label><input name="note" required></div></div><p><button class="primary">Save action</button></p></form>`);
}
function saveAction(form) {
    if (!needDraft())
        return;
    let f = Object.fromEntries(new FormData(form));
    D.actions.push({ ...f, id: 'ACT-' + Date.now(), due: +f.due, state: 'Open' });
    audit('S&OP action', f.title);
    closeDrawer();
    render();
    notify('Action saved');
}
function actionState(id, s) {
    if (!needDraft())
        return;
    let a = D.actions.find(a => a.id === id);
    if (!a || !['Open', 'In progress', 'Done', 'Closed'].includes(s))
        return;
    a.state = s;
    audit('Action status', id + ' → ' + s);
    render();
}
function accuracy(d) {
    let ps = pairs(), lag = accuracyLag, stats = l => {
        let samples = ps.flatMap(([c, s]) => past.map(w => ({ a: D.history[key(c, s, w)].so, f: D.histForecast[key(c, s, w) + '|' + l] }))), total = samples.reduce((t, x) => t + x.a, 0);
        return { wape: total ? samples.reduce((t, x) => t + Math.abs(x.f - x.a), 0) / total : null, bias: total ? samples.reduce((t, x) => t + x.f - x.a, 0) / total : null, n: samples.length };
    };
    let st = stats(lag), base = filter.v === 'draft' ? D.versions.at(-1) : D.versions[D.versions.findIndex(v => v.id === filter.v) - 1], w = Math.max(0, filter.w);
    return head('Planning accuracy', 'Frozen forecast lags · target-week alignment · plan stability') + filterbar() + `<div class="cards">${kpi('WAPE', pct(st.wape), 'Lag ' + lag + ' · lower is better')}${kpi('Forecast bias', pct(st.bias), 'Positive = overforecast')}${kpi('Sample count', fmt(st.n), '8 closed weeks × selected leaf nodes')}${kpi('Published versions', D.versions.length, 'Historical lag data is synthetic')}</div>${panel('SO forecast evolution · historical target weeks', `<div class="scroll"><table class="matrix"><thead><tr><th>Forecast lag</th>${past.map(w => `<th>${week(w)}</th>`).join('')}<th>WAPE</th><th>Bias</th></tr></thead><tbody>${Array.from({ length: 8 }, (_, i) => i + 1).map(l => `<tr><td>Lag ${l} week${l > 1 ? 's' : ''}</td>${past.map(w => {
        let a = ps.reduce((t, [c, s]) => t + D.history[key(c, s, w)].so, 0), f = ps.reduce((t, [c, s]) => t + D.histForecast[key(c, s, w) + '|' + l], 0);
        return `<td class="${Math.abs(f - a) / Math.max(1, a) > .1 ? 'risk' : 'good'}" title="Actual ${fmt(a)} · Aggregate delta ${fmt(f - a)}">${fmt(f)}</td>`;
    }).join('')}<td>${pct(stats(l).wape)}</td><td>${pct(stats(l).bias)}</td></tr>`).join('')}<tr><td><b>Actual SO</b></td>${past.map(w => `<td><b>${fmt(ps.reduce((t, [c, s]) => t + D.history[key(c, s, w)].so, 0))}</b></td>`).join('')}<td>—</td><td>—</td></tr></tbody></table></div><div class="panelbody muted">Heatmap shows aggregate deviation from actual; WAPE sums absolute errors at leaf level, not error on aggregate totals.</div>`, `<select onchange="accuracyLag=+this.value;render()">${Array.from({ length: 8 }, (_, i) => opt(i + 1, 'Lag ' + (i + 1), lag)).join('')}</select>`)}${panel('Supply request & forecast changes · ' + week(w), table(['Channel', 'SKU', 'Previous request', 'Current request', 'Δ request', 'Δ SO', 'Expected SI', 'Gap'], ps.map(([c, s]) => {
        let p = d.plans[key(c, s, w)], b = base?.plans[key(c, s, w)], r = series(d, c, s).find(x => x.w === w);
        return [cname(c), sname(s), fmt(b?.request), fmt(p.request), b ? fmt(p.request - b.request) : '—', b ? fmt(p.so - b.so) : '—', fmt(r.si), fmt(r.gap)];
    })), pill(base ? `${base.id} → ${filter.v === 'draft' ? 'Draft' : filter.v}` : 'No predecessor'))}${panel('Order fulfillment · sample ledger', table(['PO', 'Ordered', 'POD', 'On-time POD', 'Receipt fill', 'OTIF on due lines'], d.orders.filter(o => ps.some(x => x[0] === o.c && x[1] === o.s)).map(o => {
        let on = o.parts.filter(p => p.stage === 'Delivered' && p.w <= p.req).reduce((a, p) => a + p.qty, 0);
        return [o.id, fmt(o.qty), fmt(orderstats(o).delivered), fmt(on), pct(on / o.qty), '— (current / future due)'];
    })))}<div class="banner">Historical lag values are reproducible seeded forecasts; live publications are real local snapshots. Full historical request/commitment matching and closed-order OTIF are not implemented in this prototype.</div>`;
}
function smr(d) {
    let r = aggregate(d).find(x => x.w === filter.w), ps = pairs(), rows = ps.map(([c, s]) => {
        let t = series(d, c, s).find(x => x.w === filter.w);
        return [cname(c), sname(s), fmt(t.si), fmt(t.st), fmt(t.so), eur(t.netRevenue), eur(t.gmv), eur(t.si ? t.netRevenue / t.si : null), esc(t.promo)];
    });
    return head('SMR · Sales management report', 'Commercial performance · operational sales estimates, not financial postings', `<button onclick="exportSMR()">↓ Export CSV</button>`) + filterbar() + `<div class="cards">${kpi('SI volume', fmt(r.si), 'Channel receipts / plan')}${kpi('SO volume', fmt(r.so), 'End-consumer sell-out')}${kpi('Brand net sales estimate', eur(r.netRevenue), 'SI × (brand price − rebate)')}${kpi('Retail GMV estimate', eur(r.gmv), 'SO × retail price')}</div>${panel('Weekly sales by channel and SKU · ' + week(filter.w), table(['Channel', 'SKU', 'SI', 'ST', 'SO', 'Brand estimate', 'Retail GMV', 'Net brand ASP', 'Promotion'], rows))}${panel('Commercial assumptions', `<div class="panelbody"><p>All values EUR. Brand unit price is assumed ex-tax; retail price is assumed consumer-facing. Rebate is a per-unit estimate. No actual finance revenue is available in this synthetic dataset.</p><button onclick="go('Commercial Calendar')">Edit annual price and promotions →</button></div>`)}${nMarginPanel(d)}${panel('Weekly commercial trend', table(['Week', 'SI', 'SO', 'Brand net estimate', 'Retail GMV'], aggregate(d).filter(x => x.w >= 0).map(x => [week(x.w), fmt(x.si), fmt(x.so), eur(x.netRevenue), eur(x.gmv)])))}`;
}
function exceptions(d) {
    let rr = risks(d), open = rr.filter(x => D.exceptions[x.id] !== 'Resolved'), items = exceptionOnly ? open : rr;
    return head('Exception management', 'Live rule-driven risk queue · channel/SKU/week traceability') + filterbar() + `<div class="cards">${kpi('Open exceptions', open.length)}${kpi('Critical', open.filter(x => x.severity === 'Critical').length, 'Projected stockout', 'badtext')}${kpi('High priority', open.filter(x => x.severity === 'High').length)}${kpi('Resolved / acknowledged', rr.length - open.length)}</div>${panel('Exception queue', table(['Severity', 'Exception', 'Channel', 'SKU', 'Week', 'Impact / reason', 'Owner', 'Status', ''], items.map(x => [pill(x.severity, x.severity === 'Critical' ? 'bad' : x.severity === 'High' ? 'warn' : ''), x.type, cname(x.c), x.s, week(x.w), esc(x.detail), x.owner, `<select onchange="resolve(${jsArg(x.id)},this.value)">${['Open', 'In progress', 'Resolved'].map(s => opt(s, s, D.exceptions[x.id] || 'Open')).join('')}</select>`, x.order ? `<button class="small" onclick="orderDetail('${x.order}')">Order</button>` : `<button class="small" onclick="jump('PSI Workspace','${x.c}','${x.s}',${x.w})">PSI →</button>`])), `<button class="small" onclick="exceptionOnly=!exceptionOnly;render()">${exceptionOnly ? 'Show all' : 'Open only'}</button>`)}<div class="banner">Thresholds: low DOS &lt; ${D.thresholds.low} days; excess DOS &gt; ${D.thresholds.high}; SO change &gt;20% and ≥50 units. Marking resolved is a local acknowledgement; fix source data to remove the risk.</div>`;
}
function resolve(id, state) {
    if (!needDraft())
        return;
    D.exceptions[id] = state;
    audit('Exception status', id + ' → ' + state);
    render();
}
function download(name, txt, type = 'text/csv;charset=utf-8') {
    let a = document.createElement('a'), u = URL.createObjectURL(new Blob([txt], { type }));
    a.href = u;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 1000);
}
function csv(rows) {
    return rows.map(r => r.map(v => '"' + String(typeof v === 'string' && /^[\s]*[=+@\-]/.test(v) && !/^[-+]?\d+(?:\.\d+)?$/.test(v) ? "'" + v : v ?? '').replace(/"/g, '""') + '"').join(',')).join('\n');
}
function exportPSI() {
    download('GTM_PSI_' + filter.v + '.csv', csv([['metric', ...allweeks.map(week)], ...metrics.filter(m => m.length > 1).map(m => [m[0], ...aggregate(view()).map(r => m[1] === 'dos' ? dosText(r) : r[m[1]])])]));
}
function exportOrders() {
    download('GTM_Orders.csv', csv([['po', 'channel', 'sku', 'schedule', 'fragment', 'qty', 'stage', 'due', 'eta', 'dn', 'hawb'], ...view().orders.filter(o => pairs().some(x => x[0] === o.c && x[1] === o.s)).flatMap(o => o.parts.map(p => [o.id, o.c, o.s, p.sl, p.id, p.qty, p.stage, week(p.req), week(p.w), p.dn, p.hawb]))]));
}
function exportSMR() {
    download('GTM_SMR.csv', csv([['week', 'SI', 'SO', 'brand_estimate', 'retail_GMV'], ...aggregate(view()).map(r => [week(r.w), r.si, r.so, r.netRevenue, r.gmv])]));
}
function settings() {
    return head('Settings & imports', 'Master data · local demo configuration · auditable forecast import') + `<div class="banner">Standalone browser prototype. Data is saved in this browser when localStorage is permitted. No server, login, SAP connection or real permissions. Use Product Master and Commercial Calendar for identifiers, cost and price assumptions. Use JSON export for a backup.</div><div class="cols equal">${panel('Forecast CSV import', `<div class="panelbody"><p>Required header: <code>channel,sku,week,so,request</code>. Updates live draft only; valid rows applied atomically. Duplicate file content is ignored.</p><div class="actions"><button onclick="download('GTM_forecast_template.csv','channel,sku,week,so,request\\nA,X1,2026-W51,800,1000')">Download template</button><input id="csvFile" type="file" accept=".csv,text/csv"></div><p><button class="primary" onclick="importForecast()">Validate & import</button></p><div id="importResult" class="muted"></div></div>`)}${panel('Exception thresholds', `<div class="panelbody"><form onsubmit="event.preventDefault();threshold(this)"><div class="formgrid"><div class="field"><label>Low DOS (days)</label><input name="low" type="number" min="0" value="${D.thresholds.low}" required></div><div class="field"><label>High DOS (days)</label><input name="high" type="number" min="1" value="${D.thresholds.high}" required></div></div><p><button class="primary">Save thresholds</button></p></form><hr style="border:0;border-top:1px solid #e1e7ee"><div class="actions"><button onclick="download('GTM_OS_backup.json',JSON.stringify(D,null,2),'application/json')">Export state JSON</button><button onclick="resetDemo()">Reset synthetic data</button></div></div>`)}</div>${panel('SKU master', table(['Material code', 'Product', 'Lifecycle', 'Brand list price', 'Retail list price'], skus.map(s => [s.id, s.name, s.life, eur(s.brand), eur(s.price)])))}${panel('Channel master', table(['Code', 'Channel', 'Type', 'Scope'], channels.map(c => [c.id, c.name, c.type, c.id === 'C' ? 'Combined distributor + retail (synthetic)' : 'Direct channel'])))}${panel('Audit trail', table(['Time', 'Operation', 'Details'], D.audit.slice(0, 100).map(a => [new Date(a.time).toLocaleString(), esc(a.op), esc(a.detail)])))}${panel('Import history', table(['Time', 'File', 'Rows'], D.imports.map(i => [new Date(i.time).toLocaleString(), esc(i.name), i.count])))}`;
}
function threshold(f) {
    if (!needDraft())
        return;
    let low = +f.low.value, high = +f.high.value;
    if (low >= high) {
        notify('High threshold must exceed low threshold.', true);
        return;
    }
    D.thresholds = { low, high };
    audit('Threshold update', `${low} / ${high}`);
    render();
    notify('Thresholds updated');
}
function parseCSV(text) {
    let rows = [], row = [], field = '', q = false;
    for (let i = 0; i < text.length; i++) {
        let c = text[i];
        if (c === '"') {
            if (q && text[i + 1] === '"') {
                field += '"';
                i++;
            }
            else
                q = !q;
        }
        else if (c === ',' && !q) {
            row.push(field);
            field = '';
        }
        else if (c === '\n' && !q) {
            row.push(field);
            rows.push(row);
            row = [];
            field = '';
        }
        else if (c !== '\r' || q)
            field += c;
    }
    if (q)
        throw Error('Unclosed quote');
    row.push(field);
    if (row.some(x => x.trim()))
        rows.push(row);
    return rows.filter(r => r.some(x => x.trim()));
}
async function importForecast() {
    if (!needDraft())
        return;
    const startState = D;
    let el = document.getElementById('csvFile'), file = el.files[0];
    if (!file) {
        notify('Select a CSV file first.', true);
        return;
    }
    try {
        let txt = (await file.text()).replace(/^\uFEFF/, '').trim();
        if (D !== startState || !needDraft())
            return notify('Draft changed during file read; import again.', true);
        if (D.imports.some(i => i.text === txt)) {
            notify('Duplicate import ignored.');
            return;
        }
        let rows = parseCSV(txt), h = rows.shift();
        if (h.join(',') !== 'channel,sku,week,so,request')
            throw Error('Header must be channel,sku,week,so,request');
        let updates = [], keys = new Set();
        for (let [n, r] of rows.entries()) {
            let [c, s, ws, so, req] = r, w = future.find(x => week(x) === ws), k = key(c, s, w);
            if (r.length !== 5 || !channels.some(x => x.id === c) || !skus.some(x => x.id === s) || w === undefined || !so.trim() || !req.trim() || ![+so, +req].every(x => Number.isInteger(x) && x >= 0 && x <= 10000000) || keys.has(k))
                throw Error('Invalid or duplicate key at row ' + (n + 2));
            keys.add(k);
            updates.push([k, +so, +req]);
        }
        if (!updates.length)
            throw Error('No data rows');
        updates.forEach(([k, so, request]) => Object.assign(D.plans[k], { so, request }));
        D.imports.push({ time: now(), name: file.name, count: updates.length, text: txt });
        filter.v = 'draft';
        change('Forecast CSV import', `${file.name}: ${updates.length} rows`);
        notify(`${updates.length} forecast rows imported`);
    }
    catch (e) {
        notify(e.message, true);
        document.getElementById('importResult').textContent = e.message;
    }
}
function resetDemo() {
    if (!uiConfirm('Reset all local changes, published versions and decisions?'))
        return;
    loadWarning = '';
    D = createDemoState();
    resetTransientState();
    persist();
    render();
    notify('Synthetic data reset');
}
