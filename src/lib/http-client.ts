/**
 * Browser-side JSON request helper. It always settles — success, API error, network failure or
 * timeout — so a UI waiting on it can never stay in a loading state forever.
 */
export type JsonResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; code: string; message: string };

const DEFAULT_TIMEOUT_MS = 30_000;

function fallbackMessage(status: number) {
  if (status === 429) return "Too many requests. Please wait a moment and try again.";
  if (status === 503) return "The service is temporarily unavailable. Please try again shortly.";
  if (status >= 500) return "Something went wrong on our side. Please try again.";
  return "The request could not be completed.";
}

export async function requestJson<T = unknown>(
  url: string,
  options: { method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; body?: unknown; timeoutMs?: number } = {},
): Promise<JsonResult<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: options.method ?? "GET",
      headers: options.body === undefined ? undefined : { "content-type": "application/json" },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: "no-store",
      signal: controller.signal,
    });
    const data: unknown = await res.json().catch(() => null);
    if (res.ok) return { ok: true, status: res.status, data: data as T };
    const error = (data as { error?: { code?: string; message?: string } } | null)?.error;
    return { ok: false, status: res.status, code: error?.code ?? `http_${res.status}`, message: error?.message ?? fallbackMessage(res.status) };
  } catch {
    return controller.signal.aborted
      ? { ok: false, status: 0, code: "timeout", message: "The server took too long to respond. Please try again." }
      : { ok: false, status: 0, code: "network_error", message: "Couldn't reach the server. Check your connection and try again." };
  } finally {
    clearTimeout(timer);
  }
}
