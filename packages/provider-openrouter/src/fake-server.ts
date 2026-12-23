/**
 * A fake OpenRouter for tests: an injected `fetch` that records every request and
 * answers from a script. Nothing here ever touches the network.
 */
export interface FakeRequest {
  url: string;
  method: string;
  /** Header names in lower case. */
  headers: Record<string, string>;
  rawBody: string;
  /** The body parsed as JSON, or null when it is not JSON. */
  body: unknown;
  signal: AbortSignal | undefined;
}

export type FakeAnswer = (request: FakeRequest) => Response | Promise<Response>;

export interface FakeServer {
  fetch: typeof fetch;
  requests: FakeRequest[];
}

export function fakeServer(answer: FakeAnswer): FakeServer {
  const requests: FakeRequest[] = [];
  const fakeFetch: typeof fetch = async (input, init) => {
    const rawBody = typeof init?.body === 'string' ? init.body : '';
    let body: unknown;
    try {
      body = rawBody === '' ? null : (JSON.parse(rawBody) as unknown);
    } catch {
      body = null;
    }
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((value, name) => {
      headers[name] = value;
    });
    const request: FakeRequest = { url: String(input), method: init?.method ?? 'GET', headers, rawBody, body, signal: init?.signal ?? undefined };
    requests.push(request);
    return answer(request);
  };
  return { fetch: fakeFetch, requests };
}

export function jsonAnswer(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** A chat completion in OpenRouter's shape. `content` is sent as JSON text unless it already is a string. */
export function chatAnswer(content: unknown, usage?: Record<string, unknown>): Response {
  return jsonAnswer({
    id: 'gen-fake',
    object: 'chat.completion',
    choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: typeof content === 'string' ? content : JSON.stringify(content) } }],
    ...(usage ? { usage } : {}),
  });
}
