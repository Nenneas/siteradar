/**
 * SiteRadar Side Panel — MV3 service worker.
 * Opens the side panel on toolbar icon click and broadcasts the active tab (url + title).
 */

export interface ActiveTabInfo {
  tabId: number | null;
  url: string;
  title: string;
  auditable: boolean;
}

const INTERNAL_SCHEMES = /^(chrome|chrome-extension|chrome-search|chrome-untrusted|edge|about|devtools|view-source|brave|opera|moz-extension|file):/i;

export function isAuditableUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  if (INTERNAL_SCHEMES.test(url)) return false;
  return /^https?:\/\//i.test(url);
}

function toInfo(tab: chrome.tabs.Tab | undefined): ActiveTabInfo {
  const url = tab?.url || tab?.pendingUrl || "";
  return {
    tabId: tab?.id ?? null,
    url,
    title: tab?.title || "",
    auditable: isAuditableUrl(url),
  };
}

async function getActiveTab(): Promise<ActiveTabInfo> {
  try {
    const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (tabs[0]) return toInfo(tabs[0]);
    const fallback = await chrome.tabs.query({ active: true, currentWindow: true });
    return toInfo(fallback[0]);
  } catch {
    return toInfo(undefined);
  }
}

async function broadcastActiveTab(): Promise<void> {
  const tab = await getActiveTab();
  try {
    await chrome.runtime.sendMessage({ type: "ACTIVE_TAB_CHANGED", tab });
  } catch {
    // No open side panel listening — ignore.
  }
}

function enablePanelOnActionClick(): void {
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((err: unknown) => console.warn("[SiteRadar] setPanelBehavior failed", err));
}

enablePanelOnActionClick();
chrome.runtime.onInstalled.addListener(enablePanelOnActionClick);
chrome.runtime.onStartup.addListener(enablePanelOnActionClick);

chrome.tabs.onActivated.addListener(() => {
  void broadcastActiveTab();
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (!tab.active) return;
  if (changeInfo.status === "complete" || changeInfo.url !== undefined || changeInfo.title !== undefined) {
    void broadcastActiveTab();
  }
});

chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId !== chrome.windows.WINDOW_ID_NONE) void broadcastActiveTab();
});

chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  const msg = message as { type?: string } | null;
  if (msg?.type === "GET_ACTIVE_TAB") {
    getActiveTab().then(sendResponse, () => sendResponse(toInfo(undefined)));
    return true; // async response
  }
  return false;
});
