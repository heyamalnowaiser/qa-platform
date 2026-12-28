import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join } from 'node:path';
import { isPicture, isPictureId } from '@qa/workspace';
import { MODELS } from '@qa/provider-openrouter';
import { approvedIds, Busy, checkTest, Engine, type Send } from './engine';
import { checkOrder } from './checks';
import { projectFrom } from './address';
import { takeIn } from './inbox';
import { PERSONAS } from '@qa/personas';
import { runSecrets, scrubStored } from './secrets';
import { isSafeId, pathOf, PING, refusalFor, safeFilePath } from './guard';
import { dataDir, Store, type Project } from './store';

/**
 * QA Platform on the user's own computer. One small web server that serves the same
 * interface as the public site and adds what a public page cannot do: drive a real
 * browser on any address the user names.
 *
 * It listens on 127.0.0.1 only and trusts nobody by default: see ./guard for the rules
 * every request passes. It never sends CORS headers.
 */

const HERE = import.meta.dirname;
const WEB = join(HERE, 'web');
const TOKEN = randomBytes(32).toString('hex');
const MAX_BODY = 6 * 1024 * 1024;
/** Saved work is one text that grows for years; refusing it would lose a person's work. */
const MAX_WORK = 100 * 1024 * 1024;
const IDLE_EXIT_MS = 12 * 60 * 60_000;
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.map': 'application/json; charset=utf-8' };
const COMMON = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin', 'Cache-Control': 'no-store' } as const;

const store = new Store();
const agentSource = readFileSync(join(HERE, 'page-agent.js'), 'utf8');
const engine = new Engine(store, agentSource, readFileSync(join(HERE, 'axe.js'), 'utf8'));
let port = 0;
let lastRequest = Date.now();

class Refused extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { ...COMMON, 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

async function body(req: IncomingMessage, most = MAX_BODY): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > most) throw new Refused(413, 'too-large');
    chunks.push(chunk);
  }
  if (size === 0) return {};
  try {
    const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('not an object');
    return value as Record<string, unknown>;
  } catch {
    throw new Refused(400, 'bad-json');
  }
}

/** Answers as a stream of JSON lines, so the page can follow a job step by step. */
function stream(res: ServerResponse): { send: Send; end: () => void } {
  res.writeHead(200, { ...COMMON, 'Content-Type': 'application/x-ndjson; charset=utf-8' });
  let open = true;
  // The page went away (closed, reloaded): the job it was following is stopped with it.
  res.on('close', () => {
    if (open) void engine.stop();
    open = false;
  });
  return {
    send: (event) => {
      if (open) res.write(`${JSON.stringify(event)}\n`);
    },
    end: () => {
      open = false;
      res.end();
    },
  };
}

/** The project of what the user typed. The app itself is never one. */
function projectFor(typed: unknown): Project {
  const found = projectFrom(typed, port);
  if (typeof found === 'string') throw new Refused(400, found);
  const existing = store.projects().find((project) => project.origin === found.origin && project.startPath === found.startPath);
  if (existing) return existing;
  store.saveProject(found);
  return found;
}

function projectOf(id: string | undefined): Project {
  const project = id && isSafeId(id) ? store.project(id) : null;
  if (!project) throw new Refused(404, 'no-project');
  return project;
}

function state(): Record<string, unknown> {
  const demo = store.work('demo');
  return {
    projects: store.projects(),
    // Files of a project that are there and cannot be read: the project is not in the list, or counts as not explored.
    damaged: store.damaged(),
    busy: engine.busy,
    demoWorkspace: demo.text,
    demoRevision: demo.revision,
    dataDir: dataDir(),
    // AI is prepared and switched off. Nothing here can turn it on.
    ai: { enabled: false, provider: 'OpenRouter', models: MODELS },
  };
}

async function api(req: IncomingMessage, res: ServerResponse, path: string): Promise<void> {
  const method = req.method ?? 'GET';
  const parts = path.split('/').filter(Boolean).slice(1);
  const [head, id, action, extra] = parts;

  if (head === 'ping' && method === 'GET') return json(res, 200, { app: 'qa-platform-local' });
  if (head === 'state' && method === 'GET') return json(res, 200, state());
  if (head === 'stop' && method === 'POST') return json(res, 200, { stopped: await engine.stop() });
  if (head === 'quit' && method === 'POST') {
    json(res, 200, { bye: true });
    setTimeout(() => void shutdown(), 100);
    return;
  }
  if (head === 'workspace' && method === 'PUT' && id) {
    if (id !== 'demo') projectOf(id);
    const { value, base } = await body(req, MAX_WORK);
    if (typeof value !== 'string') throw new Refused(400, 'bad-workspace');
    // Another window saved since this one read the work: neither may write over the other without a word.
    if (typeof base === 'string' && base !== store.revision(id)) throw new Refused(409, 'changed-elsewhere');
    let parsed: unknown;
    try {
      parsed = JSON.parse(value);
    } catch {
      throw new Refused(400, 'bad-workspace');
    }
    // A value that is asked for at every run is never written to disk, whatever the page sent.
    store.saveWorkspace(id, JSON.stringify(scrubStored(parsed)));
    return json(res, 200, { saved: true, revision: store.revision(id) });
  }
  if (head === 'pictures' && id && action) {
    if (id !== 'demo') projectOf(id);
    if (!isPictureId(action)) throw new Refused(400, 'bad-picture');
    if (method === 'GET') return json(res, 200, { value: store.picture(id, action) });
    if (method === 'DELETE') {
      store.removePicture(id, action);
      return json(res, 200, { removed: true });
    }
    if (method !== 'PUT') throw new Refused(405, 'bad-method');
    const { value } = await body(req);
    if (!isPicture(value)) throw new Refused(400, 'bad-picture');
    store.savePicture(id, action, value);
    return json(res, 200, { saved: true });
  }
  if (head !== 'projects') throw new Refused(404, 'not-found');

  if (!id) {
    if (method === 'GET') return json(res, 200, { projects: store.projects() });
    if (method === 'POST') {
      const project = projectFor((await body(req)).url);
      return json(res, 200, { project: store.info(project.id) });
    }
    throw new Refused(405, 'bad-method');
  }
  const project = projectOf(id);

  if (!action) {
    if (method === 'GET') {
      // What the command line or an AI assistant did since the last visit joins the saved work here, before the page reads it.
      takeIn(store, project.id);
      const { text, revision } = store.work(project.id);
      return json(res, 200, { project: store.info(project.id), site: store.site(project.id), workspace: text, revision });
    }
    if (method === 'PATCH') {
      const change = await body(req);
      if (change.writes === 'ask' || change.writes === 'allow') project.writes = change.writes;
      if (typeof change.name === 'string' && change.name.trim().length > 0 && change.name.length <= 80) project.name = change.name.trim();
      store.saveProject(project);
      return json(res, 200, { project: store.info(project.id) });
    }
    if (method === 'DELETE') {
      if (engine.busy) throw new Refused(409, 'busy');
      store.removeProject(project.id);
      return json(res, 200, { removed: true });
    }
    throw new Refused(405, 'bad-method');
  }

  if (action === 'session' && method === 'DELETE') {
    store.removeSession(project.id);
    return json(res, 200, { removed: true });
  }
  if (action === 'runs' && method === 'GET' && extra) return json(res, 200, { run: store.run(project.id, extra) });
  if (method !== 'POST') throw new Refused(405, 'bad-method');
  if (engine.busy) throw new Refused(409, 'busy');

  if (action === 'explore') {
    const { maxPages } = await body(req);
    const out = stream(res);
    await engine.explore(project, typeof maxPages === 'number' ? maxPages : 8, out.send).catch((error: unknown) => out.send({ type: 'error', message: messageOf(error) }));
    return out.end();
  }
  if (action === 'run') {
    const input = await body(req);
    const test = checkTest(input.test, project);
    if (!test) throw new Refused(400, 'bad-test');
    const secrets = runSecrets(input.secrets, test.steps);
    if (!secrets.ok) throw new Refused(400, 'needs-secret');
    const out = stream(res);
    await engine.run(project, test, approvedIds(input.approved, test.steps), input.healing === true, out.send, secrets.values).catch((error: unknown) => out.send({ type: 'error', message: messageOf(error) }));
    return out.end();
  }
  if (action === 'prove') {
    const input = await body(req);
    const test = checkTest(input.test, project);
    if (!test) throw new Refused(400, 'bad-test');
    const secrets = runSecrets(input.secrets, test.steps);
    if (!secrets.ok) throw new Refused(400, 'needs-secret');
    const out = stream(res);
    await engine.prove(project, test, out.send, secrets.values).catch((error: unknown) => out.send({ type: 'error', message: messageOf(error) }));
    return out.end();
  }
  if (action === 'persona') {
    const input = await body(req);
    const test = checkTest(input.test, project);
    const persona = PERSONAS.find((one) => one === input.persona);
    if (!test || !persona) throw new Refused(400, 'bad-test');
    const secrets = runSecrets(input.secrets, test.steps);
    if (!secrets.ok) throw new Refused(400, 'needs-secret');
    const out = stream(res);
    await engine.persona(project, test, persona, out.send, secrets.values).catch((error: unknown) => out.send({ type: 'error', message: messageOf(error) }));
    return out.end();
  }
  if (action === 'failures') {
    const input = await body(req);
    const test = checkTest(input.test, project);
    if (!test) throw new Refused(400, 'bad-test');
    const secrets = runSecrets(input.secrets, test.steps);
    if (!secrets.ok) throw new Refused(400, 'needs-secret');
    const out = stream(res);
    await engine.failures(project, test, out.send, secrets.values).catch((error: unknown) => out.send({ type: 'error', message: messageOf(error) }));
    return out.end();
  }
  if (action === 'twins') {
    const input = await body(req);
    const test = checkTest(input.test, project);
    if (!test) throw new Refused(400, 'bad-test');
    const secrets = runSecrets(input.secrets, test.steps);
    if (!secrets.ok) throw new Refused(400, 'needs-secret');
    const out = stream(res);
    await engine.twins(project, test, out.send, secrets.values).catch((error: unknown) => out.send({ type: 'error', message: messageOf(error) }));
    return out.end();
  }
  if (action === 'check') {
    const order = checkOrder(await body(req));
    if (!order) throw new Refused(400, 'bad-check');
    const out = stream(res);
    await engine.check(project, order, out.send).catch((error: unknown) => out.send({ type: 'error', message: messageOf(error) }));
    return out.end();
  }
  if (action === 'login') {
    await body(req);
    const out = stream(res);
    await engine.login(project, out.send).catch((error: unknown) => out.send({ type: 'error', message: messageOf(error) }));
    return out.end();
  }
  throw new Refused(404, 'not-found');
}

function messageOf(error: unknown): string {
  if (error instanceof Busy) return 'busy';
  return (error instanceof Error ? error.message : String(error)).split('\n')[0]?.slice(0, 300) ?? 'error';
}

function serveFile(res: ServerResponse, urlPath: string, head: boolean): void {
  const relative = safeFilePath(urlPath);
  if (relative === null) throw new Refused(400, 'bad-path');
  let file = join(WEB, relative);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file) || !statSync(file).isFile()) throw new Refused(404, 'not-found');
  const type = TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream';
  let content: Buffer | string = readFileSync(file);
  // Only the app's own first page is given the token; the demo apps and every other file are not.
  const own = file === join(WEB, 'index.html');
  if (own) content = content.toString('utf8').replace('<head>', `<head>\n    <meta name="qa-local" content="${TOKEN}" />`);
  res.writeHead(200, {
    ...COMMON,
    'Content-Type': type,
    // The demo apps run inside the app's own frame. The app itself, which holds the token, is never shown in one.
    'X-Frame-Options': own ? 'DENY' : 'SAMEORIGIN',
  });
  res.end(head ? undefined : content);
}

const server = createServer((req, res) => {
  lastRequest = Date.now();
  const path = pathOf(req.url);
  if (path === null) {
    req.resume();
    return json(res, 400, { error: 'bad-path' });
  }
  const header = (name: string): string | undefined => {
    const value = req.headers[name];
    return Array.isArray(value) ? value[0] : value;
  };
  const refusal = refusalFor({ method: req.method ?? 'GET', path: path, host: header('host'), origin: header('origin'), fetchSite: header('sec-fetch-site'), token: header('x-qa-token'), contentType: header('content-type') }, { port, token: TOKEN });
  if (refusal) {
    req.resume();
    return json(res, 403, { error: refusal });
  }
  const work = path === PING || path.startsWith('/api/') ? api(req, res, path) : Promise.resolve().then(() => serveFile(res, path, req.method === 'HEAD'));
  work.catch((error: unknown) => {
    if (res.headersSent) return res.end();
    if (error instanceof Refused) return json(res, error.status, { error: error.code });
    console.error(messageOf(error));
    json(res, 500, { error: 'server-error' });
  });
});

const stateFile = join(dataDir(), 'server.json');

async function shutdown(): Promise<void> {
  await engine.close();
  rmSync(stateFile, { force: true });
  server.close();
  process.exit(0);
}

function listen(candidate: number, triesLeft: number): void {
  server.once('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EADDRINUSE' && triesLeft > 0) return listen(candidate + 1, triesLeft - 1);
    console.error(`QA Platform could not start: ${error.message}`);
    process.exit(1);
  });
  // 127.0.0.1 only: other computers on the network cannot reach it at all.
  server.listen(candidate, '127.0.0.1', () => {
    port = candidate;
    writeFileSync(stateFile, JSON.stringify({ port, pid: process.pid, startedAt: Date.now() }));
    console.warn(`QA Platform is running at http://127.0.0.1:${port}/`);
  });
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
setInterval(() => {
  if (!engine.busy && Date.now() - lastRequest > IDLE_EXIT_MS) void shutdown();
}, 60_000).unref();

listen(Number(process.env.QA_PORT) || 4817, 20);
