// Same-origin when the API serves the built frontend (port 8000);
// cross-origin to the dev server (port 3000).
const isBrowser = typeof window !== "undefined";
const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ??
  (isBrowser && window.location.port !== "3000" ? "" : "http://localhost:8000");

function authHeaders(): Record<string, string> {
  if (!isBrowser) return {};
  try {
    const t = window.localStorage.getItem("pa_api_token");
    return t ? { Authorization: `Bearer ${t}` } : {};
  } catch {
    return {};
  }
}

export async function api<T>(path: string, opts?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...authHeaders() },
    ...opts,
  });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = body.detail ?? JSON.stringify(body);
    } catch {
      /* not json */
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const apiGet = <T>(path: string) => api<T>(path);
export const apiPost = <T>(path: string, body?: unknown) =>
  api<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
export const apiPatch = <T>(path: string, body?: unknown) =>
  api<T>(path, { method: "PATCH", body: body === undefined ? undefined : JSON.stringify(body) });
export const apiDelete = <T>(path: string) => api<T>(path, { method: "DELETE" });

// Attachments
export async function apiUpload<T>(path: string, file: File): Promise<T> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: authHeaders(),
    body: form,
  });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = body.detail ?? JSON.stringify(body);
    } catch { /* not json */ }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export function attachmentUrl(attId: string): string {
  if (!isBrowser) return `${API_BASE}/api/attachments/${attId}/raw`;
  try {
    const t = window.localStorage.getItem("pa_api_token");
    return t ? `${API_BASE}/api/attachments/${attId}/raw?token=${encodeURIComponent(t)}` : `${API_BASE}/api/attachments/${attId}/raw`;
  } catch {
    return `${API_BASE}/api/attachments/${attId}/raw`;
  }
}
