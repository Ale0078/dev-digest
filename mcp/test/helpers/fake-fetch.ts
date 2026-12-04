/** Scripted `fetch` for adapter tests. Records URL + init of every call. */
export interface FakeReply {
  status?: number;
  body?: unknown;
  /** Raw body text (overrides `body`), e.g. to simulate non-JSON. */
  text?: string;
  headers?: Record<string, string>;
}

export function fakeFetch(handler: (url: string, init: RequestInit) => FakeReply | Error) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init: init ?? {} });
    const r = handler(url, init ?? {});
    if (r instanceof Error) throw r;
    return new Response(r.text ?? JSON.stringify(r.body ?? null), {
      status: r.status ?? 200,
      headers: { 'content-type': 'application/json', ...(r.headers ?? {}) },
    });
  }) as typeof fetch;
  return { fn, calls };
}
