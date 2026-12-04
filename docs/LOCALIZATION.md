# Interface localization / 界面语言

Select **English** or **简体中文** at the top right of the application. The selected language is stored separately from business state (`gtmos-ui-language`). The default remains English; switching languages preserves the current view, selections, text input and stored planning data. There is still one generated `index.html`.

## Implementation

- `src/app/i18n-zh.js`: Simplified Chinese display dictionary, keyed by the original English UI labels.
- `src/app/i18n.js`: display-only translator, narrowly defined dynamic-label formatters, and text-node/attribute rendering. The original text is retained in a WeakMap for reversible toggles. Values of options are preserved before changing their text; handlers, form values, state and exported records are not translated.
- `src/manifest.json` loads the language resources before the application. The main render, drawer and toast paths invoke localization explicitly. Confirm dialogs are translated at their call sites.
- `tests/i18n_regression.py`: Chinese page headings, preference, round-trip switching, input and option values, unchanged state/PSI, trading parity and mock ERP push. Run after building with `python tests/i18n_regression.py` (Playwright/Chromium required).

The resource covers the navigation, all 19 page headings, core workflow controls, tables, scope and boundary notes, and many notifications. This is a first UI translation, not a fully localized international deployment. Unrecognized or dynamic text falls back to English; product names, business codes, units/currency, raw uploaded data, JSON payloads, import field names and CSV/JSON exports remain in the canonical format. Some text matching a UI label may be shown translated without changing its stored value. Future features should use explicit message keys at rendering boundaries rather than expanding pattern matching indiscriminately. Do not treat translated UI labels as business identifiers or translate arbitrary external data. Dates, business calendar, market and currency assumptions are unchanged.

Local validation: 7 independent core tests, 40 existing browser checks and 27 localization checks passed. This does not constitute a complete translation audit or live ERP validation.
