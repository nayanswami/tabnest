window.addEventListener("message", (event) => {
  if (event.source !== window) return;
  if (event.origin !== window.location.origin) return;
  const message = event.data;
  if (!message || message.__tabnest !== true || message.from !== "app") return;
  chrome.runtime.sendMessage(message.payload, (response) => {
    if (!message.requestId) return;
    const err = chrome.runtime.lastError?.message;
    window.postMessage(
      {
        __tabnest: true,
        from: "extension",
        requestId: message.requestId,
        response: err ? { ok: false, error: err } : response,
      },
      window.location.origin,
    );
  });
});