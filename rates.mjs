/**
 * rates.mjs — versioned tax configuration.
 *
 * All rates and thresholds live here, keyed by financial year, so future years
 * can be added without touching the calculation logic. Australia uses marginal
 * (progressive) rates: each bracket rate applies only to the portion of income
 * that falls within that bracket.
 *
 * Figures flagged `verify: true` change annually and should be confirmed against
 * ato.gov.au before relying on them — the UI surfaces a badge for these.
 *
 * Sources (checked June 2026, 2025–26 income year):
 *  - Resident/foreign/WHM brackets, LITO, MLS, HELP, Div 293: ATO + spec.
 *  - Car cents-per-km: 88c/km, max 5,000 km (ato.gov.au cents-per-kilometre method).
 *  - WFH fixed rate: 70c/hour (ato.gov.au fixed rate method).
 *  - Concessional super cap: $30,000; Super Guarantee: 12%.
 *  - Medicare levy low-income thresholds: VERIFY — see note on `medicare.thresholds`.
 */

export const FY_DATA = {
  "2025-26": {
    label: "2025–26",

    // Super Guarantee rate — used to back out employer super when the user says
    // their income figure already includes super. Employer SG is not the
    // employee's assessable income.
    superGuaranteeRate: 0.12,

    // ---- Income tax brackets (marginal) -------------------------------------
    // Each entry: tax applies at `rate` to income above `min` (up to the next
    // bracket's `min`). The engine computes the cumulative ("base") amounts, so
    // we only store the boundaries — no risk of a transcribed base being wrong.
    brackets: {
      resident: [
        { min: 0, rate: 0 },
        { min: 18200, rate: 0.16 },
        { min: 45000, rate: 0.30 },
        { min: 135000, rate: 0.37 },
        { min: 190000, rate: 0.45 },
      ],
      // Foreign residents: no tax-free threshold, no LITO, no Medicare levy.
      foreign: [
        { min: 0, rate: 0.30 },
        { min: 135000, rate: 0.37 },
        { min: 190000, rate: 0.45 },
      ],
      // Working holiday makers (visa 417/462): flat 15% start, no threshold,
      // no Medicare levy. Only valid if the employer is a registered WHM employer.
      whm: [
        { min: 0, rate: 0.15 },
        { min: 45000, rate: 0.30 },
        { min: 135000, rate: 0.37 },
        { min: 190000, rate: 0.45 },
      ],
    },

    // ---- Low Income Tax Offset (residents only) -----------------------------
    // $700 max up to $37,500; −5c/$ to $45,000; then −1.5c/$ to nil at $66,667.
    lito: {
      max: 700,
      fullUpTo: 37500,
      taper1Rate: 0.05, // $37,500 → $45,000
      taper2From: 45000,
      taper2Rate: 0.015, // $45,000 → ~$66,667
    },

    // ---- Medicare levy (residents only) -------------------------------------
    // 2% of taxable income, with a low-income "shade-in": below the lower
    // threshold no levy is paid; between lower and upper the levy phases in at
    // 10c per $ over the lower threshold until the full 2% applies.
    //
    // The upper threshold is mathematically lower / 0.8 (= lower × 1.25): it is
    // the income at which 10c-per-$ shade-in equals the full 2% levy. Published
    // ATO single figures ($27,222 lower / $34,027 upper) and the per-child
    // lower/upper increments ($4,216 / $5,270) both satisfy this 1.25 ratio, so
    // we store only the lower thresholds and derive the upper.
    //
    // VERIFY: low-income thresholds change annually. The $27,222 single /
    // $45,907 family figures are the established 2025–26 base; some sources
    // report a Budget-2026 uplift (~$28,011 single / ~$47,238 family). Swap the
    // values below if confirmed against ato.gov.au. Only affects sub-~$34k
    // (single) shade-in; no effect above the upper threshold.
    medicare: {
      rate: 0.02,
      shadeInRate: 0.10,
      verify: true,
      thresholds: {
        single: 27222,
        family: 45907,
        perChild: 4216, // added to the family lower threshold per dependent child
        singleSenior: 43020, // seniors/pensioners (SAPTO-eligible) — verify
        familySenior: 59886, // verify
      },
    },

    // ---- Medicare Levy Surcharge (residents without private hospital cover) --
    // A flat % of "income for MLS purposes" once a tier is reached (not marginal).
    // Family thresholds are double the single thresholds, plus $1,500 per
    // dependent child after the first.
    mls: {
      verify: true,
      singleTiers: [
        { upTo: 101000, rate: 0 },
        { upTo: 118000, rate: 0.01 },
        { upTo: 144000, rate: 0.0125 },
        { upTo: Infinity, rate: 0.015 },
      ],
      familyMultiplier: 2,
      familyChildIncrement: 1500, // per dependent child after the first
    },

    // ---- Study/training loan (HECS/HELP) repayment --------------------------
    // From 1 July 2025: marginal system on repayment income — repayments apply
    // only to income above each threshold (not the whole income).
    //   ≤ $67,000              → nil
    //   $67,001 – $125,000     → 15c per $ over $67,000
    //   $125,001 – $179,285    → $8,700 + 17c per $ over $125,000
    //   $179,286+              → 10% of total repayment income
    help: {
      firstThreshold: 67000,
      rate1: 0.15,
      secondThreshold: 125000,
      rate2: 0.17,
      thirdThreshold: 179286,
      flatRateOfTotal: 0.10,
    },

    // ---- Division 293 (high earners) ----------------------------------------
    // Extra 15% on concessional contributions where income + concessional
    // contributions exceed $250,000.
    div293: {
      threshold: 250000,
      rate: 0.15,
    },

    // ---- Superannuation -----------------------------------------------------
    super: {
      concessionalCap: 30000, // 2025–26, includes employer + salary sacrifice + personal deductible
    },

    // ---- Deduction estimate rates -------------------------------------------
    deductionRates: {
      wfhFixedRatePerHour: 0.70, // 2025–26 fixed rate method (covers energy, phone, internet, stationery, consumables)
      wfhWeeksPerYear: 48, // assumption for the fixed-rate estimate (≈52 weeks − leave)
      carCentsPerKm: 0.88, // 2025–26 cents-per-km method
      carMaxKm: 5000, // cap per car
    },
  },
};

// The financial year the app defaults to.
export const DEFAULT_FY = "2025-26";

// Convenience: list of supported financial years for a selector.
export const SUPPORTED_FYS = Object.keys(FY_DATA);
