// Service worker that receives scan results from content scripts,
// stores the latest result per tab, and sends notifications for high-risk postings.

const tabResults = new Map(); // tabId -> { site, companyName, url, result, updatedAt }
const notifiedUrls = new Set(); // URLs already notified

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Content script reporting scan results.
  if (message.type === "POSTING_ANALYZED" && sender.tab) {
    const tabId = sender.tab.id;
    tabResults.set(tabId, {
      site: message.site,
      companyName: message.companyName,
      url: message.url,
      result: message.result,
      updatedAt: Date.now(),
    });

    // Notify only once per URL and only for high-risk postings.
    if (message.result.level === "high" && !notifiedUrls.has(message.url)) {
      notifiedUrls.add(message.url);
      chrome.notifications.create(`jpg-${tabId}-${Date.now()}`, {
        type: "basic",
        iconUrl: "icons/icon128.png",
        title: "Job Post Guard: possible scam posting",
        message: `"${message.companyName || "This posting"}" scored ${message.result.score}/100 for scam risk. Click the extension icon for details.`,
        priority: 2,
      });
    }
    // Return true to keep message channel open.
    sendResponse({ ok: true });
    return true;
  }

  // Popup querying the latest result for the current tab.
  if (message.type === "GET_TAB_RESULT") {
    sendResponse(tabResults.get(message.tabId) || null);
    return true;
  }
});

// Clean up results when a tab closes.
chrome.tabs.onRemoved.addListener((tabId) => {
  tabResults.delete(tabId);
});

// Clear stale results when a tab starts loading to avoid showing old scores.
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === "loading") {
    tabResults.delete(tabId);
  }
});
