(() => {
  if (!location.hostname.endsWith("jobright.ai")) return;
  if (window.__JR_INJECTED_BY_EXT__) return;
  window.__JR_INJECTED_BY_EXT__ = true;

  const s = document.createElement("script");
  s.src = chrome.runtime.getURL("inject.js");
  s.async = false;
  (document.head || document.documentElement).appendChild(s);
})();
