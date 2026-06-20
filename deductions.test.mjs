/**
 * Unit tests for the deduction-suggestion engine. Run: `node --test`
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { FY_DATA } from "./rates.mjs";
import { suggestDeductions, THREE_PART_TEST } from "./deductions.mjs";

const fy = FY_DATA["2025-26"];
const ids = (res) => res.cards.map((c) => c.id);

test("three-part test is always returned", () => {
  const res = suggestDeductions({}, "resident", fy);
  assert.deepEqual(res.threePartTest, THREE_PART_TEST);
  assert.equal(res.threePartTest.length, 3);
});

test("baseline employee always sees the always-relevant cards (not WFH/car)", () => {
  const res = suggestDeductions({}, "resident", fy);
  const got = ids(res);
  for (const id of ["fees", "phone-internet", "subscriptions", "tax-affairs", "personal-super"]) {
    assert.ok(got.includes(id), `expected card ${id}`);
  }
  assert.ok(!got.includes("wfh"));
  assert.ok(!got.includes("car"));
});

test("WFH trigger produces a fixed-rate estimate from hours", () => {
  const res = suggestDeductions({ worksFromHome: true, wfhHoursPerWeek: 20 }, "resident", fy);
  const wfh = res.cards.find((c) => c.id === "wfh");
  assert.ok(wfh);
  // 20 h/week × 48 weeks × $0.70 = $672
  assert.equal(wfh.estimateValue, 672);
});

test("car/tools trigger adds both car and tools cards", () => {
  const res = suggestDeductions({ usesCarOrTools: true }, "resident", fy);
  const got = ids(res);
  assert.ok(got.includes("car"));
  assert.ok(got.includes("tools"));
});

test("uniform and self-education triggers", () => {
  const res = suggestDeductions({ wearsUniform: true, selfEducation: true }, "resident", fy);
  const got = ids(res);
  assert.ok(got.includes("clothing"));
  assert.ok(got.includes("self-education"));
});

test("occupation maps to a guide card", () => {
  const res = suggestDeductions({ occupation: "healthcare" }, "resident", fy);
  const occ = res.cards.find((c) => c.id === "occupation");
  assert.ok(occ);
  assert.match(occ.title, /Healthcare/);
});

test("investments add the matching cards", () => {
  const res = suggestDeductions({ investments: ["shares", "rental", "crypto"] }, "resident", fy);
  const got = ids(res);
  assert.ok(got.includes("inv-shares"));
  assert.ok(got.includes("inv-rental"));
  assert.ok(got.includes("inv-crypto"));
});

test("income protection and donations are conditional", () => {
  const off = suggestDeductions({}, "resident", fy);
  assert.ok(!ids(off).includes("income-protection"));
  assert.ok(!ids(off).includes("donations"));
  const on = suggestDeductions({ incomeProtection: true, donates: true }, "resident", fy);
  assert.ok(ids(on).includes("income-protection"));
  assert.ok(ids(on).includes("donations"));
});

test("every card carries the general-info note", () => {
  const res = suggestDeductions({ worksFromHome: true, wfhHoursPerWeek: 5, usesCarOrTools: true }, "resident", fy);
  for (const c of res.cards) {
    assert.match(c.note, /General information only/);
    assert.ok(c.url.startsWith("https://www.ato.gov.au"));
  }
});

test("residency notes differ and warn WHMs about the flat 15% band", () => {
  assert.match(suggestDeductions({}, "whm", fy).residencyNote, /\$45,000/);
  assert.match(suggestDeductions({}, "foreign", fy).residencyNote, /Australian-sourced/);
  assert.match(suggestDeductions({}, "resident", fy).residencyNote, /marginal rate/);
});
