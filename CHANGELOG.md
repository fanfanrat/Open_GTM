# Changelog

## v0.8.0 — Bilingual interface update

- Add English / Simplified Chinese switching across the existing 19 business pages with a separately persisted language preference.
- Introduce standalone Chinese UI resources, reversible display-only translation, and explicit rendering hooks for page, drawer, toast and confirmation dialogs.
- Keep business state, calculation engines, option values, ERP identifiers and canonical import/export fields unchanged. Untranslated dynamic messages fall back to English.
- Local verification: 7 core tests, 40 existing browser checks and 27 localization checks passed. Add localization regression to CI. See [localization notes](docs/LOCALIZATION.md).

## v0.8.0 — Architecture Foundation

- Retains all 19 v0.7 business pages; extracts independent metrics, allocation, trading and mock ERP engines and organizes feature source files with deterministic single-HTML build.
- Replaces dynamic function reassignment with explicit dependencies and a single bootstrap path; introduces guarded candidate-state commits for batch allocation and trading approval.
- Adds detached read-only GTMOS queries and scenario simulation, stronger snapshot isolation, non-destructive same-origin v0.7 storage migration, data validation and targeted escaping/CSV hardening.
- Adds Node unit tests, Chromium browser regression, frozen v0.7 reference HTML, architecture documentation and CI configuration. Locally verified 7 unit tests and 40 browser checks; hosted CI not yet verified.
- Limits: incremental refactor, shared legacy UI scope, incomplete transaction coverage and security audit, no live ERP, multi-market support, real authorization or AI.

## v0.7.0 — ERP integration ready

- Includes v0.6 product lifecycle cockpit, lifecycle targets, category trade fund, PSI-linked trading scenarios and post-promotion review.
- Added ERP Integration Center, manual/mock modes, organization and material/customer mapping, local task queue and request/response audit.
- Mock sales-order creation, ATP reconciliation, outbound delivery and goods issue; explicit approval and reconciliation are required.
- Unknown outcomes must be queried by the original reference rather than blindly retried. Partial ATP confirmation retains the balance on the existing mock SO, releases its source quantity to unallocated stock and excludes it from projected SI and automatic matching.
- Trading simulations cannot submit ERP transactions. Real SAP, credentials, server-side security, inbound sync, persistent transaction outbox and backorder reconfirmation remain future work.
- Tested all 19 pages in Chromium and a 100-unit request with 80 units confirmed, lost response lookup, safe retry after rejection, DN, PGI and POD. Synthetic data only.

## v0.6.0 — Product lifecycle and trading preview

- Product lifecycle cockpit and weekly trading sheet, separate lifecycle BP, shared category fund, trading scenario simulation, approval into draft PSI and post-promotion review.
- Country-to-product drill-down and independent simulation snapshots. Limited candidate enumeration and single-month simulation; no AI or real financial integration.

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
