/* Deterministic allocation engine. Caller supplies planning scope and business helpers. */
function createAllocationEngine({ channels, erpLock, nDue, nEarliest }) {
    function computeAllocation(d, scope, selection) {
        let avail = Object.fromEntries(d.resources.map(r => [r.id, r.qty])), al = Object.fromEntries(d.alloc.map(a => [a.r + '|' + a.c, a.qty])), orders = d.orders.flatMap((o, i) => o.parts.filter(p => p.stage === 'Unconfirmed' && !erpLock(p) && (scope === 'all' || o.id === scope) && (selection.c === 'all' || o.c === selection.c) && (selection.s === 'all' || o.s === selection.s)).map(p => ({ o, p, i }))), rule = d.network.rule;
        orders.sort((a, b) => {
            let due = nDue(a.o, a.p).localeCompare(nDue(b.o, b.p)), pri = d.network.priority[a.o.c] - d.network.priority[b.o.c];
            return rule === 'fifo' ? a.i - b.i || due : rule === 'priority' ? pri || due || a.i - b.i : due || pri || a.i - b.i;
        });
        let rows = [];
        for (let { o, p } of orders) {
            let remain = p.qty, due = nDue(o, p), src = d.resources.filter(r => r.s === o.s && r.w >= 0 && r.w < 26).sort((a, b) => nEarliest(d, a).localeCompare(nEarliest(d, b)) || a.id.localeCompare(b.id));
            for (let r of src) {
                if (!remain)
                    break;
                let eta = nEarliest(d, r);
                if (!d.network.allowLate && eta > due)
                    continue;
                let ak = r.id + '|' + o.c, own = al[ak] || 0, free = avail[r.id] - channels.reduce((t, c) => t + (al[r.id + '|' + c.id] || 0), 0), q = Math.min(remain, avail[r.id], own + (d.network.free ? Math.max(0, free) : 0));
                if (q <= 0)
                    continue;
                let used = Math.min(q, own);
                al[ak] = own - used;
                avail[r.id] -= q;
                remain -= q;
                rows.push({ oid: o.id, pid: p.id, r: r.id, c: o.c, s: o.s, q, used, eta, w: r.w, due, late: eta > due });
            }
            if (remain)
                rows.push({ oid: o.id, pid: p.id, c: o.c, s: o.s, q: remain, due, unmatched: true });
        }
        return rows;
    }
    return computeAllocation;
}
if (typeof module !== 'undefined' && module.exports)
    module.exports = { createAllocationEngine };
