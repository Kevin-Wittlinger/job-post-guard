// Draggable floating widget that displays scan results. Uses Shadow DOM for isolation.
// Module pattern: returns { init, update, setIdle } with private state.
const JPGWidget = (function () {
  let shadowRoot = null; // widget's isolated DOM tree
  let expanded = false; // whether panel is expanded
  let currentState = { level: "idle", score: 0, companyName: "", findings: [] }; // current panel data

  // All widget CSS. :host resets inherited page CSS.
  const STYLE = `
    :host { all: initial; }
    .jpg-fab-wrap {
      position: fixed;
      z-index: 2147483647;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      user-select: none;
    }
    .jpg-fab {
      width: 48px; height: 48px; border-radius: 50%;
      background: #121b2e; border: 2px solid #223049;
      display: flex; align-items: center; justify-content: center;
      cursor: pointer; box-shadow: 0 4px 14px rgba(0,0,0,0.4);
      transition: transform 0.15s ease, border-color 0.15s ease;
      font-size: 20px;
    }
    .jpg-fab:hover { transform: scale(1.06); }
    /* Border color indicates risk level: idle/low/medium/high */
    .jpg-fab.idle { border-color: #223049; }
    .jpg-fab.low { border-color: #37d67a; }
    .jpg-fab.medium { border-color: #ffb454; }
    .jpg-fab.high { border-color: #ff4d4d; animation: jpg-pulse 1.6s ease-in-out infinite; }
    @media (prefers-reduced-motion: reduce) { .jpg-fab.high { animation: none; } }
    @keyframes jpg-pulse {
      0%, 100% { box-shadow: 0 4px 14px rgba(255,77,77,0.25); }
      50% { box-shadow: 0 4px 22px rgba(255,77,77,0.65); }
    }
    /* Drag handle shown on hover */
    .jpg-drag-handle {
      position: absolute; top: -9px; left: 50%; transform: translateX(-50%);
      width: 26px; height: 6px; border-radius: 3px; background: #223049;
      cursor: grab; opacity: 0; transition: opacity 0.15s ease;
    }
    .jpg-fab-wrap:hover .jpg-drag-handle { opacity: 1; }
    .jpg-panel {
      position: absolute; bottom: 58px; right: 0;
      width: 280px; max-height: 360px; overflow-y: auto;
      background: #121b2e; border: 1px solid #223049; border-radius: 10px;
      padding: 14px; color: #e7ecf5; box-shadow: 0 8px 24px rgba(0,0,0,0.5);
      display: none; /* toggled via .open class */
    }
    .jpg-panel.open { display: block; }
    .jpg-panel-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
    .jpg-panel-title { font-size: 12px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: #8592aa; }
    .jpg-panel-close { cursor: pointer; color: #8592aa; font-size: 15px; background: none; border: none; padding: 0; line-height: 1; }
    .jpg-panel-close:hover { color: #e7ecf5; }
    .jpg-company { font-size: 13px; font-weight: 700; margin-bottom: 2px; }
    .jpg-score-row { display: flex; align-items: baseline; gap: 6px; margin-bottom: 10px; }
    .jpg-score { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 22px; font-weight: 700; }
    .jpg-verdict { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; }
    .jpg-verdict.low { color: #37d67a; }
    .jpg-verdict.medium { color: #ffb454; }
    .jpg-verdict.high { color: #ff4d4d; }
    .jpg-panel ul { list-style: none; margin: 0; padding: 0; border-top: 1px solid #223049; }
    .jpg-panel li { font-size: 12px; line-height: 1.45; padding: 7px 0; border-bottom: 1px dashed #223049; }
    .jpg-panel li:last-child { border-bottom: none; }
    .jpg-empty-msg { font-size: 12px; color: #8592aa; padding: 8px 0; line-height: 1.5; }
  `;

  // Maps a risk level to the emoji shown on the circular icon.
  function iconFor(level) {
    if (level === "high") return "\u26A0\uFE0F"; // warning sign
    if (level === "medium") return "\u2757"; // heavy exclamation mark
    if (level === "low") return "\u2705"; // green check mark
    return "\uD83D\uDD0D"; // magnifying glass (idle/scanning)
  }

  // Same HTML-escaping trick used in the content scripts - round-trips a
  // string through textContent -> innerHTML so findings text (which
  // ultimately comes from the job posting itself) can't inject HTML.
  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  // The header row (title + close button) shown at the top of the panel
  // regardless of what state it's in - factored out since both the idle and
  // populated branches of render() need it.
  function panelHeader() {
    return `
      <div class="jpg-panel-header">
        <span class="jpg-panel-title">Job Post Guard</span>
        <button class="jpg-panel-close" data-action="close">&times;</button>
      </div>
    `;
  }

  // Redraws icon and panel contents. Respects expand/collapse state.
  function render() {
    if (!shadowRoot) return; // init() not run yet
    const fab = shadowRoot.querySelector(".jpg-fab");
    const panel = shadowRoot.querySelector(".jpg-panel");
    fab.className = `jpg-fab ${currentState.level}`;
    fab.textContent = iconFor(currentState.level);

    if (currentState.level === "idle") {
      panel.innerHTML =
        panelHeader() +
        `<div class="jpg-empty-msg">No job posting open right now. Click a listing to scan it automatically.</div>`;
      return;
    }

    const verdictText =
      currentState.level === "high"
        ? "High risk"
        : currentState.level === "medium"
          ? "Some red flags"
          : "No red flags detected";

    const findingsHtml = currentState.findings.length
      ? `<ul>${currentState.findings.map((f) => `<li>${escapeHtml(f)}</li>`).join("")}</ul>`
      : `<div class="jpg-empty-msg">No findings triggered.</div>`;

    panel.innerHTML = `
      ${panelHeader()}
      <div class="jpg-company">${escapeHtml(currentState.companyName || "This posting")}</div>
      <div class="jpg-score-row">
        <span class="jpg-score">${currentState.score}</span>
        <span class="jpg-verdict ${currentState.level}">${verdictText}</span>
      </div>
      ${findingsHtml}
    `;
  }

  // Toggle panel open/close and persist preference to storage.
  function toggle(forceState) {
    const panel = shadowRoot.querySelector(".jpg-panel");
    expanded = typeof forceState === "boolean" ? forceState : !expanded;
    panel.classList.toggle("open", expanded);
    chrome.storage.local.set({ widgetExpanded: expanded });
  }

  // Make widget draggable by handle. Position persisted from right/bottom edges.
  function makeDraggable(wrap, handle) {
    let dragging = false;
    let startX, startY, startRight, startBottom;

    // On mousedown: remember drag start position in cursor and widget terms.
    handle.addEventListener("mousedown", (e) => {
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      const rect = wrap.getBoundingClientRect();
      startRight = window.innerWidth - rect.right;
      startBottom = window.innerHeight - rect.bottom;
      e.preventDefault(); // prevent text selection while dragging
    });

    // On mousemove: update widget position (measured from right/bottom edges).
    window.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const newRight = Math.max(8, startRight - dx); // clamp to keep visible
      const newBottom = Math.max(8, startBottom - dy);
      wrap.style.right = `${newRight}px`;
      wrap.style.bottom = `${newBottom}px`;
    });

    // On mouseup: persist final position.
    window.addEventListener("mouseup", () => {
      if (!dragging) return;
      dragging = false;
      const rect = wrap.getBoundingClientRect();
      chrome.storage.local.set({
        widgetPosition: {
          right: window.innerWidth - rect.right,
          bottom: window.innerHeight - rect.bottom,
        },
      });
    });
  }

  // Create and inject widget. Safe to call multiple times (idempotent).
  function init() {
    if (document.getElementById("jpg-widget-host")) return; // already injected on this page

    // Host element in page DOM, shadow root provides style isolation.
    const hostEl = document.createElement("div");
    hostEl.id = "jpg-widget-host";
    document.documentElement.appendChild(hostEl);
    shadowRoot = hostEl.attachShadow({ mode: "open" });

    const styleEl = document.createElement("style");
    styleEl.textContent = STYLE;
    shadowRoot.appendChild(styleEl);

    // Widget markup: panel, icon button, drag handle.
    const wrap = document.createElement("div");
    wrap.className = "jpg-fab-wrap";
    wrap.style.right = "24px"; // default position (overridden by storage)
    wrap.style.bottom = "24px"; // saved position exists in storage
    wrap.innerHTML = `
      <div class="jpg-panel"></div>
      <div class="jpg-fab idle">\uD83D\uDD0D</div>
      <div class="jpg-drag-handle" title="Drag to move"></div>
    `;
    shadowRoot.appendChild(wrap);

    const fab = wrap.querySelector(".jpg-fab");
    const handle = wrap.querySelector(".jpg-drag-handle");
    fab.addEventListener("click", () => toggle());
    // Delegated click listener for close button (recreated each render).
    shadowRoot.addEventListener("click", (e) => {
      if (e.target && e.target.dataset && e.target.dataset.action === "close")
        toggle(false);
    });
    makeDraggable(wrap, handle);

    // Restore saved widget position and expand/collapse state.
    chrome.storage.local.get(["widgetPosition", "widgetExpanded"], (data) => {
      if (data.widgetPosition) {
        wrap.style.right = `${data.widgetPosition.right}px`;
        wrap.style.bottom = `${data.widgetPosition.bottom}px`;
      }
      // Default to open; only respect explicit "closed" choice.
      toggle(data.widgetExpanded !== false);
    });

    render();
  }

  // Update widget after analysis completes.
  function update(companyName, result) {
    currentState = {
      level: result.level,
      score: result.score,
      companyName,
      findings: result.findings,
    };
    render();
  }

  // Reset widget when no posting is displayed.
  function setIdle() {
    currentState = { level: "idle", score: 0, companyName: "", findings: [] };
    render();
  }

  // Export public API only.
  return { init, update, setIdle };
})();
