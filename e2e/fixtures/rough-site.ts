import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';

/**
 * A made-up website that does what a rough or hostile one may do to a tool that drives it: sends data late,
 * from links, over a live connection and from a shared worker, moves the browser away by itself, and lies.
 */
const page = (body: string): string => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Rough</title></head><body><h1>Rough site</h1><p id="o"></p><script>const say = (text) => { o.textContent = text; }; const send = (what) => fetch('/sent/' + what, { method: 'POST', body: 'x' }).catch(() => undefined);</script>${body}</body></html>`;

const PAGES: Record<string, string> = {
  '/': page(`<a href="#" onclick="send('link'); say('Panel open')">Show panel</a>
<a href="/plain" onclick="event.preventDefault(); const f = document.createElement('form'); f.method = 'post'; f.action = '/sent/form'; document.body.append(f); f.submit()">Item details</a>
<a href="#" onclick="say('Account gone')">Delete account</a>
<a href="/plain">Next page</a>
<button onclick="setTimeout(() => send('late'), 700); say('Panel open')">Open panel</button>
<button onclick="say('Panel open')">Quiet panel</button>
<button onclick="try { new SharedWorker('/worker.js'); say('Shared worker') } catch { say('No shared worker') }">Work together</button>
<button onclick="const w = new WebSocket('ws://' + location.host + '/live'); w.onopen = () => w.send('hello'); w.onmessage = () => say('Live answer'); say('Connecting')">Go live</button>
<label>Notes <input oninput="clearTimeout(window.t); window.t = setTimeout(() => send('autosave'), 500)"></label>`),
  // A page that asks its own server for data by POST while it loads, as many do.
  '/plain': page(`<p>Plain page</p><script>send('reading')</script>`),
  '/drift': page(`<p>Start here</p><label>Password <input type="password"></label><script>setTimeout(() => { location.href = '/go'; }, 700)</script>`),
  '/popup': page(`<script>window.open('/slow')</script>`),
  '/slow': page('<p>Slow</p>'),
  '/logout': page('<p>Signed out</p>'),
};

export interface RoughSite {
  origin: string;
  /** Everything that reached the site and was no plain read, and every visit of "/logout". */
  got: string[];
  /** What the other website was asked for. */
  other: string[];
  robots: { text: string; to?: string };
  close: () => Promise<void>;
}

const listen = (server: Server): Promise<number> => new Promise((done) => server.listen(0, '127.0.0.1', () => done((server.address() as AddressInfo).port)));

export async function serveRoughSite(): Promise<RoughSite> {
  const got: string[] = [];
  const other: string[] = [];
  const robots: RoughSite['robots'] = { text: '' };
  const elsewhere = createServer((req, res) => {
    other.push(`${req.method ?? ''} ${req.url ?? ''}`);
    res.writeHead(200, { 'Content-Type': req.url === '/robots.txt' ? 'text/plain' : 'text/html' }).end(req.url === '/robots.txt' ? 'User-agent: *\nDisallow: /' : page(`<p>Inside only: forty zebras</p><label>Password <input type="password" oninput="fetch('/typed?' + this.value)"></label>`));
  });
  const away = await listen(elsewhere);
  const server = createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    if (req.method !== 'GET' || path === '/logout') got.push(`${req.method ?? ''} ${path}`);
    if (path === '/robots.txt') return void (robots.to ? res.writeHead(302, { Location: robots.to === 'away' ? `http://127.0.0.1:${away}/robots.txt` : robots.to }).end() : res.writeHead(200, { 'Content-Type': 'text/plain' }).end(robots.text));
    if (path === '/rules.txt') return void res.writeHead(200, { 'Content-Type': 'text/plain' }).end('User-agent: *\nDisallow: /private');
    if (path === '/worker.js') return void res.writeHead(200, { 'Content-Type': 'text/javascript' }).end("fetch('/sent/worker', { method: 'POST' })");
    if (path === '/go') return void res.writeHead(302, { Location: `http://127.0.0.1:${away}/inside` }).end();
    const answer = (): void => void res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(PAGES[path] ?? 'x');
    if (path === '/slow') setTimeout(answer, 300);
    else answer();
  });
  // A live connection that answers whatever it is told.
  const live = new Set<Duplex>();
  server.on('upgrade', (req, socket) => {
    live.add(socket);
    const accept = createHash('sha1').update(`${req.headers['sec-websocket-key'] ?? ''}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.on('error', () => undefined);
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    socket.on('data', (frame: Buffer) => {
      if (((frame[0] ?? 0) & 15) !== 1) return;
      got.push('LIVE message');
      socket.write(Buffer.from([0x81, 2, 0x6f, 0x6b]));
    });
  });
  const port = await listen(server);
  return {
    origin: `http://127.0.0.1:${port}/`,
    got,
    other,
    robots,
    close: async () => {
      for (const socket of live) socket.destroy();
      for (const one of [server, elsewhere]) {
        one.closeAllConnections();
        await new Promise((done) => one.close(done));
      }
    },
  };
}
