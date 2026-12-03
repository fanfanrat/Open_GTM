# Architecture and extension contract — v0.8

## Dependency direction

UI feature handlers → application queries / command boundaries → calculation engines → explicit input state and helpers. The ERP adapter is injected separately. `build.py` produces a single-file HTML from the manifest, not from separately maintained business logic. Core modules can be required by Node without a DOM. UI files retain a shared lexical scope because existing inline UI handlers expect global function names; further module isolation is a planned stage.

## Stable local query surface

```js
GTMOS.getMarket()
GTMOS.getPSI({channel:'A', sku:'X1', version:'draft'})
GTMOS.getTradeFund('2026-12')
GTMOS.getLifecycle('X', 'all', 'all')
GTMOS.simulateTrading({month:'2026-12', actions:[{
  c:'A', s:'X1', w:0, label:'Test campaign', retail:459,
  uplift:20, conversion:100, rebate:8, siRebate:0, fee:0, basis:'increment'
}]})
```

The return values are detached copies. Simulation uses draft inputs, validates supported action values, and does not approve or reserve money. `w` is the current fixed demo's relative week index, not an ISO week number. The tool layer must bind to actual user context and explicitly specify the business version. Exposing these functions to a model later requires a server-side policy boundary; freezing a browser facade does not secure its underlying globals.

## Mutation boundaries

- `initializeState()` calls feature initializers once in a documented order; `bootstrap()` handles the first render and persistence. Reset clears transient UI workspaces before rendering.
- `commitDraft()` clones the current state, applies a candidate mutation, checks key structural and quantity invariants, and commits only if valid. Automatic allocation and trading approval use this path. This is in-memory validation/rollback, not a durable ACID transaction; other mutation handlers still use the legacy draft path.
- `needDraft()` guards plan writes; newly created published snapshots include actual history, opening and imported actual assumptions. Historical V1 / old publications may use missing-data fallback. Some operations/metadata views remain live by design.
- `tdSim` receives budget month explicitly. It reads a fixed baseline fund, never funds itself using predicted incremental revenue. The candidate state is detached. Approval verifies the baseline fingerprint and records commitments once.
- Allocation only uses eligible residual inventory and channel allocation; the ERP lock/backorder exclusion is a direct condition, not a monkey patch.
- ERP mock registry is injected; repeated references recover original mock results, reference conflicts reject, unknown outcomes are looked up. It is not production exactly-once behavior.

## Data migration and security

v0.8 uses its own local storage key. If that key is absent, it attempts to read v0.7 in the same origin; the old key is not overwritten. If loading fails, use synthetic session data with a visible warning; do not overwrite saved data without explicit reset. Validation checks the supported plan grid, order quantity conservation, unique IDs, resource quantities and allocated residual supply bounds; it does not constitute a full schema validator. Large snapshots still need a durable data layer in later versions.

HTML escaping and JS-argument encoding are distinct. `esc` handles HTML text/attribute characters; `jsArg` encodes selected dynamic arguments as JSON strings then escapes HTML. CSV text starting with formula-like characters is prefixed with an apostrophe unless it is a plain signed number. External data still needs full trust-boundary review, context-aware rendering, CSP and server-side authorization before real use.

## Extend the code

1. Add pure business behavior in `src/core/` with explicit dependencies and a standalone test; avoid access to `D`, DOM, `filter`, browser storage, or time unless provided explicitly.
2. Add UI handlers in a feature file. Use explicit commands and `needDraft` / `commitDraft` rather than function reassignment.
3. Register modules in `src/manifest.json`; add navigation in `config.js` and page mapping in `bootstrap.js` where applicable.
4. Extend state initialization/version snapshot contracts and tests. Preserve quantity conservation, independent plan versions and mock ERP transaction rules.
5. Build and run core and browser tests. Do not edit the generated index manually.

## Next stages

Complete feature-level ES-module isolation and explicit repository/command interfaces; migrate all writes to transactions; replace remaining inline handlers/native confirms with a component/event system; full schemas, market-aware IDs and reporting currencies; database, authorization, server-side ERP adapters and durable outbox. Only then add production AI tool calls and generative UI. Do not send customer secrets or real ERP data to this public prototype.
