/* api.ts — typed fetch client for the F1 Fastify engine (localhost:3001).
   All hooks build on `apiFetch`. Errors are normalized to ApiError so the
   error-UX taxonomy (toast/inline/full-screen) can branch on status. */

export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:3001";

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;
  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  return send<T>(path, {
    ...init,
    headers: {
      // Only declare a JSON body when one is actually sent — otherwise a
      // body-less POST/PUT (e.g. tour generate, refresh, reindex) trips
      // Fastify's "Body cannot be empty when content-type is application/json".
      ...(init?.body != null ? { "content-type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  });
}

/** POST a FormData body. No content-type header on purpose: fetch derives
    `multipart/form-data; boundary=…` from the FormData itself. */
export async function uploadFetch<T>(path: string, form: FormData): Promise<T> {
  return send<T>(path, { method: "POST", body: form });
}

async function send<T>(path: string, init: RequestInit): Promise<T> {
  const res = await request(path, init);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** fetch + error normalisation; resolves only for an ok response. */
async function request(path: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, init);
  } catch (e) {
    // network failure / API down → full-screen error candidate
    throw new ApiError(
      `Cannot reach the DevDigest engine at ${API_BASE}. Is the API running?`,
      0,
      "network_error",
      e
    );
  }

  if (!res.ok) {
    let code: string | undefined;
    let message = `${res.status} ${res.statusText}`;
    let details: unknown;
    try {
      const body = await res.json();
      if (body?.error) {
        code = body.error.code;
        message = body.error.message ?? message;
        details = body.error.details;
      }
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(message, res.status, code, details);
  }
  return res;
}

/** POST a JSON body and return the binary response (e.g. a zip); same error normalisation. */
export async function downloadFetch(path: string, body?: unknown): Promise<Blob> {
  const res = await request(path, {
    method: "POST",
    headers: body != null ? { "content-type": "application/json" } : {},
    body: body != null ? JSON.stringify(body) : undefined,
  });
  return res.blob();
}

export const api = {
  get: <T>(path: string) => apiFetch<T>(path),
  post: <T>(path: string, body?: unknown) =>
    apiFetch<T>(path, { method: "POST", body: body ? JSON.stringify(body) : undefined }),
  put: <T>(path: string, body?: unknown) =>
    apiFetch<T>(path, { method: "PUT", body: body ? JSON.stringify(body) : undefined }),
  patch: <T>(path: string, body?: unknown) =>
    apiFetch<T>(path, { method: "PATCH", body: body ? JSON.stringify(body) : undefined }),
  del: <T>(path: string) => apiFetch<T>(path, { method: "DELETE" }),
  /** Multipart POST (file upload); same error normalisation as the rest. */
  upload: <T>(path: string, form: FormData) => uploadFetch<T>(path, form),
  /** JSON POST that returns a Blob (zip export). */
  download: (path: string, body?: unknown) => downloadFetch(path, body),
};
