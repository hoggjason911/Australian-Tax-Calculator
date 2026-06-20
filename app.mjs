/**
 * app.mjs — UI wiring. Reads the form into a plain input object, runs the pure
 * tax + deduction engines, and renders the results. No tax logic lives here.
 */
import { FY_DATA, DEFAULT_FY, SUPPORTED_FYS } from "./rates.mjs";
import { computeTax } from "./tax-engine.mjs";
import { suggestDeductions, OCCUPATIONS } from "./deductions.mjs";

const $ = (id) => document.getElementById(id);
const form = $("form");
const residencyValue = () =>
  (document.querySelector('input[name="residency"]:checked') || {}).value || "resident";

const fmt = new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 });
const pct = (r) => (r * 100).toFixed(1) + "%";
const money = (n) => fmt.format(Math.round(n));

// Deductions ticked from the panel → estimate value, fed back into the calc.
const ticked = new Map();

// ---- Populate selects from config (single source of truth) -----------------
function initSelects() {
  $("fy").innerHTML = SUPPORTED_FYS.map(
    (k) => `<option value="${k}" ${k === DEFAULT_FY ? "selected" : ""}>${FY_DATA[k].label}</option>`,
  ).join("");
  $("occupation").innerHTML =
    '<option value="">— Select —</option>' +
    Object.entries(OCCUPATIONS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join("");
}

// ---- Read the form into an input object ------------------------------------
const num = (id) => {
  const v = parseFloat($(id).value);
  return Number.isFinite(v) ? v : 0;
};
const checked = (id) => $(id).checked;

function readInput() {
  const residency = residencyValue();
  const manualDeductions = num("deductions");
  const panelDeductions = [...ticked.values()].reduce((a, b) => a + b, 0);

  return {
    residency,
    grossSalary: num("grossSalary"),
    incomeIncludesSuper: checked("incomeIncludesSuper"),
    salarySacrifice: num("salarySacrifice"),
    personalDeductibleSuper: num("personalDeductibleSuper"),
    deductions: manualDeductions + panelDeductions,
    otherTaxableIncome: num("otherTaxableIncome"),
    frankedDividends: num("frankedDividends"),
    frankingCredits: num("frankingCredits"),
    netCapitalGain: num("netCapitalGain"),
    cgtAssetsHeldOver12mo: checked("cgtAssetsHeldOver12mo"),
    reportableFringeBenefits: num("reportableFringeBenefits"),
    reportableSuper: num("reportableSuper"),
    hasHelpDebt: checked("hasHelpDebt"),
    hasPrivateHospitalCover: checked("hasPrivateHospitalCover"),
    family: checked("family"),
    dependents: num("dependents"),
    seniorPensioner: checked("seniorPensioner"),
    // metadata for display
    _manualDeductions: manualDeductions,
    _panelDeductions: panelDeductions,
  };
}

function readProfile() {
  const investments = [];
  if (checked("inv-shares")) investments.push("shares");
  if (checked("inv-rental")) investments.push("rental");
  if (checked("inv-crypto")) investments.push("crypto");
  return {
    occupation: $("occupation").value,
    employmentType: $("employmentType").value,
    worksFromHome: checked("worksFromHome"),
    wfhHoursPerWeek: num("wfhHoursPerWeek"),
    usesCarOrTools: checked("usesCarOrTools"),
    wearsUniform: checked("wearsUniform"),
    selfEducation: checked("selfEducation"),
    investments,
    donates: checked("donates"),
    incomeProtection: checked("incomeProtection"),
  };
}

// ---- Progressive disclosure ------------------------------------------------
function applyDisclosure(residency) {
  const isResident = residency === "resident";
  document.querySelectorAll(".resident-only").forEach((el) => {
    if (el.id === "nonResidentLevyNote") return;
    el.classList.toggle("hidden", !isResident);
  });
  const note = $("nonResidentLevyNote");
  if (isResident) {
    note.classList.add("hidden");
    note.textContent = "";
  } else {
    note.classList.remove("hidden");
    note.textContent = residency === "foreign"
      ? "Foreign residents pay no Medicare levy or surcharge and don't receive the tax-free threshold or LITO."
      : "Working holiday makers pay no Medicare levy. The first $45,000 is taxed at a flat 15% (registered WHM employer required).";
  }
  $("wfhHoursField").classList.toggle("hidden", !checked("worksFromHome"));
}

// ---- Rendering -------------------------------------------------------------
function metric(k, v, primary = false) {
  return `<div class="metric ${primary ? "primary" : ""}"><div class="k">${k}</div><div class="v">${v}</div></div>`;
}

function renderHeadline(r) {
  const refund = r.netTax < 0;
  const taxLabel = refund ? "Estimated refund" : "Estimated tax";
  const taxVal = money(Math.abs(r.netTax));
  $("headline").innerHTML =
    metric(taxLabel, taxVal, true) +
    metric("Take-home pay", money(r.takeHome)) +
    metric("Effective rate", pct(r.effectiveRate)) +
    metric("Marginal rate", pct(r.marginalTotalRate));
  $("resTitle").textContent = `· ${r.fyLabel} · ${residencyLabel(r.residency)}`;
}

function residencyLabel(res) {
  return res === "resident" ? "Australian resident" : res === "foreign" ? "Foreign resident" : "Working holiday maker";
}

function renderWarnings(r, input, fy) {
  const out = [];
  if (r.super.overCap) {
    out.push(`<div class="warn-box">⚠ Your concessional super contributions (${money(r.super.concessional)}) exceed the
      ${money(r.super.cap)} cap by ${money(r.super.overCapAmount)}. Excess contributions are taxed at your marginal rate.</div>`);
  }
  if (r.div293.applies) {
    out.push(`<div class="warn-box">⚠ <strong>Division 293:</strong> your income plus concessional contributions exceed
      ${money(fy.div293.threshold)}, so an extra 15% (≈ ${money(r.div293.tax)}) applies to ${money(r.div293.taxableContributions)}
      of contributions. This is separate from the tax below.</div>`);
  }
  if (r.income.capitalGain.discountWithheldForForeign) {
    out.push(`<div class="warn-box">⚠ As a foreign resident, the 50% CGT discount has not been applied to your gain
      (generally unavailable on gains after 8 May 2012). Apportionment for earlier holdings may apply — check with the ATO.</div>`);
  }
  $("warnings").innerHTML = out.join("");
}

function renderChart(r) {
  const c = r.chart;
  const total = c.total || 1;
  const segs = [
    { cls: "tax", label: "Income tax", amt: c.incomeTaxNet },
    { cls: "medicare", label: "Medicare + MLS", amt: c.medicareAndMls },
    { cls: "help", label: "HELP", amt: c.help },
    { cls: "super", label: "Employer super", amt: c.employerSuper },
    { cls: "take", label: "Take-home", amt: c.takeHome },
  ].filter((s) => s.amt > 0.5);
  $("chartBar").innerHTML = segs
    .map((s) => `<span class="seg-${s.cls}" style="width:${(s.amt / total) * 100}%" title="${s.label}: ${money(s.amt)}"></span>`)
    .join("");
  $("chartLegend").innerHTML = segs
    .map((s) => `<div class="item"><span class="swatch sw-${s.cls}"></span>${s.label}<span class="amt">${money(s.amt)}</span></div>`)
    .join("");
}

function row(label, amount, why, opts = {}) {
  const sign = opts.sub ? "−" : amount < 0 ? "−" : opts.plus ? "+" : "";
  const cls = opts.total ? "total" : opts.sub ? "sub" : "";
  const amtCls = opts.sub || amount < 0 ? "neg" : opts.plus ? "pos" : "";
  const amtStr = opts.raw !== undefined ? opts.raw : `${sign} ${money(Math.abs(amount))}`;
  return `<tr class="${cls}"><td>${label}${why ? `<div class="why">${why}</div>` : ""}</td>
    <td class="amt ${amtCls}">${amtStr}</td></tr>`;
}

function renderBreakdown(r, input, fy) {
  const isResident = r.residency === "resident";
  const c = r.components;
  const ti = r.income.taxableIncome;
  const rows = [];

  let dedWhy = `Taxable income ${money(ti)} = assessable income − deductions.`;
  if (input._panelDeductions > 0) dedWhy += ` Includes ${money(input._panelDeductions)} from ticked suggestions.`;
  rows.push(row("Income tax", c.grossIncomeTax,
    `Marginal tax on taxable income of ${money(ti)} as a ${residencyLabel(r.residency).toLowerCase()}. ${dedWhy}`, { plus: true }));

  if (isResident && c.lito > 0) {
    rows.push(row("less Low Income Tax Offset", c.lito,
      "Automatic offset for residents with taxable income under $66,667.", { sub: true }));
  }
  if (c.frankingCredit > 0) {
    rows.push(row("less Franking credits", c.frankingCredit,
      c.frankingRefundable ? "Imputation credits on your franked dividends — refundable for residents." :
        "Imputation credits applied as a non-refundable offset (foreign resident).", { sub: true }));
  }
  if (isResident) {
    const fullLevy = ti * fy.medicare.rate;
    let why = `2% of taxable income.`;
    if (c.medicare === 0) {
      why = `Nil — taxable income is at or below the low-income threshold.`;
    } else if (c.medicare < fullLevy - 0.5) {
      why = `Reduced under the low-income shade-in (phasing in to the full 2%).`;
    }
    const badge = fy.medicare.verify ? ` <span class="badge-verify" title="Low-income thresholds change annually — confirm with the ATO.">verify thresholds</span>` : "";
    rows.push(row("plus Medicare levy" + badge, c.medicare, why, { plus: true }));
  }
  if (c.mls > 0) {
    rows.push(row("plus Medicare Levy Surcharge", c.mls,
      "You have no full-year private hospital cover and your income is above the surcharge threshold. Try the what-if below.", { plus: true }));
  }
  if (c.help > 0) {
    rows.push(row("plus HELP/study loan repayment", c.help,
      "Compulsory repayment on your repayment income (2025–26 marginal system).", { plus: true }));
  }

  rows.push(row(r.netTax < 0 ? "Net refund" : "Net tax payable", r.netTax, "", { total: true }));

  // Secondary figures.
  rows.push(row("Take-home pay", 0, "Cash income less net tax (excludes employer super).", { raw: money(r.takeHome) }));
  rows.push(row("Effective tax rate", 0, "Net tax ÷ gross cash income.", { raw: pct(r.effectiveRate) }));
  rows.push(row("Marginal rate", 0, isResident ? "Top bracket rate incl. 2% Medicare." : "Top bracket rate.", { raw: pct(r.marginalTotalRate) }));
  if (r.div293.applies) {
    rows.push(row("Division 293 (separate)", 0, "Extra 15% on concessional contributions for high earners.", { raw: money(r.div293.tax) }));
  }

  $("breakdown").innerHTML = rows.join("");
}

// ---- What-if scenarios -----------------------------------------------------
function computeWith(base, fy, overrides) {
  return computeTax({ ...base, ...overrides }, fy);
}

function whatIfRow(title, delta, note) {
  const save = delta < 0;
  const cls = save ? "save" : "cost";
  const sign = save ? "−" : "+";
  return `<div class="wi"><div>${title}</div>
    <div><span class="delta ${cls}">${sign}${money(Math.abs(delta))}</span>
    <span style="color:var(--muted);font-size:.8rem"> ${save ? "less tax" : "more tax"} · ${note}</span></div></div>`;
}

function renderWhatIf(base, r, fy) {
  const out = [];
  const baseTax = r.netTax;

  // 1. Private hospital cover (residents currently paying MLS).
  if (base.residency === "resident" && !base.hasPrivateHospitalCover && r.components.mls > 0) {
    const alt = computeWith(base, fy, { hasPrivateHospitalCover: true });
    out.push(whatIfRow("If you held private hospital cover all year", alt.netTax - baseTax, "removes the Medicare Levy Surcharge (premiums not counted here)"));
  }

  // 2. Extra salary sacrifice into super.
  const extra = num("wiSacrifice") || 0;
  if (extra > 0) {
    const alt = computeWith(base, fy, { salarySacrifice: base.salarySacrifice + extra });
    out.push(whatIfRow(`If you salary-sacrificed an extra ${money(extra)} into super`, alt.netTax - baseTax,
      "that amount is taxed at 15% in your fund instead, and reduces take-home cash"));
  }

  // 3. Hold the asset > 12 months (residents with a gain not yet discounted).
  if (base.residency === "resident" && base.netCapitalGain > 0 && !base.cgtAssetsHeldOver12mo) {
    const alt = computeWith(base, fy, { cgtAssetsHeldOver12mo: true });
    out.push(whatIfRow("If you held the asset > 12 months before selling", alt.netTax - baseTax, "applies the 50% CGT discount"));
  }

  $("whatifRows").innerHTML = out.length
    ? out.join("")
    : `<p style="color:var(--muted);font-size:.85rem;margin:.3rem 0 0">Adjust the figure above, or add private hospital cover / a capital gain to see more scenarios.</p>`;
}

// ---- Deduction panel -------------------------------------------------------
function renderDeductions(profile, residency, fy) {
  const { threePartTest, residencyNote, cards } = suggestDeductions(profile, residency, fy);
  $("dedResidencyNote").textContent = residencyNote;
  $("threeTest").innerHTML = threePartTest.map((t) => `<li>${t}</li>`).join("");

  // Drop ticks for cards no longer shown.
  const shownIds = new Set(cards.map((c) => c.id));
  for (const id of [...ticked.keys()]) if (!shownIds.has(id)) ticked.delete(id);

  $("dedCards").innerHTML = cards.map((c) => {
    const tickBox = c.estimateValue > 0
      ? `<label class="tick"><input type="checkbox" data-ded="${c.id}" data-val="${c.estimateValue}" ${ticked.has(c.id) ? "checked" : ""}/>
         Add ${money(c.estimateValue)} to my deductions</label>`
      : "";
    const methods = (c.methods || []).map((m) => `<li>${m}</li>`).join("");
    const est = c.estimate ? `<div class="est">${c.estimate}</div>` : "";
    return `<div class="ded-card">
      <h3>${c.title}</h3>
      <div class="who">${c.who}</div>
      ${tickBox}
      ${est}
      <ul>${methods}</ul>
      <div class="proof"><strong>Records needed:</strong> ${c.proof}</div>
      <div class="foot"><span class="gen">General info — verify eligibility.</span>
        <a href="${c.url}" target="_blank" rel="noopener">ATO ↗</a></div>
    </div>`;
  }).join("");

  // Bind tick checkboxes.
  $("dedCards").querySelectorAll("input[data-ded]").forEach((el) => {
    el.addEventListener("change", () => {
      const id = el.dataset.ded;
      if (el.checked) ticked.set(id, parseFloat(el.dataset.val) || 0);
      else ticked.delete(id);
      recalc();
    });
  });
}

// ---- Main recompute --------------------------------------------------------
function recalc() {
  const fyKey = $("fy").value;
  const fy = FY_DATA[fyKey];
  const input = readInput();
  applyDisclosure(input.residency);

  const r = computeTax(input, fy);
  renderHeadline(r);
  renderWarnings(r, input, fy);
  renderChart(r);
  renderBreakdown(r, input, fy);
  renderWhatIf(input, r, fy);
}

function refreshDeductions() {
  const fy = FY_DATA[$("fy").value];
  renderDeductions(readProfile(), residencyValue(), fy);
}

// ---- Wire up ---------------------------------------------------------------
function init() {
  initSelects();
  // Any input change recomputes; profile/residency changes also rebuild cards.
  form.addEventListener("input", (e) => {
    recalc();
    if (e.target.closest("#advProfile") || e.target.name === "residency") refreshDeductions();
  });
  form.addEventListener("change", (e) => {
    recalc();
    if (e.target.closest("#advProfile") || e.target.name === "residency") refreshDeductions();
  });
  form.addEventListener("submit", (e) => e.preventDefault());
  // What-if salary-sacrifice control lives outside the form.
  $("wiSacrifice").addEventListener("input", recalc);

  refreshDeductions();
  recalc();
}

init();
