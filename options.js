// options.js
// Options page for managing custom company/domain entries stored in chrome.storage.local.

// Fetch custom companies from storage and render the table.
function loadCompanies() {
  chrome.storage.local.get(["customCompanies"], (data) => {
    renderRows(data.customCompanies || {});
  });
}

// Redraw company table from { name: [domains] } object.
function renderRows(companies) {
  const tbody = document.getElementById("company-rows");
  const names = Object.keys(companies);
  if (!names.length) {
    tbody.innerHTML = `<tr><td colspan="3" style="color:#8592aa;">No custom companies added yet.</td></tr>`;
    return;
  }
  tbody.innerHTML = names
    .map(
      (name) => `
      <tr>
        <td>${escapeHtml(name)}</td>
        <td>${companies[name].map(escapeHtml).join(", ")}</td>
        <td><button class="jpg-remove" data-name="${escapeHtml(name)}">Remove</button></td>
      </tr>`,
    )
    .join("");

  // Re-attach click handlers after re-render (innerHTML destroyed old elements).
  tbody.querySelectorAll(".jpg-remove").forEach((btn) => {
    btn.addEventListener("click", () => removeCompany(btn.dataset.name));
  });
}

// Escape HTML so user-entered company names can't break table.
function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// Delete company entry from storage and re-render.
function removeCompany(name) {
  chrome.storage.local.get(["customCompanies"], (data) => {
    const companies = data.customCompanies || {};
    delete companies[name];
    chrome.storage.local.set({ customCompanies: companies }, () => {
      renderRows(companies);
      setStatus("Removed.");
    });
  });
}

// Show confirmation message that fades after 2.5 seconds.
function setStatus(msg) {
  const el = document.getElementById("status");
  el.textContent = msg;
  setTimeout(() => (el.textContent = ""), 2500);
}

// Handle form submission for adding new company.
document.getElementById("add-form").addEventListener("submit", (e) => {
  e.preventDefault(); // prevent full-page form submission
  const nameInput = document.getElementById("company-name");
  const domainInput = document.getElementById("company-domain");
  const name = nameInput.value.trim().toLowerCase();
  // Strip scheme and path from URL if user pasted full URL.
  const domain = domainInput.value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");

  if (!name || !domain) return;

  chrome.storage.local.get(["customCompanies"], (data) => {
    const companies = data.customCompanies || {};
    // Add new domain to company (de-duplicated via Set).
    companies[name] = companies[name]
      ? [...new Set([...companies[name], domain])]
      : [domain];
    chrome.storage.local.set({ customCompanies: companies }, () => {
      renderRows(companies);
      nameInput.value = "";
      domainInput.value = "";
      setStatus("Added. It will apply to postings loaded after this.");
    });
  });
});

// Populate the table as soon as the page's script runs.
loadCompanies();
