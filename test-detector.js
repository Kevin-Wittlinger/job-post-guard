// Unit tests for detector.js. Run with: node test-detector.js

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ctx = { URL };
vm.createContext(ctx);
vm.runInContext(
  fs.readFileSync(path.join(__dirname, "companies.js"), "utf8"),
  ctx,
  { filename: "companies.js" },
);
vm.runInContext(
  fs.readFileSync(path.join(__dirname, "detector.js"), "utf8"),
  ctx,
  { filename: "detector.js" },
);

function analyze(posting) {
  ctx.__posting = posting;
  return vm.runInContext("analyzePosting(__posting)", ctx);
}

let passed = 0;
let failed = 0;

function check(name, actualCondition, details) {
  if (actualCondition) {
    passed++;
    console.log(`  \u2713 ${name}`);
  } else {
    failed++;
    console.log(`  \u2717 ${name}`);
    if (details) console.log(`      ${details}`);
  }
}

function section(title) {
  console.log(`\n${title}`);
}

// ---- Case 1: clean, legitimate posting ----
section("Clean posting from a real, known company");
{
  const r = analyze({
    companyName: "Rockefeller Capital Management",
    descriptionText:
      "We are seeking a Summer Analyst for our Information Security team. This is a paid internship based in New York. Apply through our official careers portal.",
    links: [
      { href: "https://rockco.com/careers/123", text: "View on rockco.com" },
    ],
    applyUrl: "https://rockco.com/careers/123",
  });
  check(
    "scored low risk",
    r.level === "low",
    `got level=${r.level} score=${r.score}`,
  );
  check("no findings", r.findings.length === 0, JSON.stringify(r.findings));
}

// ---- Case 2: impersonation via free email provider ----
section("Impersonation: known company + Gmail contact");
{
  const r = analyze({
    companyName: "Amazon",
    descriptionText:
      "Contact our recruiter at hr.amazon.jobs@gmail.com to proceed.",
    links: [],
    applyUrl: "",
  });
  check(
    "scored medium or high",
    r.level !== "low",
    `got level=${r.level} score=${r.score}`,
  );
  check(
    "flags the generic email domain",
    r.findings.some((f) => f.includes("gmail.com")),
    JSON.stringify(r.findings),
  );
}

// ---- Case 3: impersonation via lookalike domain ----
section("Impersonation: typosquatted apply link");
{
  const r = analyze({
    companyName: "Amazon",
    descriptionText: "Great opportunity at Amazon.",
    links: [],
    applyUrl: "http://amaz0n-jobs.xyz/apply",
  });
  check(
    "scored medium or high",
    r.level !== "low",
    `got level=${r.level} score=${r.score}`,
  );
  check(
    "flags the lookalike domain",
    r.findings.some((f) => f.toLowerCase().includes("lookalike")),
    JSON.stringify(r.findings),
  );
}

// ---- Case 4: URL shortener link ----
section("Malicious link: URL shortener");
{
  const r = analyze({
    companyName: "",
    descriptionText: "Click below to begin onboarding.",
    links: [{ href: "http://bit.ly/xyz123", text: "Onboarding portal" }],
    applyUrl: "",
  });
  check(
    "flags the shortener",
    r.findings.some((f) => f.includes("shortener")),
    JSON.stringify(r.findings),
  );
}

// ---- Case 5: direct executable link ----
section("Malicious link: direct executable download");
{
  const r = analyze({
    companyName: "",
    descriptionText: "Download our onboarding tool to continue.",
    links: [
      {
        href: "http://example-hr-tools.com/setup.exe",
        text: "Download setup tool",
      },
    ],
    applyUrl: "",
  });
  check(
    "scored high",
    r.level === "high",
    `got level=${r.level} score=${r.score}`,
  );
  check(
    "flags the executable",
    r.findings.some((f) => f.includes("executable")),
    JSON.stringify(r.findings),
  );
}

// ---- Case 6: raw IP address link ----
section("Malicious link: raw IP address instead of domain");
{
  const r = analyze({
    companyName: "",
    descriptionText: "Fill out your details here.",
    links: [{ href: "http://192.168.1.44/apply-now", text: "Apply now" }],
    applyUrl: "",
  });
  check(
    "flags the raw IP",
    r.findings.some((f) => f.includes("IP address")),
    JSON.stringify(r.findings),
  );
}

// ---- Case 7: mismatched anchor text vs actual domain ----
section("Malicious link: anchor text doesn't match destination");
{
  const r = analyze({
    companyName: "",
    descriptionText: "See the listing for details.",
    links: [
      {
        href: "http://totally-different-site.com/x",
        text: "View on linkedin.com",
      },
    ],
    applyUrl: "",
  });
  check(
    "flags the mismatch",
    r.findings.some((f) => f.includes("actually points to")),
    JSON.stringify(r.findings),
  );
}

// ---- Case 8: payment / fee request ----
section("Content red flag: upfront payment request");
{
  const r = analyze({
    companyName: "",
    descriptionText:
      "Before we can proceed, please pay a small processing fee to activate your account.",
    links: [],
    applyUrl: "",
  });
  check(
    "flags the payment request",
    r.findings.some((f) => f.includes("upfront payment")),
    JSON.stringify(r.findings),
  );
}

// ---- Case 9: personal info request (SSN, bank) ----
section("Content red flag: sensitive personal info requested early");
{
  const r = analyze({
    companyName: "",
    descriptionText:
      "To proceed with onboarding, please provide your social security number and routing number.",
    links: [],
    applyUrl: "",
  });
  check(
    "flags personal info request",
    r.findings.some((f) => f.includes("sensitive personal information")),
    JSON.stringify(r.findings),
  );
}

// ---- Case 10: urgency / no-interview language ----
section("Content red flag: urgency language");
{
  const r = analyze({
    companyName: "",
    descriptionText:
      "Hired on the spot, no interview required, start immediately.",
    links: [],
    applyUrl: "",
  });
  check(
    "flags urgency language",
    r.findings.some((f) => f.includes("urgency")),
    JSON.stringify(r.findings),
  );
}

// ---- Case 11: combined scam should hit "high", not just "medium" ----
section("Combined scam signals -> high risk");
{
  const r = analyze({
    companyName: "Amazon",
    descriptionText:
      "Urgent hiring, no interview required. Contact hr.amazon.jobs@gmail.com. Send your social security number and bank account and routing number. A small processing fee applies before we can start you.",
    links: [{ href: "http://bit.ly/amz-onboard", text: "Onboarding portal" }],
    applyUrl: "http://amaz0n-jobs.xyz/apply",
  });
  check(
    "scored high",
    r.level === "high",
    `got level=${r.level} score=${r.score}`,
  );
}

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed > 0 ? 1 : 0);
