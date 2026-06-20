/**
 * deductions.mjs — personalised deduction-suggestion engine (pure, no DOM).
 *
 * Given a user's profile + residency, returns a list of *general-information*
 * cards reminding them of legitimate, commonly-missed deductions. It never
 * invents or inflates claims: every card is gated behind the ATO three-part
 * test and tagged "verify with the ATO / a registered tax agent".
 */

// ATO three-part test — shown once at the top of the panel.
export const THREE_PART_TEST = [
  "The expense must be directly related to earning your assessable income.",
  "You must have spent the money yourself and not been reimbursed.",
  "You must have a record (receipt, invoice or logbook) to substantiate it.",
];

const ATO = {
  workRelated: "https://www.ato.gov.au/individuals-and-families/income-deductions-offsets-and-records/deductions-you-can-claim/work-related-expenses",
  wfh: "https://www.ato.gov.au/individuals-and-families/income-deductions-offsets-and-records/deductions-you-can-claim/working-from-home-expenses",
  car: "https://www.ato.gov.au/individuals-and-families/income-deductions-offsets-and-records/deductions-you-can-claim/cars-transport-and-travel/motor-vehicle-and-car-expenses",
  toolsEquipment: "https://www.ato.gov.au/individuals-and-families/income-deductions-offsets-and-records/deductions-you-can-claim/tools-computers-and-items-you-use-for-work",
  clothing: "https://www.ato.gov.au/individuals-and-families/income-deductions-offsets-and-records/deductions-you-can-claim/clothing-laundry-and-dry-cleaning-expenses",
  selfEducation: "https://www.ato.gov.au/individuals-and-families/income-deductions-offsets-and-records/deductions-you-can-claim/self-education-expenses",
  unionFees: "https://www.ato.gov.au/individuals-and-families/income-deductions-offsets-and-records/deductions-you-can-claim/union-fees-subscriptions-to-associations-and-bargaining-agents-fees",
  incomeProtection: "https://www.ato.gov.au/individuals-and-families/income-deductions-offsets-and-records/deductions-you-can-claim/cost-of-managing-tax-affairs-and-other-deductions",
  phoneInternet: "https://www.ato.gov.au/individuals-and-families/income-deductions-offsets-and-records/deductions-you-can-claim/phone-internet-and-home-phone-expenses",
  taxAffairs: "https://www.ato.gov.au/individuals-and-families/income-deductions-offsets-and-records/deductions-you-can-claim/cost-of-managing-tax-affairs-and-other-deductions",
  personalSuper: "https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/super/growing-and-keeping-track-of-your-super/how-to-save-more-in-your-super/personal-super-contributions",
  investments: "https://www.ato.gov.au/individuals-and-families/income-deductions-offsets-and-records/deductions-you-can-claim/investment-income-deductions",
  rental: "https://www.ato.gov.au/individuals-and-families/investments-and-assets/residential-rental-properties",
  cgt: "https://www.ato.gov.au/individuals-and-families/investments-and-assets/capital-gains-tax",
  gifts: "https://www.ato.gov.au/individuals-and-families/income-deductions-offsets-and-records/deductions-you-can-claim/gifts-and-donations",
  occupationGuides: "https://www.ato.gov.au/individuals-and-families/income-deductions-offsets-and-records/deductions-you-can-claim/occupation-and-industry-specific-guides",
};

// Occupation picklist → matching ATO occupation guide + typical claims.
export const OCCUPATIONS = {
  office: {
    label: "Office / administration",
    url: ATO.occupationGuides + "/office-workers",
    typical: "Phone & internet, home-office consumables, professional subscriptions.",
  },
  healthcare: {
    label: "Healthcare / medical",
    url: ATO.occupationGuides + "/community-support-and-health-workers",
    typical: "AHPRA/registration fees, agency travel between sites, professional indemnity insurance.",
  },
  trades: {
    label: "Trades / construction",
    url: ATO.occupationGuides + "/building-and-construction-employees",
    typical: "Tools & equipment, protective gear, sun protection for outdoor work.",
  },
  hospitality: {
    label: "Hospitality",
    url: ATO.occupationGuides + "/hospitality-industry-employees",
    typical: "Compulsory uniform & laundry, knives/equipment you supply.",
  },
  education: {
    label: "Education / teaching",
    url: ATO.occupationGuides + "/teacher-and-education-professionals",
    typical: "Excursion costs, teaching resources, professional development.",
  },
  it: {
    label: "IT / technology",
    url: ATO.occupationGuides + "/it-professionals",
    typical: "Home equipment, software subscriptions, work-related phone & internet.",
  },
  transport: {
    label: "Transport / driver",
    url: ATO.occupationGuides + "/truck-drivers",
    typical: "Logbook for work travel, meals on overnight trips, sleeper-cab costs.",
  },
  retail: {
    label: "Retail",
    url: ATO.occupationGuides + "/retail-industry-workers",
    typical: "Compulsory uniform & laundry, product knowledge subscriptions.",
  },
  sales: {
    label: "Sales / marketing",
    url: ATO.occupationGuides + "/sales-and-marketing-managers",
    typical: "Work-related car travel, phone, client-related subscriptions.",
  },
  professional: {
    label: "Professional services",
    url: ATO.occupationGuides,
    typical: "Professional registration/association fees, journals, self-education.",
  },
};

const GENERAL_NOTE = "General information only — check your eligibility with the ATO or a registered tax agent.";

const card = (c) => ({ note: GENERAL_NOTE, ...c });
const money = (n) => "$" + Math.round(n).toLocaleString("en-AU");

/**
 * Build the list of suggestion cards for a profile + residency.
 *
 * profile fields (all optional):
 *   occupation (key of OCCUPATIONS), employmentType ('employee'|'sole-trader'|'mix'),
 *   worksFromHome (bool), wfhHoursPerWeek (number),
 *   usesCarOrTools (bool), wearsUniform (bool), selfEducation (bool),
 *   investments (array of 'shares'|'rental'|'crypto'),
 *   donates (bool), incomeProtection (bool)
 *
 * Returns { threePartTest, residencyNote, cards }.
 */
export function suggestDeductions(profile = {}, residency = "resident", fy) {
  const cards = [];
  const rates = fy.deductionRates;

  // ---- Working from home ----------------------------------------------------
  if (profile.worksFromHome) {
    const hours = Number(profile.wfhHoursPerWeek) || 0;
    const estHours = hours * rates.wfhWeeksPerYear;
    const estDollars = estHours * rates.wfhFixedRatePerHour;
    cards.push(card({
      id: "wfh",
      title: "Working-from-home running costs",
      who: "Anyone who regularly works from home.",
      methods: [
        `Fixed rate method: ${Math.round(rates.wfhFixedRatePerHour * 100)}c per hour worked from home (covers energy, phone, internet, stationery, computer consumables). Needs a record of hours.`,
        "Actual cost method: claim the work-related portion of actual expenses. Needs detailed records and apportionment.",
      ],
      estimate: hours > 0
        ? `Fixed-rate estimate ≈ ${money(estDollars)} (${hours} h/week × ${rates.wfhWeeksPerYear} weeks × ${Math.round(rates.wfhFixedRatePerHour * 100)}c). Adjust weeks for your actual hours.`
        : "Enter your weekly hours to estimate the fixed-rate deduction.",
      estimateValue: hours > 0 ? Math.round(estDollars) : 0,
      proof: "A record of the actual hours worked from home (diary, roster or timesheet) for the whole year.",
      url: ATO.wfh,
    }));
  }

  // ---- Car & tools/equipment ------------------------------------------------
  if (profile.usesCarOrTools) {
    cards.push(card({
      id: "car",
      title: "Work-related car expenses",
      who: "If you use your own car for work travel — not the normal home↔work commute.",
      methods: [
        `Cents-per-km method: ${Math.round(rates.carCentsPerKm * 100)}c per km, up to ${rates.carMaxKm.toLocaleString("en-AU")} km/car (covers running costs incl. depreciation). Needs a reasonable record of work km.`,
        "Logbook method: claim the work-use % of all car costs. Needs a 12-week logbook plus receipts.",
      ],
      estimate: `Cents-per-km cap: ${rates.carMaxKm.toLocaleString("en-AU")} km × ${Math.round(rates.carCentsPerKm * 100)}c = ${money(rates.carMaxKm * rates.carCentsPerKm)} max under this method.`,
      proof: "Diary/logbook of work trips; for the logbook method, a 12-week logbook and expense receipts.",
      url: ATO.car,
    }));
    cards.push(card({
      id: "tools",
      title: "Tools, equipment & technology",
      who: "If you buy your own tools, equipment or tech to do your job.",
      methods: [
        "Items costing $300 or less (and not part of a set): immediate deduction for the work-use portion.",
        "Higher-cost items: claim the decline in value (depreciation) over the asset's effective life.",
      ],
      proof: "Receipts; for higher-cost items, a depreciation schedule and a record of work-use percentage.",
      url: ATO.toolsEquipment,
    }));
  }

  // ---- Uniform / protective clothing ---------------------------------------
  if (profile.wearsUniform) {
    cards.push(card({
      id: "clothing",
      title: "Uniforms, protective gear & laundry",
      who: "If you wear a compulsory/occupation-specific uniform or protective clothing.",
      methods: [
        "Purchase and laundry of compulsory or registered uniforms, hi-vis, steel-caps and other PPE.",
        "Not conventional clothing (e.g. plain black pants/white shirt), even if your employer requires it.",
      ],
      proof: "Receipts for purchases; a reasonable basis for laundry (e.g. $1/load work-only, $0.50 mixed).",
      url: ATO.clothing,
    }));
  }

  // ---- Self-education -------------------------------------------------------
  if (profile.selfEducation) {
    cards.push(card({
      id: "self-education",
      title: "Self-education expenses",
      who: "If your study maintains or improves the skills for your CURRENT job.",
      methods: [
        "Course/tuition fees, textbooks, stationery, some travel and depreciation of study equipment.",
        "Not deductible if the study is to get a new job or start a new field.",
      ],
      proof: "Receipts and evidence the study relates to your current income-earning role.",
      url: ATO.selfEducation,
    }));
  }

  // ---- Occupation-aware extras ---------------------------------------------
  const occ = OCCUPATIONS[profile.occupation];
  if (occ) {
    cards.push(card({
      id: "occupation",
      title: `${occ.label}: occupation-specific claims`,
      who: `Typical for ${occ.label.toLowerCase()} roles.`,
      methods: [occ.typical],
      proof: "Receipts/records for each expense; check the ATO guide for what's specific to your role.",
      url: occ.url,
    }));
  }

  // ---- Always-relevant for most employees ----------------------------------
  cards.push(card({
    id: "fees",
    title: "Union, professional & registration fees",
    who: "Most employees who pay union dues or professional/registration fees.",
    methods: [
      "Union fees, professional association memberships, and mandatory registration fees for your role.",
    ],
    proof: "Invoices or membership statements.",
    url: ATO.unionFees,
  }));

  cards.push(card({
    id: "phone-internet",
    title: "Work-related phone & internet",
    who: "If you use your personal phone/internet for work.",
    methods: ["Claim the work-use portion (e.g. from a representative 4-week usage diary)."],
    proof: "Bills plus a 4-week record establishing your work-use percentage.",
    url: ATO.phoneInternet,
  }));

  cards.push(card({
    id: "subscriptions",
    title: "Subscriptions, journals & memberships",
    who: "If you subscribe to publications or services tied to your role.",
    methods: ["Work-related journals, technical publications, and role-specific subscriptions."],
    proof: "Receipts and a note on how each relates to your work.",
    url: ATO.workRelated,
  }));

  cards.push(card({
    id: "tax-affairs",
    title: "Cost of managing your tax affairs",
    who: "If you pay a registered tax agent or for tax software/advice.",
    methods: ["Tax agent fees and related travel are deductible — generally claimed in the following year."],
    proof: "Agent invoice / software receipt.",
    url: ATO.taxAffairs,
  }));

  cards.push(card({
    id: "personal-super",
    title: "Personal deductible super contributions",
    who: "If you contribute to super from after-tax money and claim a deduction.",
    methods: [
      `Counts toward the ${money(fy.super.concessionalCap)} concessional cap (which also includes employer contributions and salary sacrifice).`,
      "You must lodge a valid 'notice of intent to claim' with your fund and have it acknowledged.",
    ],
    proof: "Acknowledged notice of intent from your super fund.",
    url: ATO.personalSuper,
  }));

  if (profile.incomeProtection) {
    cards.push(card({
      id: "income-protection",
      title: "Income protection insurance premiums",
      who: "If you hold income protection cover OUTSIDE super.",
      methods: [
        "Premiums for income protection held outside super are generally deductible.",
        "Premiums paid inside super, or for life/TPD/trauma cover, are not.",
      ],
      proof: "Insurer's annual premium statement.",
      url: ATO.incomeProtection,
    }));
  }

  // ---- Investments ----------------------------------------------------------
  const investments = profile.investments || [];
  if (investments.includes("shares")) {
    cards.push(card({
      id: "inv-shares",
      title: "Share / ETF investment expenses",
      who: "If you hold shares or ETFs that produce assessable income.",
      methods: [
        "Interest on money borrowed to buy income-producing investments.",
        "Ongoing management/advice fees and the investment-related portion of subscriptions.",
      ],
      proof: "Loan and fee statements; records linking costs to income-producing assets.",
      url: ATO.investments,
    }));
  }
  if (investments.includes("rental")) {
    cards.push(card({
      id: "inv-rental",
      title: "Rental property expenses",
      who: "If you own an income-producing rental property.",
      methods: [
        "Immediately deductible: loan interest, agent fees, council rates, insurance, repairs (restoring, not improving).",
        "Capital, not immediate: improvements and depreciating assets — claimed via capital works / decline in value.",
      ],
      proof: "Loan and agent statements, rates notices, invoices, and a quantity surveyor's depreciation schedule.",
      url: ATO.rental,
    }));
  }
  if (investments.includes("crypto")) {
    cards.push(card({
      id: "inv-crypto",
      title: "Crypto & capital losses",
      who: "If you hold crypto or other CGT assets.",
      methods: [
        "Capital LOSSES can offset capital gains (this reduces CGT — it is not a 'deduction' against your salary).",
        "Unused capital losses carry forward to future years.",
      ],
      proof: "Records of every acquisition and disposal (date, value in AUD, fees).",
      url: ATO.cgt,
    }));
  }

  // ---- Donations ------------------------------------------------------------
  if (profile.donates) {
    cards.push(card({
      id: "donations",
      title: "Gifts & donations",
      who: "If you donate to registered charities.",
      methods: [
        "Gifts of $2 or more to a Deductible Gift Recipient (DGR)-endorsed organisation.",
        "Not deductible if you receive something in return (raffle tickets, dinners, fundraising goods).",
      ],
      proof: "A receipt from the DGR.",
      url: ATO.gifts,
    }));
  }

  return {
    threePartTest: THREE_PART_TEST,
    residencyNote: residencyNote(residency),
    cards,
  };
}

function residencyNote(residency) {
  if (residency === "foreign") {
    return "As a foreign resident, you can only claim deductions against your Australian-sourced income, and you don't get the tax-free threshold or LITO. Keep claims to genuinely work-related Australian items.";
  }
  if (residency === "whm") {
    return "As a working holiday maker, your first $45,000 is taxed at a flat 15%. Deductions generally only reduce tax on income above $45,000, so for many WHMs deductions have limited effect — be realistic about the benefit.";
  }
  return "As an Australian resident you can claim eligible deductions against your assessable income. Deductions reduce your taxable income, lowering tax at your marginal rate.";
}
