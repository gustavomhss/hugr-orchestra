// The test invokes Chrome's native tab zoom API in this isolated extension worker.
// It does not inject scripts or CSS into the production page.
chrome.runtime.onInstalled.addListener(() => undefined)
