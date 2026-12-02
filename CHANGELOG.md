# Changelog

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
