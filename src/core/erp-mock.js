/* Local deterministic adapter. Inject registry; never contacts an ERP. */
function createMockERPConnector(registry) {
    const clone = x => JSON.parse(JSON.stringify(x));
    return Object.freeze({ submit(request, options = {}) {
            if (!request || typeof request.externalReference !== 'string' || !/^ERP-[A-Za-z0-9._-]+$/.test(request.externalReference) || !['createSalesOrder', 'createOutboundDelivery', 'postGoodsIssue'].includes(request.operation) || !Number.isInteger(request.quantity) || request.quantity <= 0)
                return { kind: 'failed', message: 'Invalid local ERP request' };
            let old = Object.hasOwn(registry, request.externalReference) ? registry[request.externalReference] : null;
            if (old) {
                if (old.operation !== request.operation || old.quantity !== request.quantity)
                    return { kind: 'failed', message: 'Reference conflict; investigate original request' };
                return { kind: 'response', data: clone(old) };
            }
            if (options.outcome === 'failed')
                return { kind: 'failed', message: 'Mock validation rejection before posting' };
            let q = request.quantity, confirmed = request.operation === 'createSalesOrder' ? options.confirmed : q;
            if (!Number.isInteger(confirmed) || confirmed < 0 || confirmed > q)
                return { kind: 'failed', message: 'Invalid confirmed quantity' };
            let seq = request.externalReference.replace('ERP-', ''), data = { externalReference: request.externalReference, operation: request.operation, quantity: q, confirmedQuantity: confirmed, confirmedDeliveryDate: options.date || request.plannedDeliveryDate, salesOrder: request.operation === 'createSalesOrder' ? 'MOCK-SO-' + seq : request.salesOrder, orderItem: request.orderItem || '000010', scheduleLine: '0001', delivery: request.operation === 'createOutboundDelivery' ? 'MOCK-DN-' + seq : request.delivery, materialDocument: request.operation === 'postGoodsIssue' ? 'MOCK-PGI-' + seq : null };
            registry[request.externalReference] = clone(data);
            return options.outcome === 'timeout' ? { kind: 'unknown', message: 'Mock response lost after posting' } : { kind: 'response', data };
        }, lookup(id) {
            return Object.hasOwn(registry, id) ? clone(registry[id]) : null;
        }, testConnection() {
            return { ok: true, mode: 'mock', message: 'Local mock only; no SAP endpoint contacted' };
        } });
}
if (typeof module !== 'undefined' && module.exports)
    module.exports = { createMockERPConnector };
