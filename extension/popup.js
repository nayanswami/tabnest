const endpointEl = document.getElementById("endpoint");
const tokenEl = document.getElementById("token");
const statusEl = document.getElementById("status");

chrome.storage.local.get(["endpoint", "token"]).then(({ endpoint, token }) => {
  endpointEl.value = endpoint || "https://tabcollection.lovable.app/api/public/live-tabs";
  tokenEl.value = token || "";
});

document.getElementById("save").addEventListener("click", async () => {
  await chrome.storage.local.set({
    endpoint: endpointEl.value.trim(),
    token: tokenEl.value.trim(),
  });
  chrome.runtime.sendMessage({ type: "pushNow" });
  statusEl.textContent = "Saved. Pushing tabs…";
  setTimeout(() => (statusEl.textContent = ""), 2000);
});

document.getElementById("push").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "pushNow" });
  statusEl.textContent = "Pushed.";
  setTimeout(() => (statusEl.textContent = ""), 1500);
});
