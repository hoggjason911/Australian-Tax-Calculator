# Australian Income Tax Estimator (2025–26)

A single-page, client-side calculator that estimates Australian income tax for an
individual, shows a clear breakdown of how the figure is built up, and gives
**personalised reminders of deductions** based on the user's profile.

> **General estimate only — not financial or tax advice.** Figures use 2025–26
> ATO rates and simplify many rules. Always verify with the
> [ATO](https://www.ato.gov.au) or a registered tax agent.

## Features

- Three residency types with the correct rules each: **Australian resident**
  (tax-free threshold, Medicare levy, LITO), **foreign resident** (no threshold /
  Medicare / LITO), and **working holiday maker** (flat 15% to $45k).
- Marginal income tax, LITO, Medicare levy (with low-income shade-in), Medicare
  Levy Surcharge, HELP/study-loan repayment (2025–26 marginal system),
  Division 293, franking-credit gross-up, and the 50% CGT discount.
- Live recalculation, an income-split chart, an itemised breakdown with
  plain-English "why", and **what-if** toggles (private hospital cover, extra
  super sacrifice, holding an asset > 12 months).
- A profile-driven **deductions panel** gated behind the ATO three-part test,
  with occupation-specific guidance and tick-to-include estimates that feed back
  into the calculation.

## Project layout

| File | Responsibility |
|------|----------------|
| `rates.mjs` | Versioned config (`FY_DATA["2025-26"]`) — all rates/thresholds. |
| `tax-engine.mjs` | Pure tax calculation functions (no DOM). |
| `deductions.mjs` | Pure deduction-suggestion engine (no DOM). |
| `app.mjs` | Reads the form, runs the engines, renders the UI. |
| `index.html` | Markup + styles; loads `app.mjs` as a module. |
| `*.test.mjs` | Unit tests for the engines. |

The tax logic, the suggestion logic, and the UI are deliberately separate. Adding
a future financial year is data-only: add a key to `FY_DATA`.

## Run it

The app uses native ES modules, which browsers won't load over `file://`. Serve
the folder with any static server:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

(or `npx serve`). No build step, no dependencies.

## Test it

Pure functions are covered by Node's built-in test runner — no install needed:

```bash
node --test
```

Tests assert boundary and mid-bracket incomes for all three residency types,
plus LITO, Medicare levy/shade-in, MLS, HELP, Division 293, franking gross-up and
the CGT discount.

## Figures that change annually — verify with the ATO

These are stored in `rates.mjs` and flagged in the UI:

- **Medicare levy low-income thresholds** — `medicare.verify: true`. Defaulted to
  the established 2025–26 base (single $27,222 / family $45,907). Some sources
  report a Budget-2026 uplift (~$28,011 / ~$47,238); swap the values in config if
  confirmed. Only affects the low-income shade-in (below ~$34k single).
- Car cents-per-km (88c, 5,000 km cap), WFH fixed rate (70c/hr), concessional
  super cap ($30,000) and Super Guarantee (12%) were checked for 2025–26.

## Privacy

Everything runs in your browser. No data is stored or transmitted.
