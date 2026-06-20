/**
 * tax-engine.mjs — pure tax calculation functions.
 *
 * No DOM, no side effects: every function takes its inputs (and the financial-
 * year config object `fy` from rates.mjs) and returns a number or a plain
 * object. This keeps the engine unit-testable in isolation (see
 * tax-engine.test.mjs) and separate from the UI.
 *
 * Money is handled as plain numbers (dollars). Rounding is deferred to display
 * so intermediate steps stay exact.
 */

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const clampMin0 = (n) => (n < 0 ? 0 : n);

/**
 * Marginal income tax on taxable income for a given residency.
 * Sums rate × (portion of income within each bracket).
 */
export function incomeTax(taxable, residency, fy) {
  const brackets = fy.brackets[residency];
  if (!brackets) throw new Error(`Unknown residency: ${residency}`);
  const ti = clampMin0(taxable);
  let tax = 0;
  for (let i = 0; i < brackets.length; i++) {
    const from = brackets[i].min;
    if (ti <= from) break;
    const to = i + 1 < brackets.length ? brackets[i + 1].min : Infinity;
    const portion = Math.min(ti, to) - from;
    tax += portion * brackets[i].rate;
  }
  return tax;
}

/**
 * Low Income Tax Offset — residents only. Reduces tax payable, not taxable
 * income. Caller is responsible for only applying this for residents.
 */
export function lito(taxable, fy) {
  const { max, fullUpTo, taper1Rate, taper2From, taper2Rate } = fy.lito;
  const ti = clampMin0(taxable);
  if (ti <= fullUpTo) return max;
  let offset = max - taper1Rate * (Math.min(ti, taper2From) - fullUpTo);
  if (ti > taper2From) offset -= taper2Rate * (ti - taper2From);
  return clampMin0(offset);
}

/**
 * Resolve the Medicare levy low-income lower/upper thresholds for the taxpayer's
 * situation. upper = lower / (1 − rate/shadeInRate) (= lower × 1.25 at 2%/10c).
 */
function medicareThresholds(opts, fy) {
  const { rate, shadeInRate, thresholds } = fy.medicare;
  const upperFactor = 1 / (1 - rate / shadeInRate); // 1.25 for 2% / 10c
  const isFamily = !!opts.family || (opts.dependents || 0) > 0;
  let lower;
  if (isFamily) {
    lower = (opts.seniorPensioner ? thresholds.familySenior : thresholds.family)
      + thresholds.perChild * (opts.dependents || 0);
  } else {
    lower = opts.seniorPensioner ? thresholds.singleSenior : thresholds.single;
  }
  return { lower, upper: lower * upperFactor };
}

/**
 * Medicare levy — residents only. 2% of taxable income, with a low-income
 * shade-in: nil at/below the lower threshold, phasing in at `shadeInRate`
 * (10c/$) over the lower threshold until the full 2% applies at the upper.
 */
export function medicareLevy(taxable, opts, fy) {
  const ti = clampMin0(taxable);
  const { rate, shadeInRate } = fy.medicare;
  const { lower, upper } = medicareThresholds(opts || {}, fy);
  if (ti <= lower) return 0;
  if (ti >= upper) return ti * rate;
  return (ti - lower) * shadeInRate;
}

/**
 * Medicare Levy Surcharge — residents without full-year private hospital cover.
 * A flat % of "income for MLS purposes" once a tier is reached (NOT marginal).
 * Family thresholds = single × multiplier, + increment per child after the first.
 */
export function medicareLevySurcharge(mlsIncome, opts, fy) {
  if (opts && opts.hasHospitalCover) return 0;
  const income = clampMin0(mlsIncome);
  const { singleTiers, familyMultiplier, familyChildIncrement } = fy.mls;
  const isFamily = !!(opts && (opts.family || (opts.dependents || 0) > 0));
  const childLoading = isFamily
    ? familyChildIncrement * Math.max(0, (opts.dependents || 0) - 1)
    : 0;
  const scale = isFamily ? familyMultiplier : 1;
  for (const tier of singleTiers) {
    const upTo = tier.upTo === Infinity ? Infinity : tier.upTo * scale + childLoading;
    if (income <= upTo) return income * tier.rate;
  }
  return income * singleTiers[singleTiers.length - 1].rate;
}

/**
 * HECS/HELP compulsory repayment on repayment income (2025–26 marginal system).
 * Repayments apply only to income above each threshold; at the top tier the
 * repayment is a flat 10% of *total* repayment income (continuous with the tier
 * below). Applies regardless of residency where the taxpayer has a loan.
 */
export function helpRepayment(repaymentIncome, fy) {
  const income = clampMin0(repaymentIncome);
  const { firstThreshold, rate1, secondThreshold, rate2, thirdThreshold, flatRateOfTotal } = fy.help;
  if (income <= firstThreshold) return 0;
  if (income <= secondThreshold) return rate1 * (income - firstThreshold);
  if (income < thirdThreshold) {
    return rate1 * (secondThreshold - firstThreshold) + rate2 * (income - secondThreshold);
  }
  return flatRateOfTotal * income;
}

/**
 * Division 293 — extra 15% on concessional contributions for high earners.
 * Taxed on the lesser of (concessional contributions) and (amount by which
 * income + concessional contributions exceeds the threshold).
 * Returns { applies, taxableContributions, tax }.
 */
export function div293(div293Income, concessional, fy) {
  const { threshold, rate } = fy.div293;
  const combined = clampMin0(div293Income) + clampMin0(concessional);
  const excess = combined - threshold;
  if (excess <= 0 || concessional <= 0) {
    return { applies: false, taxableContributions: 0, tax: 0 };
  }
  const taxable = Math.min(concessional, excess);
  return { applies: true, taxableContributions: taxable, tax: taxable * rate };
}

/**
 * Gross up franked dividends: the franking (imputation) credit is added to
 * assessable income, then claimed back as a tax offset. Refundable for
 * residents; for foreign residents it is non-refundable (offset capped at tax
 * payable by the caller). Returns { grossedUp, credit }.
 */
export function grossUpFranking(frankedDividends, frankingCredits) {
  const fd = clampMin0(frankedDividends);
  const fc = clampMin0(frankingCredits);
  return { grossedUp: fd + fc, credit: fc };
}

/**
 * Apply the CGT discount to a net capital gain.
 *  - Residents: 50% discount on assets held > 12 months.
 *  - Foreign residents: NO discount on gains accruing after 8 May 2012
 *    (we conservatively apply no discount and flag it — apportionment for
 *    pre-2012 holdings is out of scope for an estimate).
 * Returns { taxableGain, discountApplied, discountWithheldForForeign }.
 */
export function applyCgtDiscount(netGain, heldOver12mo, residency, fy) {
  const gain = clampMin0(netGain);
  if (gain === 0) return { taxableGain: 0, discountApplied: false, discountWithheldForForeign: false };
  if (residency === "foreign") {
    // Discount withheld for foreign residents on post-2012 gains.
    return { taxableGain: gain, discountApplied: false, discountWithheldForForeign: !!heldOver12mo };
  }
  if (heldOver12mo) {
    return { taxableGain: gain * 0.5, discountApplied: true, discountWithheldForForeign: false };
  }
  return { taxableGain: gain, discountApplied: false, discountWithheldForForeign: false };
}

/**
 * Orchestrator: compute a full estimate from a structured input.
 *
 * input fields (all optional unless noted; numbers in dollars):
 *   residency: 'resident' | 'foreign' | 'whm'   (required)
 *   grossSalary, incomeIncludesSuper (bool),
 *   salarySacrifice, personalDeductibleSuper,
 *   deductions,                       (work-related + other, single figure)
 *   otherTaxableIncome,               (interest, unfranked dividends, foreign income)
 *   frankedDividends, frankingCredits,
 *   netCapitalGain, cgtAssetsHeldOver12mo (bool),
 *   reportableFringeBenefits, reportableSuper,
 *   hasHelpDebt (bool), hasPrivateHospitalCover (bool),
 *   family (bool), dependents (number), seniorPensioner (bool)
 *
 * Returns a structured result with every line item plus effectiveRate,
 * marginalRate, takeHome, and the chart breakdown.
 */
export function computeTax(input, fy) {
  const residency = input.residency;
  const isResident = residency === "resident";
  const n = (v) => (Number.isFinite(+v) ? +v : 0);

  // 1. Split salary vs employer super.
  const sg = fy.superGuaranteeRate;
  const grossSalary = n(input.grossSalary);
  let salary, employerSuper;
  if (input.incomeIncludesSuper) {
    salary = grossSalary / (1 + sg);
    employerSuper = grossSalary - salary;
  } else {
    salary = grossSalary;
    employerSuper = salary * sg;
  }

  // 2. Adjustments to assessable salary.
  const salarySacrifice = n(input.salarySacrifice);
  const personalDeductibleSuper = n(input.personalDeductibleSuper);
  const taxableSalary = clampMin0(salary - salarySacrifice);

  // 3. Investment income.
  const { grossedUp: grossedUpDividends, credit: frankingCredit } = grossUpFranking(
    n(input.frankedDividends),
    n(input.frankingCredits),
  );
  const cgt = applyCgtDiscount(
    n(input.netCapitalGain),
    !!input.cgtAssetsHeldOver12mo,
    residency,
    fy,
  );
  const otherTaxableIncome = n(input.otherTaxableIncome);

  // 4. Assessable & taxable income.
  const deductions = n(input.deductions);
  const assessableIncome = taxableSalary + otherTaxableIncome + grossedUpDividends + cgt.taxableGain;
  const taxableIncome = clampMin0(assessableIncome - deductions - personalDeductibleSuper);

  // 5. Income tax & resident-only offsets/levies.
  const grossIncomeTax = incomeTax(taxableIncome, residency, fy);
  const litoOffset = isResident ? lito(taxableIncome, fy) : 0;

  const reportableFringeBenefits = n(input.reportableFringeBenefits);
  const reportableSuper = n(input.reportableSuper) + salarySacrifice; // salary sacrifice is reportable
  const adjustedIncome = taxableIncome + reportableFringeBenefits + reportableSuper;

  const levyOpts = {
    family: !!input.family,
    dependents: n(input.dependents),
    seniorPensioner: !!input.seniorPensioner,
  };
  const medicare = isResident ? medicareLevy(taxableIncome, levyOpts, fy) : 0;
  const mls = isResident
    ? medicareLevySurcharge(adjustedIncome, { ...levyOpts, hasHospitalCover: !!input.hasPrivateHospitalCover }, fy)
    : 0;

  // 6. HELP repayment (on repayment income ≈ adjusted income).
  const help = input.hasHelpDebt ? helpRepayment(adjustedIncome, fy) : 0;

  // 7. Division 293 (separate, high earners).
  const concessional = employerSuper + salarySacrifice + personalDeductibleSuper;
  const div293Result = div293(adjustedIncome, concessional, fy);

  // 8. Franking offset: refundable for residents (can drive net tax negative);
  //    non-refundable for foreign residents (capped at tax after LITO).
  const taxAfterLito = clampMin0(grossIncomeTax - litoOffset);
  const frankingApplied = isResident ? frankingCredit : Math.min(frankingCredit, taxAfterLito);

  // 9. Net tax payable (excludes Div 293, shown separately).
  const netTax = grossIncomeTax - litoOffset - frankingApplied + medicare + mls + help;

  // 10. Rates & take-home. Gross (cash) income excludes franking gross-up and
  //     employer super. Effective rate = total tax ÷ gross cash income.
  const grossIncome = taxableSalary + otherTaxableIncome + n(input.frankedDividends) + cgt.taxableGain;
  const marginalIncomeRate = marginalRate(taxableIncome, residency, fy);
  const marginalTotalRate = marginalIncomeRate + (isResident && taxableIncome > 0 ? fy.medicare.rate : 0);
  const effectiveRate = grossIncome > 0 ? netTax / grossIncome : 0;
  const takeHome = grossIncome - netTax;

  // Concessional cap check (informational).
  const concessionalCap = fy.super.concessionalCap;

  return {
    residency,
    fyLabel: fy.label,
    inputs: { salary, employerSuper, salarySacrifice, personalDeductibleSuper, deductions },
    income: {
      grossSalary,
      salary,
      employerSuper,
      taxableSalary,
      otherTaxableIncome,
      grossedUpDividends,
      frankingCredit,
      capitalGain: cgt,
      assessableIncome,
      taxableIncome,
      grossIncome,
    },
    components: {
      grossIncomeTax: round2(grossIncomeTax),
      lito: round2(litoOffset),
      frankingCredit: round2(frankingApplied),
      frankingRefundable: isResident,
      medicare: round2(medicare),
      mls: round2(mls),
      help: round2(help),
    },
    div293: { ...div293Result, tax: round2(div293Result.tax) },
    super: {
      concessional: round2(concessional),
      cap: concessionalCap,
      overCap: concessional > concessionalCap,
      overCapAmount: round2(clampMin0(concessional - concessionalCap)),
    },
    netTax: round2(netTax),
    takeHome: round2(takeHome),
    effectiveRate,
    marginalIncomeRate,
    marginalTotalRate,
    // For the chart: gross package split (sums to grossIncome + employerSuper).
    chart: {
      total: round2(grossIncome + employerSuper),
      incomeTaxNet: round2(clampMin0(grossIncomeTax - litoOffset - frankingApplied)),
      medicareAndMls: round2(medicare + mls),
      help: round2(help),
      employerSuper: round2(employerSuper),
      takeHome: round2(grossIncome - netTax),
    },
  };
}

/** Marginal rate (income tax only) at a given taxable income. */
export function marginalRate(taxable, residency, fy) {
  const brackets = fy.brackets[residency];
  const ti = clampMin0(taxable);
  let rate = 0;
  for (const b of brackets) {
    if (ti > b.min) rate = b.rate;
  }
  // At exactly $0 taxable income the marginal rate is the lowest band's rate
  // only if income is above the first non-zero threshold; otherwise 0.
  if (ti === 0) return 0;
  return rate;
}
