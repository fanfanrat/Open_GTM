# Business rules — v0.3 prototype notes

This document summarizes the intended semantics; it is not a certification of the implementation. For the initial detailed design see [PRD v0.1](PRD-v0.1-zh.md).

## Planning grain
Country / channel / SKU / ISO week / plan version. Historical facts and future forecast are distinct. Country metrics aggregate mutually exclusive channels; supply held at country level is not channel inventory. The initial visible PSI horizon is 17 weeks; the supply planning model has a longer underlying horizon.

## PSI and demand
- SI (sell-in): operational delivery to channel in this demo, not necessarily revenue recognition.
- SO (sell-out): retail consumer sales; distinguish from SAP sales order.
- ST: channel transfer or downstream sell-through, subject to agreed company definition; do not blindly add it to SO.
- Requested SI is unconstrained demand; projected SI is the expected supply-constrained receipt. M+3 requests use the former.
- Forecast consumption: effective demand = max(SI forecast, formal orders + probability-weighted unconverted intentions). Do not consume SO forecast with PO quantities.
- Closing inventory concept: opening inventory + receipts - outbound flows + adjustments, with the outbound flow chosen according to inventory ownership. Avoid double-counting ST and SO. DOS is coverage based on future sales, not an arithmetic average of channel DOS.

## Capacity and delivery
- Default expected SI week = capacity week + 3 weeks. Lead time is adjustable in the demo; an already confirmed PO ETA does not automatically move.
- Monthly requests reference the weekly PSI; regional feedback creates supply in the expected SI week.
- A planned schedule line matched to an actual PO must release the matched planned quantity. The same units cannot be counted at both stages. Formal SAP schedule lines remain independent records.
- The demo uses a simplified priority order for reducing unlocked allocations. Weekly shortages are not automatically carried into later weeks. Production needs explicit backlog and available-supply carryover rules.
- Report gross shortages at SKU level separately from net gaps; different SKUs cannot offset one another without an explicit substitution rule.

## Business plan
BP = target; Actual = realized SI/SO; Latest Estimate = actuals + forecast for remaining periods. Achievement = actual / BP; outlook = latest estimate / BP. Zero targets require an undefined ratio rather than division by zero. The demo uses ISO Thursday for monthly allocation and separate synthetic historical baselines. Do not use the demo as financial reporting software.

## Data ingestion
Upload or paste → structure/field/SKU mapping → preview → validate → commit. Preserve original source and import batch. Missing columns must not erase unrelated values. Historical revisions and published forecast snapshots must remain distinguishable. Rule-based recognition supports only known layouts; user review is required. Server-side access control, transactional rollback and rigorous lineage remain future work.
