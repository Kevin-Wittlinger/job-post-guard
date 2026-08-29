// detector.js
// Pure heuristic functions for analyzing job postings (no DOM access for easy testing).

// Suspicious TLDs commonly used for phishing/scam sites.
const SUSPICIOUS_TLDS = [
  "tk",
  "ml",
  "ga",
  "cf",
  "gq",
  "top",
  "xyz",
  "club",
  "work",
  "click",
  "link",
  "loan",
  "win",
  "review",
  "party",
  "gdn",
  "men",
  "date",
  "download",
];

// URL shorteners hide real destination domains (common phishing tactic).
const URL_SHORTENERS = [
  "bit.ly",
  "tinyurl.com",
  "t.co",
  "is.gd",
  "cutt.ly",
  "rebrand.ly",
  "goo.gl",
  "ow.ly",
  "buff.ly",
  "shorte.st",
  "adf.ly",
  "tiny.cc",
  "rb.gy",
];

// Executable file extensions that would download and run on user's computer.
const EXECUTABLE_EXTENSIONS = [
  ".exe",
  ".scr",
  ".bat",
  ".cmd",
  ".msi",
  ".apk",
  ".jar",
  ".vbs",
  ".js.zip",
  ".iso",
];

// Phrases indicating the poster wants to move communication off-platform.
const OFF_PLATFORM_PHRASES = [
  "whatsapp",
  "telegram",
  "signal app",
  "text me at",
  "personal gmail",
  "contact me directly at",
  "message me on hangouts",
  "wickr",
];

// Phrases requesting payment before legitimate hiring has occurred.
const PAYMENT_PHRASES = [
  "processing fee",
  "training fee",
  "purchase your own equipment",
  "starter kit fee",
  "activation fee",
  "pay for your background check",
  "wire transfer",
  "gift card",
  "cash app",
  "zelle payment",
  "deposit check",
];

// Phrases requesting sensitive personal/financial information too early.
const PERSONAL_INFO_PHRASES = [
  "social security number",
  "ssn",
  "date of birth and ssn",
  "bank account and routing",
  "routing number",
  "copy of your driver's license",
  "copy of your passport",
  "credit card number",
  "scan of your id",
];

// Phrases using high-pressure or false urgency tactics.
const URGENCY_PHRASES = [
  "no interview required",
  "no interview needed",
  "start immediately, no experience",
  "hired on the spot",
  "limited spots, apply now",
  "urgent hiring",
  "same day offer",
];

// Levenshtein distance: minimum edits needed to transform one string to another.
// Catches typosquatted domains like "arnazon.com".
function levenshtein(a, b) {
  const m = a.length,
    n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  // Base cases: empty string requires i or j insertions.
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      // Match cost 0, otherwise 1 for substitution.
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      // Take minimum of delete, insert, or substitute.
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost,
      );
    }
  }
  return dp[m][n];
}

// Extract registrable domain from hostname (e.g., careers.amazon.com -> amazon.com).
function getRegistrableDomain(hostname) {
  const parts = hostname
    .toLowerCase()
    .replace(/^www\./, "")
    .split(".");
  if (parts.length <= 2) return parts.join(".");
  return parts.slice(-2).join(".");
}

// Check if company name matches a known impersonation target. Returns key and domains or null.
function findKnownCompany(companyNameRaw) {
  if (!companyNameRaw) return null;
  const name = companyNameRaw.trim().toLowerCase();
  // Exact match first (fast path)
  if (KNOWN_COMPANIES[name]) return { name, domains: KNOWN_COMPANIES[name] };
  // Contains-match for variations (e.g., "Amazon Logistics" -> "amazon").
  for (const key of Object.keys(KNOWN_COMPANIES)) {
    if (name.includes(key)) return { name: key, domains: KNOWN_COMPANIES[key] };
  }
  return null;
}

// Check if domain is a typosquat/lookalike of legitimate company domain.
function isLookalikeDomain(domain, legitDomains) {
  const d = getRegistrableDomain(domain);
  // "Second-level domain" - the part before the TLD, e.g. "amaz0n-jobs" out
  // of "amaz0n-jobs.xyz". Then split that on any non-alphanumeric character
  // (hyphens, etc.) so "amaz0n-jobs" becomes ["amaz0n", "jobs"] - this lets
  // us check each meaningful chunk independently below.
  const dSld = d.split(".")[0];
  const dTokens = dSld.split(/[^a-z0-9]+/i).filter(Boolean);

  for (const legit of legitDomains) {
    if (d === legit) return false; // exact match is legitimate
    const legitSld = legit.split(".")[0];

    // Single character swap catches many typosquats.
    const distFull = levenshtein(d, legit);
    if (distFull > 0 && distFull <= 2) return true;

    // Same company name under different TLD is suspicious.
    if (dTokens.includes(legitSld) && d !== legit) return true;

    // A token within the domain is a near-miss of the legit name
    // (amaz0n-jobs.xyz -> token "amaz0n" is distance 1 from "amazon", even
    // though the full string "amaz0n-jobs.xyz" is far from "amazon.com").
    for (const token of dTokens) {
      if (token === legitSld) continue;
      const minLen = Math.min(token.length, legitSld.length);
      if (minLen < 4) continue; // ignore short tokens
      const dist = levenshtein(token, legitSld);
      if (dist > 0 && dist <= 2) return true;
    }
  }
  return false;
}

// Extract email addresses from text.
function extractEmails(text) {
  const re = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  return text.match(re) || [];
}

// Return phrases from list that appear in text (case-insensitive).
function containsAny(text, phrases) {
  const lower = text.toLowerCase();
  return phrases.filter((p) => lower.includes(p));
}

/**
 * Analyze a job posting and return risk score (0-100), level, and findings.
 * @param {Object} posting
 * @param {string} posting.companyName
 * @param {string} posting.descriptionText
 * @param {Array<{href: string, text: string}>} posting.links
 * @param {string} [posting.applyUrl]
 * @returns {{score: number, level: 'low'|'medium'|'high', findings: string[]}}
 */
function analyzePosting(posting) {
  // Accumulate findings and score (clamped to 0-100).
  const findings = [];
  let score = 0;

  const {
    companyName,
    descriptionText = "",
    links = [],
    applyUrl = "",
  } = posting;
  const known = findKnownCompany(companyName);

  // Check for company impersonation (only if company is known).
  if (known) {
    const emails = extractEmails(descriptionText);
    for (const email of emails) {
      const domain = email.split("@")[1];
      if (!domain) continue;
      const registrable = getRegistrableDomain(domain);
      // Legit domain found; this email is fine.
      const isLegit = known.domains.some((d) => registrable === d);
      if (isLegit) continue;

      // Not legit - assess how suspicious.
      if (GENERIC_EMAIL_DOMAINS.includes(registrable)) {
        // Free email from company recruiter - common impersonation.
        findings.push(
          `Posting claims to be from ${companyName}, but the contact email (${email}) uses a free provider (${registrable}) instead of an official company address.`,
        );
        score += 35;
      } else if (isLookalikeDomain(registrable, known.domains)) {
        // Lookalike domain is a stronger signal of intentional impersonation.
        findings.push(
          `Contact email domain "${registrable}" closely resembles ${companyName}'s real domain but doesn't match - a common impersonation tactic.`,
        );
        score += 45;
      } else {
        // Some other unrelated domain - still suspicious but less targeted.
        findings.push(
          `Contact email (${email}) does not match any known official domain for ${companyName}.`,
        );
        score += 20;
      }
    }

    // Check the "Apply" link domain against known company domains.
    if (applyUrl) {
      try {
        const applyHost = new URL(applyUrl).hostname;
        const applyDomain = getRegistrableDomain(applyHost);
        const isLegit = known.domains.some((d) => applyDomain === d);
        if (!isLegit && isLookalikeDomain(applyDomain, known.domains)) {
          findings.push(
            `The "Apply" link goes to "${applyDomain}", a lookalike of ${companyName}'s real domain.`,
          );
          score += 40;
        }
      } catch (e) {
        // Skip malformed URLs.
      }
    }
  }

  // Check links in description for malicious patterns.
  for (const link of links) {
    let host;
    try {
      host = new URL(link.href).hostname;
    } catch (e) {
      continue; // not a real URL, skip it
    }
    const registrable = getRegistrableDomain(host);
    const tld = registrable.split(".").pop();

    if (URL_SHORTENERS.includes(registrable)) {
      findings.push(
        `Link uses a URL shortener (${registrable}), which can hide the real destination.`,
      );
      score += 15;
    }
    if (SUSPICIOUS_TLDS.includes(tld)) {
      findings.push(
        `Link points to a domain with a TLD (.${tld}) commonly abused for scam/malware sites.`,
      );
      score += 15;
    }
    if (
      EXECUTABLE_EXTENSIONS.some((ext) => link.href.toLowerCase().endsWith(ext))
    ) {
      // Direct executable download is high-confidence malware.
      findings.push(
        `Link points directly to a downloadable executable file (${link.href}).`,
      );
      score += 65;
    }
    if (/^\d{1,3}(\.\d{1,3}){3}/.test(host)) {
      // Raw IP addresses dodge domain-based blocklists.
      findings.push(
        `Link uses a raw IP address instead of a domain name (${host}), often used to evade detection.`,
      );
      score += 30;
    }
    if (link.href.includes("@") && /https?:\/\/[^/]*@/.test(link.href)) {
      // The userinfo@ trick: http://real.com@evil.com navigates to evil.com.
      findings.push(
        `Link uses an "@" trick that can make it look like it points somewhere other than its real destination.`,
      );
      score += 35;
    }
    // Check if link text claims a trusted domain but goes elsewhere.
    const textDomainMatch = link.text.match(
      /([a-z0-9-]+\.(com|org|net|edu|gov))/i,
    );
    if (textDomainMatch) {
      const claimedDomain = getRegistrableDomain(textDomainMatch[1]);
      if (claimedDomain !== registrable) {
        findings.push(
          `Link text says "${textDomainMatch[1]}" but actually points to "${registrable}".`,
        );
        score += 30;
      }
    }
  }

  // Check description text for red-flag phrases.
  const offPlatform = containsAny(descriptionText, OFF_PLATFORM_PHRASES);
  if (offPlatform.length) {
    findings.push(
      `Asks to move communication off-platform early (mentions: ${offPlatform.join(", ")}).`,
    );
    score += 15;
  }
  const payment = containsAny(descriptionText, PAYMENT_PHRASES);
  if (payment.length) {
    findings.push(
      `Mentions upfront payment, fees, or unusual payment methods (${payment.join(", ")}).`,
    );
    score += 40;
  }
  const personalInfo = containsAny(descriptionText, PERSONAL_INFO_PHRASES);
  if (personalInfo.length) {
    findings.push(
      `Requests sensitive personal information before any formal hiring step (${personalInfo.join(", ")}).`,
    );
    score += 45;
  }
  const urgency = containsAny(descriptionText, URGENCY_PHRASES);
  if (urgency.length) {
    findings.push(
      `Uses high-pressure/urgency language typical of scam postings (${urgency.join(", ")}).`,
    );
    score += 10;
  }

  // Clamp score to 0-100 and map to risk level.
  score = Math.min(score, 100);
  let level = "low";
  if (score >= 60) level = "high";
  else if (score >= 25) level = "medium";

  return { score, level, findings };
}
