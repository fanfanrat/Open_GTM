# Contributing

Before submitting a change, describe the business situation, the input data, the expected result and the result observed in the demo. Use fictional data only. Include the relevant channel, SKU, week, metric and plan version when applicable.

For code changes, keep the UI separate from business rules wherever possible. Do not silently change metric definitions. Add a reproducible case for any calculation change. Avoid adding network calls or dependencies without documenting why they are needed.

The current source is `index.html`. The original PRD is a historical specification; current limitations are listed in the README. License and public contribution terms must be confirmed by the maintainer before the repository is released.
