/**
 * Unit tests for the tax engine. Run: `node --test`
 * Expected values are hand-computed from the 2025–26 ATO rates.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { FY_DATA } from "./rates.mjs";
import {
  incomeTax,
  lito,
  medicareLevy,
  medicareLevySurcharge,
  helpRepayment,
  div293,
  grossUpFranking,
  applyCgtDiscount,
  marginalRate,
  computeTax,
} from "./tax-engine.mjs";

const fy = FY_DATA["2025-26"];
const approx = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

// ---------------------------------------------------------------------------
test("resident income tax — bracket boundaries", () => {
  assert.equal(incomeTax(0, "resident", fy), 0);
  assert.equal(incomeTax(18200, "resident", fy), 0);
  approx(incomeTax(18201, "resident", fy), 0.16);
  approx(incomeTax(45000, "resident", fy), 4288);
  approx(incomeTax(135000, "resident", fy), 31288);
  approx(incomeTax(190000, "resident", fy), 51638);
  approx(incomeTax(200000, "resident", fy), 56138);
});

test("foreign resident income tax — no tax-free threshold, marginal", () => {
  approx(incomeTax(50000, "foreign", fy), 15000);
  approx(incomeTax(135000, "foreign", fy), 40500);
  approx(incomeTax(190000, "foreign", fy), 60850);
});

test("working holiday maker income tax", () => {
  approx(incomeTax(45000, "whm", fy), 6750);
  approx(incomeTax(135000, "whm", fy), 33750);
  approx(incomeTax(190000, "whm", fy), 54100);
});

// ---------------------------------------------------------------------------
test("LITO taper", () => {
  assert.equal(lito(30000, fy), 700);
  assert.equal(lito(37500, fy), 700);
  approx(lito(45000, fy), 325);
  approx(lito(66000, fy), 10);
  approx(lito(66667, fy), 0); // ~nil at $66,667
  assert.equal(lito(80000, fy), 0);
});

// ---------------------------------------------------------------------------
test("Medicare levy — single, with low-income shade-in", () => {
  assert.equal(medicareLevy(27222, {}, fy), 0); // at/below lower threshold
  approx(medicareLevy(30000, {}, fy), 277.8); // shade-in: (30000-27222)*0.10
  approx(medicareLevy(34027.5, {}, fy), 680.55); // upper = lower×1.25; full 2% kicks in
  approx(medicareLevy(50000, {}, fy), 1000);
  approx(medicareLevy(90000, {}, fy), 1800);
});

test("Medicare levy — family threshold rises with children", () => {
  // Family lower = 45907 + 4216*children
  assert.equal(medicareLevy(45907, { family: true }, fy), 0);
  assert.equal(medicareLevy(45907 + 4216 * 2, { family: true, dependents: 2 }, fy), 0);
  assert.ok(medicareLevy(60000, { family: true, dependents: 0 }, fy) > 0);
});

// ---------------------------------------------------------------------------
test("Medicare Levy Surcharge — single tiers and hospital cover", () => {
  assert.equal(medicareLevySurcharge(100000, {}, fy), 0); // below first tier
  approx(medicareLevySurcharge(110000, {}, fy), 1100); // 1.0%
  approx(medicareLevySurcharge(130000, {}, fy), 1625); // 1.25%
  approx(medicareLevySurcharge(150000, {}, fy), 2250); // 1.5%
  assert.equal(medicareLevySurcharge(150000, { hasHospitalCover: true }, fy), 0);
});

test("MLS — family thresholds are double singles", () => {
  // Family first tier starts above 202,000.
  assert.equal(medicareLevySurcharge(200000, { family: true }, fy), 0);
  approx(medicareLevySurcharge(210000, { family: true }, fy), 2100); // 1.0%
});

// ---------------------------------------------------------------------------
test("HELP repayment — 2025–26 marginal system", () => {
  assert.equal(helpRepayment(60000, fy), 0);
  approx(helpRepayment(80000, fy), 1950); // 15c over 67k
  approx(helpRepayment(130000, fy), 9550); // 8700 + 17c over 125k
  approx(helpRepayment(200000, fy), 20000); // 10% of total
});

// ---------------------------------------------------------------------------
test("Division 293", () => {
  assert.equal(div293(200000, 20000, fy).applies, false);
  const d = div293(240000, 30000, fy);
  assert.equal(d.applies, true);
  approx(d.taxableContributions, 20000); // lesser of 30000 and (270000-250000)
  approx(d.tax, 3000);
  approx(div293(300000, 30000, fy).tax, 4500); // capped at concessional
});

// ---------------------------------------------------------------------------
test("franking gross-up", () => {
  const g = grossUpFranking(7000, 3000);
  assert.deepEqual(g, { grossedUp: 10000, credit: 3000 });
});

test("CGT discount — resident vs foreign", () => {
  assert.deepEqual(applyCgtDiscount(10000, true, "resident", fy), {
    taxableGain: 5000, discountApplied: true, discountWithheldForForeign: false,
  });
  assert.equal(applyCgtDiscount(10000, false, "resident", fy).taxableGain, 10000);
  const f = applyCgtDiscount(10000, true, "foreign", fy);
  assert.equal(f.taxableGain, 10000); // no discount for foreign residents
  assert.equal(f.discountWithheldForForeign, true);
});

// ---------------------------------------------------------------------------
test("marginal rate (income tax only)", () => {
  assert.equal(marginalRate(0, "resident", fy), 0);
  assert.equal(marginalRate(50000, "resident", fy), 0.30);
  assert.equal(marginalRate(150000, "resident", fy), 0.37);
  assert.equal(marginalRate(50000, "whm", fy), 0.30);
});

// ---------------------------------------------------------------------------
test("computeTax — resident salary $45,000 (excl. super)", () => {
  const r = computeTax({ residency: "resident", grossSalary: 45000 }, fy);
  assert.equal(r.income.taxableIncome, 45000);
  assert.equal(r.components.grossIncomeTax, 4288);
  assert.equal(r.components.lito, 325);
  assert.equal(r.components.medicare, 900);
  assert.equal(r.netTax, 4863);
  approx(r.income.employerSuper, 5400); // 12% SG
});

test("computeTax — income includes super is backed out", () => {
  const r = computeTax({ residency: "resident", grossSalary: 112000, incomeIncludesSuper: true }, fy);
  approx(r.income.salary, 100000, 1e-6);
  approx(r.income.employerSuper, 12000, 1e-6);
  approx(r.income.taxableIncome, 100000, 1e-6);
});

test("computeTax — foreign resident has no Medicare/LITO", () => {
  const r = computeTax({ residency: "foreign", grossSalary: 135000 }, fy);
  assert.equal(r.components.lito, 0);
  assert.equal(r.components.medicare, 0);
  assert.equal(r.components.mls, 0);
  assert.equal(r.netTax, 40500);
});

test("computeTax — WHM has no Medicare", () => {
  const r = computeTax({ residency: "whm", grossSalary: 45000 }, fy);
  assert.equal(r.components.medicare, 0);
  assert.equal(r.netTax, 6750);
});

test("computeTax — franking credits reduce net tax (refundable for residents)", () => {
  const r = computeTax({ residency: "resident", grossSalary: 80000, frankedDividends: 7000, frankingCredits: 3000 }, fy);
  assert.equal(r.income.taxableIncome, 90000);
  assert.equal(r.components.grossIncomeTax, 17788);
  assert.equal(r.components.frankingCredit, 3000);
  assert.equal(r.components.medicare, 1800);
  assert.equal(r.netTax, 16588);
});

test("computeTax — CGT 50% discount for residents on >12mo assets", () => {
  const r = computeTax({ residency: "resident", grossSalary: 80000, netCapitalGain: 20000, cgtAssetsHeldOver12mo: true }, fy);
  assert.equal(r.income.capitalGain.taxableGain, 10000);
  assert.equal(r.income.taxableIncome, 90000);
});

test("computeTax — foreign resident gets no CGT discount", () => {
  const r = computeTax({ residency: "foreign", grossSalary: 80000, netCapitalGain: 20000, cgtAssetsHeldOver12mo: true }, fy);
  assert.equal(r.income.capitalGain.taxableGain, 20000);
  assert.equal(r.income.taxableIncome, 100000);
  assert.equal(r.netTax, 30000); // 30% of 100000
});

test("computeTax — MLS applies without hospital cover, removed with it", () => {
  const without = computeTax({ residency: "resident", grossSalary: 130000 }, fy);
  const withCover = computeTax({ residency: "resident", grossSalary: 130000, hasPrivateHospitalCover: true }, fy);
  assert.ok(without.components.mls > 0);
  assert.equal(withCover.components.mls, 0);
});

test("computeTax — effective and marginal rates present", () => {
  const r = computeTax({ residency: "resident", grossSalary: 90000 }, fy);
  assert.equal(r.marginalIncomeRate, 0.30);
  approx(r.marginalTotalRate, 0.32); // incl. 2% Medicare
  assert.ok(r.effectiveRate > 0 && r.effectiveRate < r.marginalTotalRate);
});

test("computeTax — Division 293 flagged for high earners", () => {
  const r = computeTax({ residency: "resident", grossSalary: 280000, salarySacrifice: 20000 }, fy);
  assert.equal(r.div293.applies, true);
  assert.ok(r.div293.tax > 0);
});
