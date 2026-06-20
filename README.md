# Australian Tax Calculator

[![License](https://img.shields.io/github/license/hoggjason911/Australian-Tax-Calculator)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/hoggjason911/Australian-Tax-Calculator?style=social)](https://github.com/hoggjason911/Australian-Tax-Calculator/stargazers)
[![Last commit](https://img.shields.io/github/last-commit/hoggjason911/Australian-Tax-Calculator)](https://github.com/hoggjason911/Australian-Tax-Calculator/commits)
[![Open issues](https://img.shields.io/github/issues/hoggjason911/Australian-Tax-Calculator)](https://github.com/hoggjason911/Australian-Tax-Calculator/issues)

> Estimate Australian income tax for 2025–26 with a clear breakdown and deduction suggestions.

## About

Estimates Australian income tax for the 2025–26 financial year and shows exactly how the figure is built up — income tax, Medicare levy and surcharge, the Low Income Tax Offset, HELP/study-loan repayments, franking credits, and the 50% CGT discount. Branches on residency (Australian resident, foreign resident, or working holiday maker) so the correct rules apply, and surfaces personalised, ATO three-part-test-gated reminders of deductions you may be able to claim. Runs entirely in the browser — no backend, no build step, no dependencies, and nothing stored or sent. This is a general estimate only, not financial or tax advice; always verify with the [ATO](https://www.ato.gov.au) or a registered tax agent.

## Usage

The app uses native ES modules, so serve the folder with any static file server (browsers won't load modules over `file://`):

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

Run the unit tests with Node's built-in test runner — no install needed:

```bash
node --test
```

## Project Structure

```text
rates.mjs            Versioned tax config (FY_DATA["2025-26"]) — all rates/thresholds
tax-engine.mjs       Pure tax calculation functions + computeTax orchestrator
deductions.mjs       Profile-driven deduction-suggestion engine
app.mjs              UI wiring: reads the form, runs the engines, renders results
index.html           Markup + styles
tax-engine.test.mjs  node --test suite for the tax engine
deductions.test.mjs  node --test suite for the suggestion engine
```

## Contributing

Issues and pull requests welcome. Please open an issue first to discuss substantial changes.

## License

[MIT](LICENSE) © 2026 Jason Hogg
