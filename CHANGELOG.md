# Changelog

## v0.4.1 — PO/SKU tree and post-push SO recording

- Group fulfillment by customer PO and SKU, with expandable planned schedule lines and unmatched balances.
- Allow supply matching and stock verification before a SAP sales order exists.
- Record the SO only after push, on the corresponding fulfillment fragment; record ERP SL if available.
- Preserve quantity conservation and PSI linkage through partial fulfillment and POD.
- Tested all 13 main modules and post-push SO/DN/PGI/POD transitions in Chromium.

## v0.4.0 — Order fulfillment prototype

- Added PO intake and pending SO queues.
- Added supply matching and schedule confirmation at quantity-fragment level.
- Distinguished planned supply from manually verified warehouse stock.
- Added daily push list, DN, PGI, ETA and POD recording.
- Added shortage escalation and fulfillment event history.
- Preserved the existing PSI, capacity, BP and data import workflows.

Tested in Chromium: all 13 main modules load; SO recording does not duplicate demand; supply matching preserves projected SI and PO quantities; POD shifts expected SI to actual SI; blocked orders and future capacity cannot be pushed or verified as current stock.

Limitations: synthetic fixed W49 calendar; manual ERP evidence; browser storage only; no physical warehouse ledger, production permissions, cancellation workflow, or automatic SAP writeback. Imported actual SI remains authoritative over recorded POD. No license selected yet.

## v0.3.0

Monthly supply requests, regional capacity feedback, lead time mapping, and supply gaps.

## v0.2.0

Spreadsheet mapping and monthly BP management.

## v0.1.0

Initial PSI, demand, supply allocation, fulfillment and S&OP prototype.
