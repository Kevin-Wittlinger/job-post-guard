// popup.js
// Popup script that queries background.js for the current tab's scan result and displays it.

// Map risk level to ring color.
function levelColor(level) {
  if (level === "high") return "#ff4d4d";
  if (level === "medium") return "#ffb454";
  return "#37d67a";
}

// Build SVG circular score dial (ring shows score as percentage).
function dialSvg(score, level) {
  const r = 26; // ring radius in SVG units
  const circumference = 2 * Math.PI * r; // full ring length
  // Offset shifts where dash pattern starts; offset to (100-score)% hides score%.
  const offset = circumference * (1 - score / 100);
  const color = levelColor(level);
  return `
    <svg width="64" height="64" viewBox="0 0 64 64">
      <circle cx="32" cy="32" r="${r}" fill="none" stroke="#223049" stroke-width="6" />
      <circle cx="32" cy="32" r="${r}" fill="none" stroke="${color}" stroke-width="6"
        stroke-dasharray="${circumference}" stroke-dashoffset="${offset}"
        stroke-linecap="round" transform="rotate(-90 32 32)" />
    </svg>
  `;
  // Ring starts at top (12 o'clock), not SVG's default 3 o'clock.
}

// Escape HTML using DOM's textContent -> innerHTML (used throughout codebase).
function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// Render popup content from { companyName, result } object or null.
function render(data) {
  const content = document.getElementById("content");

  if (!data) {
    content.innerHTML = `<div class="jpg-empty">No job posting detected on this page yet.<br/>Open a LinkedIn or Indeed job listing.</div>`;
    return;
  }

  const { companyName, result } = data;
  const verdictText =
    result.level === "high"
      ? "High risk"
      : result.level === "medium"
        ? "Some red flags"
        : "No red flags detected";

  const findingsHtml = result.findings.length
    ? `<ul class="jpg-findings">${result.findings.map((f) => `<li>${escapeHtml(f)}</li>`).join("")}</ul>`
    : "";

  content.innerHTML = `
    <div class="jpg-meter">
      <div class="jpg-dial">${dialSvg(result.score, result.level)}</div>
      <div>
        <div class="jpg-company">${escapeHtml(companyName || "This posting")}</div>
        <div class="jpg-verdict jpg-verdict-${result.level}">${verdictText}</div>
        <div class="jpg-dial-label">Score ${result.score} / 100</div>
      </div>
    </div>
    ${findingsHtml}
  `;
}

// On popup open: get active tab and query background.js for its scan result.
chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  const tab = tabs[0];
  if (!tab) {
    render(null);
    return;
  }
  chrome.runtime.sendMessage(
    { type: "GET_TAB_RESULT", tabId: tab.id },
    (data) => {
      render(data);
    },
  );
});
