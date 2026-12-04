function orderPage(d) {
    let os = d.orders.filter(o => pairs().some(x => x[0] === o.c && x[1] === o.s) && JSON.stringify(o).toLowerCase().includes(orderSearch.toLowerCase())), sum = f => os.reduce((a, o) => a + orderstats(o)[f], 0);
    return head('Order tracker', 'Customer PO → SAP order → schedule line → delivery fragment · all open and delivered orders', `<button onclick="exportOrders()">↓ Export CSV</button>`) + filterbar() + `<div class="cards">${kpi('Ordered units', fmt(os.reduce((a, o) => a + o.qty, 0)))}${kpi('Delivered / POD', fmt(sum('delivered')))}${kpi('In transit', fmt(sum('transit')))}${kpi('Not shipped', fmt(sum('unshipped')))}</div>${panel('Purchase order ledger', table(['Customer PO', 'Channel', 'SKU', 'SAP SO', 'Ordered', 'Shipped', 'POD', 'In transit', 'Unshipped', 'Status', ''], os.map(o => {
        let t = orderstats(o);
        return [`<button class="link" onclick="orderDetail(${jsArg(o.id)})">${o.id}</button>`, cname(o.c), o.s, `<span class="mono">${o.sap}</span>`, fmt(o.qty), fmt(t.shipped), fmt(t.delivered), fmt(t.transit), fmt(t.unshipped), pill(t.status, t.delivered === o.qty ? 'ok' : 'blue'), `<button class="small" onclick="orderDetail(${jsArg(o.id)})">Details →</button>`];
    })), `<input placeholder="Search PO / DN / HAWB" value="${esc(orderSearch)}" onchange="orderSearch=this.value;render()">`)}<div class="banner">Demo order PO-A-001: 1,000 units; schedule lines 600 + 400; 350 POD, 250 in transit, 400 not shipped. Change the 250-unit ETA to move expected SI between weeks without changing the original due date.</div>`;
}
function drawer(title, body) {
    document.getElementById('overlay').innerHTML = `<div class="drawerback" onclick="if(event.target===this)closeDrawer()"><div class="drawer"><button class="close" onclick="closeDrawer()">✕</button><h2>${esc(title)}</h2>${body}</div></div>`;
    uiLocalize(document.getElementById('overlay'));
}
function closeDrawer() {
    document.getElementById('overlay').innerHTML = '';
}
function legacyOrderDetail(id) {
    let o = view().orders.find(x => x.id === id);
    if (!o)
        return;
    let t = orderstats(o);
    drawer(o.id, `<p class="muted">${cname(o.c)} · ${sname(o.s)} · SAP Sales Order ${o.sap}</p><div class="cards" style="grid-template-columns:repeat(2,1fr)">${kpi('Ordered', fmt(o.qty))}${kpi('POD', fmt(t.delivered))}${kpi('In transit', fmt(t.transit))}${kpi('Not shipped', fmt(t.unshipped))}</div><div class="bar"><span style="background:#087f77;width:${100 * t.delivered / o.qty}%"></span><span style="background:#5b92ce;width:${100 * t.transit / o.qty}%"></span><span style="background:#9eafbf;width:${100 * t.unshipped / o.qty}%"></span></div><p class="muted">${fmt(t.open)} units remain undelivered.</p>${[...new Set(o.parts.map(p => p.sl))].map(sl => `<div class="panel"><div class="panelhead"><h2>Schedule line ${sl}</h2><b>${fmt(o.parts.filter(p => p.sl === sl).reduce((a, p) => a + p.qty, 0))} units</b></div><div class="panelbody">${o.parts.filter(p => p.sl === sl).map(p => `<div class="item"><div><strong>${p.id} · ${fmt(p.qty)} units ${pill(p.stage, p.stage === 'Delivered' ? 'ok' : 'blue')}</strong><div class="muted">${p.dn || 'DN pending'} / ${p.hawb || 'HAWB pending'}</div><div class="muted">Original due: ${week(p.req)} · ${p.stage === 'Delivered' ? 'POD' : 'ETA'}: ${week(p.w)}</div></div>${['In transit', 'Confirmed'].includes(p.stage) && editable() ? `<div class="field"><label>Update ETA</label><select onchange="updateETA(${jsArg(o.id)},${jsArg(p.id)},this.value)">${future.map(w => opt(w, week(w), p.w)).join('')}</select>${p.stage === 'Confirmed' && p.qty > 1 ? `<button class="small" onclick="splitDialog(${jsArg(o.id)},${jsArg(p.id)})">Split planned qty</button>` : ''}</div>` : ''}</div>`).join('')}</div></div>`).join('')}<button class="primary" onclick="jump('PSI Workspace','${o.c}','${o.s}',${o.requested})">View related PSI →</button><p class="muted">Imported order quantities are read-only in this demo. ETA updates are operational assumptions, not SAP writebacks.</p>`);
}
function splitDialog(id, pid) {
    if (!needDraft())
        return;
    let p = D.orders.find(o => o.id === id).parts.find(p => p.id === pid);
    drawer('Split planned delivery', `<p>Move part of the unshipped ${fmt(p.qty)} units into a separate planned fragment. Original demand week stays unchanged. No physical DN or HAWB is fabricated.</p><form onsubmit="event.preventDefault();splitPlan(${jsArg(id)},${jsArg(pid)},this.qty.value,this.w.value)"><div class="formgrid"><div class="field"><label>Split quantity</label><input name="qty" type="number" min="1" max="${p.qty - 1}" required></div><div class="field"><label>New ETA</label><select name="w">${future.map(w => opt(w, week(w), p.w)).join('')}</select></div></div><p><button class="primary">Confirm split</button></p></form>`);
}
function splitPlan(id, pid, qty, w) {
    if (!needDraft())
        return;
    let o = D.orders.find(o => o.id === id), p = o.parts.find(p => p.id === pid), q = +qty;
    if (p.stage !== 'Confirmed' || !Number.isInteger(q) || q <= 0 || q >= p.qty || !future.includes(+w)) {
        notify('Invalid planned split.', true);
        return;
    }
    p.qty -= q;
    o.parts.push({ ...p, id: 'F-' + Date.now(), qty: q, w: +w });
    change('Planned delivery split', `${id}/${pid}: ${q} units to ${week(+w)}`);
    orderDetail(id);
    notify('Planned fragment split; PO total unchanged');
}
function updateETA(id, pid, w) {
    if (!needDraft())
        return;
    let o = D.orders.find(x => x.id === id), p = o.parts.find(x => x.id === pid);
    if (p.stage === 'Delivered')
        return;
    let old = p.w;
    p.w = +w;
    change('ETA revision', `${id}/${pid}: ${week(old)} → ${week(p.w)}; original due ${week(p.req)}`);
    orderDetail(id);
    notify('ETA changed · expected SI, stock and risk updated');
}
function supplyPage(d) {
    let rs = d.resources.filter(r => r.w === filter.w && (filter.s === 'all' || r.s === filter.s));
    let total = rs.reduce((a, r) => a + r.qty, 0), used = rs.reduce((a, r) => a + allocated(d, r.id), 0);
    return head('Supply & allocation', 'Residual country supply pool · approved GTM allocations · separate from SAP reservations') + filterbar() + `<div class="banner"><button class="primary" onclick="go('Supply Planning')">Open M+3 supply & capacity planning →</button> Manage upstream capacity and projected delivery schedules.</div><div class="cards">${kpi('Residual resources', fmt(total), 'Units · ' + week(filter.w))}${kpi('Allocated', fmt(used), 'All channels')}${kpi('Unallocated', fmt(total - used), 'Available to allocate')}${kpi('Allocation utilization', pct(total ? used / total : null), 'Country resource pool')}</div><div class="banner">Try Nova X 256GB, 2026-W51: 1,000 units; A = 600, B = 400, C = 0. Increase C to 100: rejected. Reduce B to 300, then allocate 100 to C. This residual pool excludes confirmed order fragments.</div>${panel('Allocation matrix · ' + week(filter.w), table(['Resource / SKU', 'Type', 'Eligible qty', 'Operator A', 'Retailer B', 'Distributor C', 'Unallocated', 'Status'], rs.map(r => {
        let remain = r.qty - allocated(d, r.id);
        return [`<b>${sname(r.s)}</b><br><span class="mono muted">${r.id}</span>`, r.type, fmt(r.qty), ...channels.map(c => {
                let q = d.alloc.find(a => a.r === r.id && a.c === c.id)?.qty || 0;
                return editable() ? `<input aria-label="Allocation ${r.id} ${c.id}" type="number" min="0" step="1" style="width:82px" value="${q}" onchange="setAllocation(${jsArg(r.id)},${jsArg(c.id)},this.value)">` : fmt(q);
            }), fmt(remain), pill(remain === 0 ? 'Fully allocated' : 'Available', remain === 0 ? 'ok' : 'blue')];
    })))}${panel('Supply sources', table(['Resource', 'SKU', 'Available week', 'Type', 'Eligible units', 'Allocated', 'Remaining'], d.resources.filter(r => (filter.s === 'all' || filter.s === r.s)).slice(0, 85).map(r => [r.id, r.s, week(r.w), r.type, fmt(r.qty), fmt(allocated(d, r.id)), fmt(r.qty - allocated(d, r.id))])))}`;
}
function setAllocation(id, c, val) {
    if (!needDraft())
        return;
    let r = D.resources.find(x => x.id === id), a = D.alloc.find(x => x.r === id && x.c === c), old = a?.qty || 0, q = +val;
    if (String(val).trim() === '' || !Number.isInteger(q) || q < 0 || allocated(D, id) - old + q > r.qty) {
        notify(`Allocation rejected. Maximum for ${cname(c)}: ${r.qty - allocated(D, id) + old} units. Release other allocations first.`, true);
        render();
        return;
    }
    if (a)
        a.qty = q;
    else
        D.alloc.push({ id: `AL-${id}-${c}`, r: id, c, qty: q });
    change('Allocation approval', `${id}/${c}: ${old} → ${q}`);
    notify('Approved GTM allocation updated · PSI recalculated');
}
function demandPage(d) {
    let ps = pairs(), w = filter.w < 0 ? 0 : filter.w, rows = ps.map(([c, s]) => {
        let r = series(d, c, s).find(x => x.w === w), p = d.plans[key(c, s, w)], edit = (f) => editable() ? `<input aria-label="${f} ${c} ${s}" type="number" min="0" style="width:84px" value="${p[f]}" onchange="planEdit('${c}','${s}',${w},'${f}',this.value)">` : fmt(p[f]);
        return [`<button class="link" onclick="jump('PSI Workspace','${c}','${s}',${w})">${cname(c)}</button>`, sname(s), edit('so'), edit('request'), fmt(r.suggest), fmt(r.po), fmt(r.weighted), fmt(r.effective), fmt(r.uncovered), fmt(r.gap)];
    }), rr = aggregate(d).find(r => r.w === w);
    return head('Demand planning', 'Sales forecast, channel supply requests, and order intent consumption', `<button onclick="go('PSI Workspace')">17-week input grid →</button>`) + filterbar() + `<div class="cards">${kpi('SO forecast', fmt(rr.so))}${kpi('Consensus SI request', fmt(rr.request))}${kpi('Effective SI demand', fmt(rr.effective))}${kpi('Uncovered forecast', fmt(rr.uncovered), 'Not represented by PO / weighted intent')}</div>${panel('Channel demand · ' + week(w), table(['Channel', 'SKU', 'SO forecast', 'SI request', 'Suggested incremental', 'Formal PO', 'Weighted intent', 'Effective demand', 'Uncovered forecast', 'Supply gap'], rows))}${panel('Order intent pipeline', table(['Intent', 'Channel', 'SKU', 'Due week', 'Intent qty', 'Converted', 'Open qty', 'Probability', 'Weighted open', 'Action'], d.intents.filter(i => ps.some(x => x[0] === i.c && x[1] === i.s)).map(i => [i.id, cname(i.c), i.s, week(i.w), fmt(i.qty), fmt(i.converted), fmt(i.qty - i.converted), pct(i.p), fmt((i.qty - i.converted) * i.p), editable() && i.qty > i.converted ? `<button class="small" onclick="convertDialog(${jsArg(i.id)})">Convert to PO</button>` : pill('Read-only / complete')])), editable() ? `<button class="small" onclick="newIntent()">+ Add intent</button>` : '')}<div class="banner">Forecast consumption: max(consensus SI request, formal PO + unconverted probability-weighted intent). SO is never consumed by PO. A converted intent increases formal demand, not both buckets.</div>`;
}
function newIntent() {
    if (!needDraft())
        return;
    drawer('Add order intent', `<p class="muted">Unconfirmed customer demand; does not create supply.</p><form onsubmit="event.preventDefault();saveIntent(this)"><div class="formgrid"><div class="field"><label>Channel</label><select name="c">${channels.map(c => opt(c.id, c.name, filter.c)).join('')}</select></div><div class="field"><label>SKU</label><select name="s">${skus.map(s => opt(s.id, s.name, filter.s)).join('')}</select></div><div class="field"><label>Arrival week</label><select name="w">${future.map(w => opt(w, week(w), filter.w)).join('')}</select></div><div class="field"><label>Quantity</label><input name="qty" type="number" min="1" step="1" required></div><div class="field"><label>Probability (%)</label><input name="p" type="number" min="0" max="100" value="80" required></div></div><p><button class="primary">Save intent</button></p></form>`);
}
function saveIntent(form) {
    let f = Object.fromEntries(new FormData(form));
    D.intents.push({ id: 'INT-' + Date.now(), c: f.c, s: f.s, w: +f.w, qty: +f.qty, converted: 0, p: +f.p / 100 });
    closeDrawer();
    change('Intent created', `${f.c}/${f.s} ${f.qty} units`);
    notify('Intent saved');
}
function convertDialog(id) {
    if (!needDraft())
        return;
    let i = D.intents.find(x => x.id === id);
    drawer('Convert ' + id, `<p>${fmt(i.qty - i.converted)} units available to convert. The new synthetic PO is unconfirmed and contributes to demand only until confirmed.</p><form onsubmit="event.preventDefault();convertIntent(${jsArg(id)},this.qty.value)"><div class="field"><label>Quantity</label><input name="qty" type="number" min="1" max="${i.qty - i.converted}" step="1" required value="${i.qty - i.converted}"></div><p><button class="primary">Create linked PO</button></p></form>`);
}
function convertIntent(id, val) {
    let i = D.intents.find(x => x.id === id), q = +val;
    if (!needDraft() || !Number.isInteger(q) || q < 1 || q > i.qty - i.converted)
        return;
    i.converted += q;
    let oid = 'PO-' + i.c + '-' + Date.now();
    D.orders.push({ id: oid, c: i.c, s: i.s, qty: q, sap: 'Pending', requested: i.w, parts: [{ id: 'F-' + Date.now(), sl: 'Pending', qty: q, stage: 'Unconfirmed', w: i.w, req: i.w, dn: '', hawb: '' }] });
    closeDrawer();
    change('Intent conversion', `${id} → ${oid}: ${q} units`);
    notify('PO created; demand recalculated without duplicate intent');
}
