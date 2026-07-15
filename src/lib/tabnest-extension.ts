export const TABNEST_EXTENSION_VERSION = "1.1.1";

export type TabNestExtensionResponse<T = unknown> = {
  ok?: boolean;
  version?: string;
  windows?: T;
  log?: T;
  error?: string;
};

export function sendExtensionMessage<T = TabNestExtensionResponse>(payload: unknown, timeoutMs = 1800): Promise<T> {
  if (typeof window === "undefined") return Promise.reject(new Error("Browser extension unavailable"));
  const requestId = `tabnest-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      window.removeEventListener("message", onMessage);
      reject(new Error("TabNest extension did not respond"));
    }, timeoutMs);

    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const message = event.data;
      if (!message || message.__tabnest !== true || message.from !== "extension" || message.requestId !== requestId) return;
      window.clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      resolve(message.response as T);
    };

    window.addEventListener("message", onMessage);
    window.postMessage({ __tabnest: true, from: "app", requestId, payload }, window.location.origin);
  });
}