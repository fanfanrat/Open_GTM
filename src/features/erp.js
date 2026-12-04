/* ERP integration contract: local mock only. No HTTP, credentials or SAP side effects. */
function erpInit(d) {
    d.erp ??= { mode: 'manual', seq: 0, tasks: [], remote: {}, mapping: { salesOrg: 'DEMO-FR', distributionChannel: '10', division: '00', plant: 'DEMO-FR01', customers: Object.fromEntries(channels.map(c => [c.id, 'MOCK-CUST-' + c.id])), materials: Object.fromEntries(skus.map(s => [s.id, 'MOCK-MAT-' + s.id])) } };
    return d.erp;
}
const ERP_ACTIVE = ['Draft', 'Approved', 'Unknown result', 'Failed', 'Response received', 'Discrepancy'];
const erpFind = id => D.erp.tasks.find(t => t.id === id);
const erpLock = p => !!(p?.erpTask || p?.erpBackorder);
function erpSignature(o, p) {
    return JSON.stringify([o.id, o.c, o.s, p.id, p.qty, p.stage, p.exec || '', p.w, p.pushDate || '', p.stockVerified || false, p.stockRef || '', p.resourceId || '', p.block || '', p.sap || '', p.dn || '']);
}
function erpEvent(t, status, note) {
    t.status = status;
    t.events.push({ time: now(), status, note });
    audit('ERP · ' + status, t.id + ' · ' + note);
}
function erpMode(v) {
    if (!needDraft() || !['manual', 'mock'].includes(v))
        return;
    D.erp.mode = v;
    change('ERP mode', v);
}
function erpMapSave(f) {
    if (!needDraft())
        return;
    let v = Object.fromEntries(new FormData(f)), m = clone(D.erp.mapping);
    for (let k of ['salesOrg', 'distributionChannel', 'division', 'plant']) {
        if (!v[k]?.trim())
            return notify('Mapping is required', true);
        m[k] = v[k].trim();
    }
    for (let c of channels) {
        if (!v['c_' + c.id]?.trim())
            return notify('Customer mapping required', true);
        m.customers[c.id] = v['c_' + c.id].trim();
    }
    for (let s of skus) {
        if (!v['s_' + s.id]?.trim())
            return notify('Material mapping required', true);
        m.materials[s.id] = v['s_' + s.id].trim();
    }
    D.erp.mapping = m;
    change('ERP mappings', 'Demo organization and master cross-reference updated');
}
function erpEligible(o, p, op) {
    if (!p || erpLock(p))
        return false;
    if (op === 'createSalesOrder')
        return fxStatusManual(o, p) === 'Ready to Push' && !fxSO(o, p) && D.resources.find(r => r.id === p.resourceId)?.loc === 'FR';
    if (op === 'createOutboundDelivery')
        return p.stage === 'Confirmed' && p.exec === 'Pushed' && !!p.sap?.startsWith('MOCK-');
    if (op === 'postGoodsIssue')
        return p.stage === 'Confirmed' && p.exec === 'DN Created' && p.dn?.startsWith('MOCK-') && p.stockVerified && D.resources.find(r => r.id === p.resourceId)?.loc === 'FR';
    return false;
}
function erpQueue(oid, pid, op = 'createSalesOrder', quiet = false) {
    if (!needDraft() || D.erp.mode !== 'mock')
        return notify('Select Mock mode and live draft first', true);
    let [o, p] = fxFind(oid, pid);
    if (!erpEligible(o, p, op))
        return notify('Fragment is not eligible or already has an ERP task', true);
    let m = D.erp.mapping, id = 'ERP-' + String(++D.erp.seq).padStart(6, '0'), w = p.w, request = { operation: op, externalReference: id, customerPO: fxPO(o), fragmentId: p.id, customer: m.customers[o.c], material: m.materials[o.s], salesOrg: m.salesOrg, distributionChannel: m.distributionChannel, division: m.division, plant: m.plant, quantity: p.qty, unit: 'EA', requestedDeliveryDate: nDue(o, p), plannedDeliveryDate: p.etaDate || fxDate(w), salesOrder: p.sap || null, orderItem: p.sapItem || null, delivery: p.dn || null };
    let t = { id, oid, pid, op, request, signature: erpSignature(o, p), status: 'Draft', events: [], attempts: 0, plannedWeek: w };
    p.erpTask = id;
    D.erp.tasks.unshift(t);
    erpEvent(t, 'Draft', 'Local task created; no ERP call');
    if (!quiet) {
        closeDrawer();
        go('ERP Integration');
        notify('Mock task queued for review');
    }
    return t;
}
function erpValid(t) {
    let [o, p] = fxFind(t.oid, t.pid);
    return !!p && p.erpTask === t.id && erpSignature(o, p) === t.signature && D.resources.find(r => r.id === p.resourceId)?.loc === 'FR';
}
function erpApprove(id) {
    if (!needDraft())
        return;
    let t = erpFind(id);
    if (!t || t.status !== 'Draft' || !erpValid(t))
        return notify('Task or source changed; cancel draft and recreate', true);
    erpEvent(t, 'Approved', 'Explicit local demo approval');
    render();
}
// Adapter contract: submit(request, options) and lookup(externalReference). Idempotent local registry models an ERP-side correlation key.
function mockERP() {
    return createMockERPConnector(D.erp.remote);
}
function erpReceive(t, res) {
    t.response = clone(res);
    let diff = t.op === 'createSalesOrder' && (res.confirmedQuantity !== t.request.quantity || res.confirmedDeliveryDate !== t.request.plannedDeliveryDate);
    erpEvent(t, diff ? 'Discrepancy' : 'Response received', diff ? 'ATP quantity/date differs; review before applying' : 'Response available for reconciliation');
}
function erpSend(id, f) {
    if (!needDraft() || D.erp.mode !== 'mock')
        return notify('Mock mode required', true);
    let t = erpFind(id);
    if (!t || !['Approved', 'Failed'].includes(t.status) || !erpValid(t))
        return notify('Task not eligible; check source and approval', true);
    let v = Object.fromEntries(new FormData(f)), q = t.op === 'createSalesOrder' ? Number(v.confirmed) : t.request.quantity, date = t.op === 'createSalesOrder' ? v.date : t.request.plannedDeliveryDate;
    if (!Number.isInteger(q) || q < 0 || q > t.request.quantity || !nValidDate(date) || date < t.request.plannedDeliveryDate || !future.includes(nWeek(date)) || !['success', 'timeout', 'failed'].includes(v.outcome))
        return notify('Invalid mock response quantity or date', true);
    t.attempts++;
    let r = mockERP().submit(t.request, { confirmed: q, date, outcome: v.outcome });
    if (r.kind === 'response')
        erpReceive(t, r.data);
    else
        erpEvent(t, r.kind === 'failed' ? 'Failed' : 'Unknown result', r.message);
    render();
}
function erpLookup(id) {
    if (!needDraft())
        return;
    let t = erpFind(id);
    if (!t || t.status !== 'Unknown result')
        return;
    let r = mockERP().lookup(id);
    if (!r)
        return notify('No reference found. Keep blocked pending investigation.', true);
    erpReceive(t, r);
    render();
}
function erpCancel(id) {
    if (!needDraft())
        return;
    let t = erpFind(id);
    if (!t || !['Draft', 'Approved', 'Failed'].includes(t.status) || D.erp.remote[id])
        return notify('Posted or uncertain tasks cannot be cancelled locally', true);
    let [o, p] = fxFind(t.oid, t.pid);
    if (p?.erpTask === id)
        delete p.erpTask;
    erpEvent(t, 'Cancelled', 'No remote transaction; released local task lock');
    render();
}
function erpReconcile(id) {
    if (!needDraft())
        return;
    let t = erpFind(id);
    if (!t || !['Response received', 'Discrepancy'].includes(t.status) || !erpValid(t))
        return notify('Task or source changed. Do not apply; investigate.', true);
    let [o, p] = fxFind(t.oid, t.pid), r = t.response;
    if (!r || r.externalReference !== id || r.quantity !== p.qty)
        return notify('Response mismatch', true);
    if (t.op === 'createSalesOrder') {
        let n = r.confirmedQuantity, rem = p.qty - n, source = D.resources.find(x => x.id === p.resourceId), original = clone(p), w = nWeek(r.confirmedDeliveryDate);
        if (!source || !Number.isInteger(n) || n < 0 || n > p.qty || !future.includes(w))
            return notify('Cannot reconcile ATP response', true);
        if (rem) {
            source.qty += rem;
            let residual = n === 0 ? p : { ...original, id: fxId(), qty: rem };
            if (n > 0) {
                p.qty = n;
                o.parts.push(residual);
            }
            Object.assign(residual, { stage: 'Unconfirmed', exec: '', sap: r.salesOrder, sapItem: r.orderItem, sapSL: '', sl: 'Pending', stockVerified: false, stockRef: '', shortage: 'ERP_ATP_SHORTAGE', erpBackorder: true, w: original.req });
            for (let k of ['resourceId', 'capId', 'etaDate', 'pushDate', 'erpTask'])
                delete residual[k];
        }
        if (n > 0) {
            Object.assign(p, { exec: 'Pushed', sap: r.salesOrder, sapItem: r.orderItem, sapSL: r.scheduleLine, w, etaDate: r.confirmedDeliveryDate, shortage: w > p.req ? 'SUPPLY_DELAY' : '' });
            delete p.erpTask;
        }
        t.backorder = rem;
        t.releasedSource = rem ? source.id : null;
        D.stage = 'Draft';
        erpEvent(t, 'Reconciled', n + ' confirmed; ' + rem + ' SAP backorder held for follow-up; ' + rem + ' units released to unallocated source');
    }
    else if (t.op === 'createOutboundDelivery') {
        delete p.erpTask;
        p.dn = r.delivery;
        p.exec = 'DN Created';
        D.stage = 'Draft';
        erpEvent(t, 'Reconciled', 'Mock DN reference recorded');
    }
    else if (t.op === 'postGoodsIssue') {
        delete p.erpTask;
        p.materialDocument = r.materialDocument;
        D.network.moves.unshift({ id: 'MOV-' + fxId(), source: p.id, sku: o.s, from: 'FR', to: 'CUSTOMER', date: FX.date, qty: p.qty, ref: r.materialDocument });
        p.stage = 'In transit';
        p.exec = 'PGI';
        D.stage = 'Draft';
        erpEvent(t, 'Reconciled', 'Mock goods issue moved stock to customer transit');
    }
    render();
    notify('Mock response reconciled to live draft');
}
function fxStatus(o, p, date = FX.date) {
    if (p.erpBackorder)
        return 'ERP Backorder';
    if (p.erpTask)
        return 'ERP Task Pending';
    return fxStatusManual(o, p, date);
}
fxStatuses.push('ERP Task Pending', 'ERP Backorder');
function fxActionFor(o, p, status) {
    return erpLock(p) ? `<button class="small" onclick="fxDetail(${jsArg(o.id)},${jsArg(p.id)})">ERP details</button>` : fxActionForManual(o, p, status);
}
function fxDetail(oid, pid) {
    let o = view().orders.find(x => x.id === oid), p = o?.parts.find(x => x.id === pid);
    if (!p)
        return;
    if (erpLock(p)) {
        drawer('ERP · ' + esc(fxPO(o)) + ' / ' + esc(o.s), `<p>${fmt(p.qty)} units · ${esc(fxStatus(o, p))}</p><p>${p.erpBackorder ? 'Existing ERP SO ' + esc(p.sap) + ' / item ' + esc(p.sapItem || '') + '; ATP did not confirm these units. Held outside projected SI and excluded from new SO creation / allocation. Follow-up on the existing SO is not implemented.' : 'Task ' + esc(p.erpTask) + ' locks the fragment until reconciliation or safe cancellation.'}</p><button onclick="go('ERP Integration')">Open ERP Integration</button>`);
        return;
    }
    fxDetailManual(oid, pid);
    if (!editable() || D.erp.mode !== 'mock')
        return;
    let op = p.exec === 'Pushed' && p.sap?.startsWith('MOCK-') ? 'createOutboundDelivery' : p.exec === 'DN Created' && p.dn?.startsWith('MOCK-') ? 'postGoodsIssue' : null;
    if (op) {
        let el = document.querySelector('#overlay .drawer');
        if (el)
            el.insertAdjacentHTML('beforeend', `<div class="panelbody"><button class="primary" onclick="erpQueue(${jsArg(oid)},${jsArg(pid)},'${op}')">Queue mock ${op === 'createOutboundDelivery' ? 'DN' : 'PGI'}</button><p class="muted">Manual evidence entry remains available for non-mock references only.</p></div>`);
    }
}
function fxPushOne(oid, pid) {
    let [o, p] = fxFind(oid, pid);
    if (erpLock(p))
        return notify('ERP fragment locked', true);
    if (D.erp.mode === 'mock')
        return erpQueue(oid, pid);
    return fxPushOneManual(oid, pid);
}
function fxBatchPush() {
    if (D.erp.mode !== 'mock')
        return fxBatchPushManual();
    if (!needDraft())
        return;
    let rows = fxRows(D).filter(x => FX.selected.includes(x.p.id));
    if (!rows.length || rows.length !== FX.selected.length || rows.some(({ o, p }) => !erpEligible(o, p, 'createSalesOrder')))
        return notify('Select eligible ready fragments', true);
    if (!uiConfirm('Queue ' + rows.length + ' local mock tasks for review?'))
        return;
    for (let { o, p } of rows)
        erpQueue(o.id, p.id, 'createSalesOrder', true);
    FX.selected = [];
    go('ERP Integration');
}
function fxDN(oid, pid, f) {
    let [o, p] = fxFind(oid, pid);
    if (erpLock(p) || p?.sap?.startsWith('MOCK-'))
        return notify('Use mock DN task for mock SO; locked lines cannot be modified', true);
    return fxDNManual(oid, pid, f);
}
function fxPGI(oid, pid, f) {
    let [o, p] = fxFind(oid, pid);
    if (erpLock(p) || p?.dn?.startsWith('MOCK-'))
        return notify('Use mock PGI task for mock DN; locked lines cannot be modified', true);
    return fxPGIManual(oid, pid, f);
}
// Backorders remain in PO demand; only filter their candidate rows out of automatic allocation.
function erpPage(d) {
    let e = erpInit(D), tasks = e.tasks, live = editable(), field = (label, name, val) => `<div class="field"><label>${label}</label><input name="${name}" value="${esc(val)}" maxlength="80" required></div>`, btn = (text, action) => `<button class="small" ${live ? '' : 'disabled'} onclick="${action}">${text}</button>`;
    return head('ERP Integration Center', 'Manual / Mock adapter · transaction queue · ATP reconciliation', `<button onclick="go('Order Tracker')">Order fulfillment</button><button onclick="download('ERP_tasks.json',JSON.stringify(D.erp.tasks,null,2),'application/json')">Export task log</button>`) + `<div class="banner">Local synthetic workspace only. This console always shows the live task log. Live SAP is deliberately disabled. Trading scenarios cannot submit transactions; switch to Live draft to operate. ERP tasks require explicit approval, dispatch and reconciliation.</div><div class="cards">${kpi('Open tasks', fmt(tasks.filter(t => ERP_ACTIVE.includes(t.status)).length))}${kpi('Unknown results', fmt(tasks.filter(t => t.status === 'Unknown result').length))}${kpi('ATP differences', fmt(tasks.filter(t => t.status === 'Discrepancy').length))}${kpi('Reconciled', fmt(tasks.filter(t => t.status === 'Reconciled').length))}</div>` + panel('Connection profile', `<div class="panelbody"><div class="actions"><button ${!live ? 'disabled' : ''} class="${e.mode === 'manual' ? 'primary' : ''}" onclick="erpMode('manual')">Manual</button><button ${!live ? 'disabled' : ''} class="${e.mode === 'mock' ? 'primary' : ''}" onclick="erpMode('mock')">Mock SAP</button><button disabled>Live SAP · not configured</button><button onclick="notify(mockERP().testConnection().message)">Test mock adapter</button></div><p>Manual = record existing ERP references. Mock = queue a synthetic SO from a ready fragment, then DN / PGI. No network calls. Actual POD remains manually recorded. Existing tasks remain locked when switching modes.</p></div>`) + panel('Execution queue', tasks.length ? table(['Task / external reference', 'Operation', 'PO / fragment', 'Qty', 'State', 'Attempts', 'Action'], tasks.map(t => [esc(t.id), esc(t.op), esc(t.oid) + '<br>' + esc(t.pid), fmt(t.request.quantity), pill(t.status, ['Discrepancy', 'Unknown result', 'Failed'].includes(t.status) ? 'warn' : t.status === 'Reconciled' ? 'ok' : 'blue'), fmt(t.attempts), `<button class="small" onclick="erpTaskDetail(${jsArg(t.id)})">Review / details</button>`])) : '<div class="panelbody muted">No tasks. Choose Mock SAP, then open a Ready to Push order fragment and record push.</div>') + panel('ERP capability contract', table(['Operation', 'Direction', 'Prototype'], [['getProducts / getCustomers', 'ERP → GTM', 'Cross-reference configuration only'], ['getInventory', 'ERP → GTM', 'Existing stock intake; live sync reserved'], ['createSalesOrder / getScheduleLines', 'GTM ↔ ERP', 'Local mock SO and ATP response'], ['createOutboundDelivery / postGoodsIssue', 'GTM ↔ ERP', 'Local mock on mock document chain'], ['getDeliveryStatus / getBillingDocuments', 'ERP → GTM', 'Reserved; manual records only'], ['createStockTransfer / settleRebate', 'GTM ↔ ERP', 'Reserved; no live transaction']])) + panel('Organization and master-data mapping', `<div class="panelbody"><form onsubmit="event.preventDefault();erpMapSave(this)"><div class="formgrid">${field('Sales organization', 'salesOrg', e.mapping.salesOrg)}${field('Distribution channel', 'distributionChannel', e.mapping.distributionChannel)}${field('Division', 'division', e.mapping.division)}${field('Plant', 'plant', e.mapping.plant)}${channels.map(c => field(c.name + ' · ERP sold-to', 'c_' + c.id, e.mapping.customers[c.id])).join('')}${skus.map(s => field(s.id + ' · ERP material', 's_' + s.id, e.mapping.materials[s.id])).join('')}</div><p><button class="primary" ${!live ? 'disabled' : ''}>Save mock mapping</button></p></form><p class="muted">Mappings are frozen in each queued request. Do not enter real organization codes, account credentials or customer data in this public demo.</p></div>`);
}
function erpTaskDetail(id) {
    let t = erpFind(id);
    if (!t)
        return;
    let live = editable(), status = t.status, r = t.response, controls = '';
    if (live) {
        if (status === 'Draft')
            controls += `<button class="primary" onclick="erpApprove(${jsArg(id)});erpTaskDetail(${jsArg(id)})">Approve local task</button> `;
        if (['Draft', 'Approved', 'Failed'].includes(status))
            controls += `<button onclick="erpCancel(${jsArg(id)});erpTaskDetail(${jsArg(id)})">Cancel unposted task</button>`;
        if (['Approved', 'Failed'].includes(status))
            controls += `<form onsubmit="event.preventDefault();erpSend(${jsArg(id)},this);erpTaskDetail(${jsArg(id)})"><div class="formgrid"><div class="field"><label>Mock outcome</label><select name="outcome"><option value="success">Success</option><option value="failed">Rejected before posting</option><option value="timeout">Timeout after posting</option></select></div>${t.op === 'createSalesOrder' ? `<div class="field"><label>ATP confirmed quantity</label><input name="confirmed" type="number" min="0" max="${t.request.quantity}" value="${t.request.quantity}" required></div><div class="field"><label>Confirmed delivery date</label><input name="date" type="date" min="${t.request.plannedDeliveryDate}" value="${t.request.plannedDeliveryDate}" required></div>` : ''}</div><p><button class="primary">${status === 'Failed' ? 'Retry same reference' : 'Submit to mock ERP'}</button></p></form>`;
        if (status === 'Unknown result')
            controls += `<p>Do not retry creation. Look up the original external reference.</p><button class="primary" onclick="erpLookup(${jsArg(id)});erpTaskDetail(${jsArg(id)})">Query original reference</button>`;
        if (['Response received', 'Discrepancy'].includes(status))
            controls += `<p>Apply the mock response to the live draft. Any unconfirmed balance is retained under the existing SO, held for follow-up, and excluded from projected SI. Released stock becomes unallocated.</p><button class="primary" onclick="erpReconcile(${jsArg(id)});erpTaskDetail(${jsArg(id)})">Reconcile response</button>`;
    }
    drawer(t.id + ' · ' + t.op, `<p>${esc(status)} · ${fmt(t.request.quantity)} units · ${esc(t.oid)}</p>${panel('Frozen request', `<pre style="white-space:pre-wrap;overflow-wrap:anywhere;padding:12px">${esc(JSON.stringify(t.request, null, 2))}</pre>`)}${r ? panel('Mock ERP response', `<pre style="white-space:pre-wrap;overflow-wrap:anywhere;padding:12px">${esc(JSON.stringify(r, null, 2))}</pre>`) : ''}<div class="panelbody">${controls}</div>${panel('Audit history', table(['Time', 'State', 'Note'], t.events.map(e => [esc(e.time), esc(e.status), esc(e.note)])))}`);
}
