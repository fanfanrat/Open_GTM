# GTM OS

A browser-based planning tool for go-to-market and supply operations teams.

[中文说明](README.zh-CN.md) · [Business rules](docs/BUSINESS_LOGIC.md) · [Roadmap](ROADMAP.md)

## Why I started this

I started my career tracking orders and deliveries. Later, I moved into supply requests, channel demand planning and country-level planning. The tools changed surprisingly little: most of the day-to-day work still happened in Excel.

A KAM updates a sales tracker, a planner consolidates the PSI, another team sends a capacity plan, and someone checks whether the country is still on track to meet its monthly target. All of these files describe the same business, but they rarely talk to one another.

GTM OS is my attempt to connect those workflows in a single tool. It is not intended to replace SAP or any other ERP. Orders, inventory transactions and financial records should remain in the systems that own them. The work around those records — forecasts, supply requests, allocation and follow-up — is what this project focuses on.

## Try it

Download the repository and open `index.html` in Chrome or Edge. No server, account or installation is required. The demo comes with fictional products, channels and orders. Changes are saved in browser storage when available.

Use the language selector at the top right to switch between **English** and **简体中文** without resetting the workspace. The language preference is stored separately from business data. See [interface localization](docs/LOCALIZATION.md).

**Please use synthetic data only.** This is a prototype, not a secure enterprise environment.

![Supply planning workspace](screenshots/supply-planning.png)

## What is in the current prototype (v0.8.0)

| Area | Workflow |
| --- | --- |
| Country overview / Annual BP | Monthly sell-in and sell-out against business plan; latest estimate and gaps |
| Data Hub | Paste or upload spreadsheets, map columns and SKUs, review changes, then import |
| Demand & PSI | Rolling 17-week channel plans, inventory, DOS, order intentions and forecasts |
| Supply planning | M+3 requests, weekly capacity feedback, configurable lead time and monthly shortages |
| Supply allocation / Orders | Allocate supply, track PO, schedule lines, deliveries and shipment status |
| Product lifecycle / Trading Desk | Lifecycle BP, shared category trade fund, scenario simulation, draft PSI approval and post-promotion review |
| Inventory / Commercial | Source inventory, allocation, product and customer-SKU mappings, weekly price and cost assumptions |
| ERP Integration | Manual and local mock SO, ATP reconciliation, DN and goods issue, approval queue and audit |
| S&OP / Accuracy / SMR | Weekly plan snapshots, forecast comparison, sales reporting and exceptions |

See the [business rules](docs/BUSINESS_LOGIC.md) for definitions and assumptions. The [original PRD](docs/PRD-v0.1-zh.md) is a design document, not a list of implemented features; [later changes](CHANGELOG.md) are recorded separately.

## Try the ERP mock

Select **ERP Integration → Mock SAP**, then open the ready-to-push fragment in `PO-DEMO-008` in Order Tracker. Queue, approve, submit and reconcile a mock transaction. You can simulate partial ATP confirmation or a lost response. The prototype never connects to SAP. See [ERP integration notes](docs/ERP_INTEGRATION.md).

## Current limitations

The application is a single HTML file with JavaScript and browser storage. There is no backend, real authentication, concurrent editing, transactional database or live ERP integration. ERP tasks and documents are simulated locally; production authentication, durable idempotency, inbound sync and backorder reconfirmation are not implemented. Spreadsheet recognition is rule-based and supports a limited set of layouts. The planning calendar and data are fixed demo examples (December 2026 and Q1 2027). Weekly-to-monthly aggregation uses the ISO week's Thursday; production deployments need a business calendar and proper date-level actuals. Capacity shortfalls, order matching and revenue estimates are simplified.

## Architecture Foundation — v0.8.0

All 19 business pages are retained. The modular sources in `src/` now build the zero-runtime-dependency HTML. Four independent core modules cover metrics/PSI, allocation, trading and the ERP mock. The local read-only `GTMOS` facade supports queries and detached simulations. Batch allocation and trading approval use guarded candidate-state commits; other legacy writes remain to be migrated. The UI still shares a classic script scope; this is not a full security or backend refactor.

```sh
python3 build.py
node --test tests/core.test.cjs
python -m pip install playwright
python -m playwright install chromium
python tests/browser_regression.py
```

The browser regression uses the frozen v0.7 HTML under `tests/fixtures/` to compare actual calculation results; the local source package also supports a JSON baseline fixture. See [Architecture](docs/ARCHITECTURE.md) and [local verification results](tests/TEST_RESULTS.txt). The 7 unit tests and 40 browser checks passed locally. The CI configuration is included but remote results must be checked separately. For local storage migration, back up v0.7 data first; the old key is preserved where available on the same origin.

## Feedback and contributions

Feedback from planners, KAMs, fulfillment teams and developers is equally welcome. If a business rule looks wrong, an example with fictional numbers is often more useful than a feature request. Please do not share employer-owned spreadsheets, customer data or internal system documentation.

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

The source is publicly visible. A formal license has not yet been selected; public availability does not itself grant an open-source license.
