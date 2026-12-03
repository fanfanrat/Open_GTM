# Changelog

## v0.5.0 — Inventory, allocation and commercial planning

- Added a multi-location inventory control tower, source lots, stock intake validation and movement history.
- Linked physical stock, confirmed capacity, transfers and order fragments through shared source IDs.
- Added route-specific lead times and deterministic allocation previews with configurable due-date, FIFO and channel priorities; confirmation creates planned schedule lines without duplicating residual supply.
- Restricted physical stock verification to France warehouse sources; PGI and POD update the inventory position.
- Added EAN-13 validation, channel-scoped customer SKU dictionary and effective-dated landed costs.
- Added 2026/2027 weekly price and promotion calendars linked to rolling PSI and estimated SMR gross margin.
- Frozen plan snapshots include route, inventory and commercial assumptions.
- Prototype limitations: synthetic fixed calendar, whole-lot transfers only, no WMS/ERP integration, no automatic promotion demand uplift, no warehouse closing-balance forecast, no automatic old-browser-state migration. Route durations and costs are illustrative.

## v0.4.2 — Customer PO import

- Added a Customer PO intake tab to Data Hub for local PDF text extraction and pasted text.
- Review PO reference, channel, SKU mapping, quantities, requested delivery dates and optional prices before commit.
- Block duplicate PO/SKU combinations, invalid dates or quantities and mismatched extracted totals.
- Create unmatched PO/SKU records only; no ERP SO or supply allocation is created.
- Keep extracted text and reviewed rows in the local import history.
- Text-layer reader supports a limited set of PDF formats; scanned or complex PDFs require manual entry. No OCR or external AI service is included.

## v0.3 — Capacity planning
- Monthly M+1/M+2/M+3 supply requests and snapshots.
- Weekly capacity feedback with configurable capacity-to-SI lead time.
- Monthly shortage view, capacity import and planned delivery-to-order matching.
- Q1 2027 SI outlook.

## v0.2 — Spreadsheet integration and BP
- Data Hub: three supported spreadsheet layouts, mapping, validation, templates and import history.
- Annual BP: monthly SI/SO targets, actuals, latest estimates and gaps.

## v0.1 — Initial prototype
- Order tracker, supply allocation, demand planning, PSI, S&OP, planning accuracy, SMR and exceptions.

## Publication preparation (unreleased)
- Package current v0.3 HTML without changing its calculation logic.
- Add documentation, contribution guidance, screenshots and example inputs.
- License and public release pending maintainer review.
