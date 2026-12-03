# ERP integration (v0.7)

GTM OS is the planning and coordination layer. The ERP remains the system of record for transactional documents, inventory postings and accounting. This browser prototype uses a local mock only.

## Run the demo

1. Open `index.html` in a modern browser.
2. In ERP Integration, choose Mock SAP and review the sample mapping.
3. In Order Tracker, expand PO-DEMO-008 and open its ready-to-push fragment.
4. Queue the mock push, approve the task, submit it, then reconcile the response.
5. Try 80 confirmed units against 100 requested, or simulate a lost response and query the original external reference.
6. Queue mock DN and goods issue on the confirmed fragment. POD remains a local manual evidence entry.

Manual mode remains the default. Published plan versions and trading scenarios cannot submit ERP tasks. Mock documents use a MOCK- prefix.

## Adapter contract

The current synchronous local adapter exposes `submit(request, options)`, `lookup(externalReference)` and `testConnection()`. Supported operations are createSalesOrder, createOutboundDelivery and postGoodsIssue. A production adapter must implement equivalent asynchronous server-side operations and use the actual APIs available in the customer's SAP environment.

Request: operation, externalReference, customerPO, fragmentId, customer, material, salesOrg, distributionChannel, division, plant, quantity, unit, requestedDeliveryDate, plannedDeliveryDate, salesOrder, orderItem, delivery.

Response: externalReference, operation, quantity, confirmedQuantity, confirmedDeliveryDate, salesOrder, orderItem, scheduleLine, delivery, materialDocument.

These are GTM-side fields, not literal SAP API property names. Mapping, units, partner roles, document types, price determination, organizational scope and ERP configuration must be validated in the target system.

## Execution and reconciliation

Draft → Approved → Response received / Discrepancy → Reconciled. A rejected request can be retried under the same reference; an unknown outcome is looked up first and cannot be blindly retried. Cancellation is only supported for unposted tasks. The queued request freezes mapping and the local fragment signature. The fragment is locked until reconciliation or safe cancellation.

On partial confirmation, the mock reconciliation splits the order quantity. The confirmed fragment receives the mock SO and confirmed delivery date; the unconfirmed balance stays associated with the existing SO, does not contribute to projected SI, and cannot be matched or pushed again. The corresponding source quantity is released to the unallocated pool; total physical stock is conserved. Reconfirming an existing ERP backorder is a future operation. Real ERP reservation and release rules must be verified before enabling that behavior.

The mock DN and PGI steps update the existing order and inventory model. A material document is not a shipment or HAWB reference. POD continues to be manually recorded in the demo; an imported SI actual takes precedence under the existing data rules.

## Production integration boundary

- Keep credentials, authentication, authorization, HTTP and API routing on a server. Never include secrets or live customer data in a public HTML file.
- Add a persistent transactional outbox, unique external reference, server-side concurrency control, durable idempotency, lookup and reconciliation. The local mock registry is not a guarantee of production exactly-once behavior.
- Validate sales order creation and ATP/schedule line reads, delivery creation, goods issue and their reversals in a sandbox before authorizing writes.
- Reserve inbound adapters for product/customer master data, inventory, delivery status, billing, cost and rebate settlement; these are not live integrations in v0.7.
- Support ECC / S/4HANA through version-specific adapters or approved enterprise middleware. API availability depends on the system configuration.
- Keep simulations isolated from transaction execution. Approval of a planning scenario only changes the draft, never creates a real ERP document.

Official SAP API catalog: https://api.sap.com/

## Limitations

Synthetic data, fixed demo calendar, browser-local state, no real SAP connection, no production identity or role permissions, no backorder reconfirmation, no inbound synchronization, no transactional database. Use fictional data only.