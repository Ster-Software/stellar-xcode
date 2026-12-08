// The simulators' local HTTP server (a panel's MJPEG picture needs an address): starts the user's simulators
// headless, streams their screens, passes touches and keys on and follows their logs, for every panel at once.
// It runs inside the extension's own process: main.mjs starts it with
// startBridge() and stops it with stop() when Stellar stops the extension. The panel finds it through the extension
// (useExtension().call('bridge')), not by searching ports.
import { createServer } from 'node:http';
import { BRIDGE_APP, BRIDGE_HOST } from './config.mjs';
import { acquireLock, findRunningBridge, listenOnFreePort, releaseLock } from './ports.mjs';
import { getOrientation, pressButton, pressKeys, setOrientation, stopAllCompanions, touch } from './input.mjs';
import { runSetup, setupProgress } from './setup.mjs';
import { assertUdid } from './sim.mjs';
import * as controller from './controller.mjs';
import { serveStream, stopAllStreams } from './stream.mjs';
import { logsSince, stopAllLogs } from './logs.mjs';

const BRIDGE_VERSION = 2;
/**
 * After a simulator's panel says goodbye: that simulator stops (when Stellar booted it) unless a panel, in any window,
 * or an agent uses it again within this time. Stellar also unloads a panel that goes behind another tab (the same
 * goodbye as closing it), so this is long enough for a tab switch. The server keeps running as long as the extension.
 */
const GOODBYE_GRACE_MS = 10 * 60_000;
const MAX_BODY_BYTES = 16 * 1024;

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) { reject(new Error('Te groot verzoek.')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) { resolve({}); return; }
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(new Error('Ongeldige JSON.')); }
    });
    req.on('error', reject);
  });
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

const goodbyes = new Map(); // udid → timer

/** Simulator `udid` (or, without one, every one: an agent at work) is used: a pending goodbye no longer counts. */
export function keepAlive(udid = null) {
  for (const [key, timer] of goodbyes) {
    if (udid && key !== udid) continue;
    clearTimeout(timer);
    goodbyes.delete(key);
  }
}

function goodbye(udid) {
  if (!udid) return;
  clearTimeout(goodbyes.get(udid));
  const timer = setTimeout(() => { goodbyes.delete(udid); controller.shutdownIfOwn(udid).catch(() => {}); }, GOODBYE_GRACE_MS);
  timer.unref?.();
  goodbyes.set(udid, timer);
}

const udidOf = (value) => assertUdid(String(value || ''));

const routes = {
  'GET /status': () => controller.status().then((s) => ({ ...s, app: BRIDGE_APP, bridge: BRIDGE_VERSION })),
  'POST /setup': () => { runSetup(); return setupProgress(); },
  'POST /start': async (body) => { await controller.start(udidOf(body.udid)); return {}; },
  'POST /shutdown': async (body) => { await controller.shutdown(udidOf(body.udid)); return {}; },
  'POST /delete': async (body) => { await controller.remove(udidOf(body.udid)); return {}; },
  'POST /appearance': async (body) => { await controller.setAppearance(udidOf(body.udid), body.appearance); return {}; },
  'POST /touch': async ({ udid, phase, x, y }) => {
    if (!['down', 'move', 'up'].includes(phase)) throw new Error('phase moet down, move of up zijn.');
    await touch(udidOf(udid), phase, x, y);
    return {};
  },
  'POST /button': async ({ udid, button }) => { await pressButton(udidOf(udid), button); return {}; },
  'POST /keys': async ({ udid, keycodes }) => { await pressKeys(udidOf(udid), keycodes); return {}; },
  'GET /orientation': (_body, url) => ({ orientation: getOrientation(udidOf(url.searchParams.get('udid'))) }),
  'POST /orientation': async ({ udid, orientation }) => { await setOrientation(udidOf(udid), orientation); return { orientation }; },
  'GET /logs': (_body, url) => logsSince(udidOf(url.searchParams.get('udid')), Number(url.searchParams.get('since'))),
};

/**
 * Only Stellar may drive the bridge: its views run in Stellar's own page, which sends `Origin: null` (the installed
 * app, file://) or a loopback origin (Stellar in development, http://localhost:<port>). Requests from web pages on
 * the internet are refused, so a website can't boot simulators or tap on them. Tools like curl send no Origin.
 */
const LOOPBACK_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
export const allowedOrigin = (origin) => origin === undefined || origin === 'null' || LOOPBACK_ORIGIN.test(origin);

const server = createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (!allowedOrigin(origin)) { send(res, 403, { ok: false, error: 'Origin niet toegestaan.' }); return; }
  res.setHeader('Access-Control-Allow-Origin', origin ?? 'null');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  const url = new URL(req.url, `http://${BRIDGE_HOST}`);
  const udid = url.searchParams.get('udid');
  if (req.method === 'POST' && url.pathname === '/bye') {
    goodbye(udid);
    res.writeHead(204);
    res.end();
    return;
  }
  if (udid) keepAlive(udid);
  try {
    if (req.method === 'GET' && url.pathname === '/stream') {
      serveStream(url.searchParams.get('udid'), res);
      return;
    }
    const route = routes[`${req.method} ${url.pathname}`];
    if (!route) { send(res, 404, { ok: false, error: 'Niet gevonden.' }); return; }
    const body = req.method === 'POST' ? await readBody(req) : {};
    if (body.udid) keepAlive(String(body.udid));
    send(res, 200, { ok: true, data: await route(body, url) });
  } catch (error) {
    console.error(`[bridge] ${req.method} ${url.pathname}:`, error.message);
    send(res, 400, { ok: false, error: error.message });
  }
});

let url = null;

/**
 * Starts the server on the first free port of its range: `{ url, own }`. Another bridge that runs already (the old
 * panel's, started in a terminal) is used instead: `own` false.
 */
export async function startBridge() {
  if (url) return { url, own: true };
  if (!acquireLock()) {
    const running = await findRunningBridge();
    if (!running) throw new Error('Een andere simulator-bridge houdt het slot vast, maar antwoordt niet.');
    return { url: `http://${BRIDGE_HOST}:${running}`, own: false };
  }
  const port = await listenOnFreePort(server);
  server.on('error', (error) => console.error('[bridge]', error));
  url = `http://${BRIDGE_HOST}:${port}`;
  console.log(`Simulator-bridge draait op ${url}.`);
  return { url, own: true };
}

/** Where the server runs (null before startBridge). */
export const bridgeUrl = () => url;

/**
 * Stops the server, its streams, logs and companions and the lock (deactivate). The simulators keep running, as
 * Android's emulators do: they survive a restart of the extension, and their panels pick them up again.
 */
export async function stopBridge() {
  if (!url) return;
  url = null;
  for (const timer of goodbyes.values()) clearTimeout(timer);
  goodbyes.clear();
  server.closeAllConnections();
  const closed = new Promise((resolve) => { server.close(() => resolve()); });
  releaseLock();
  stopAllStreams();
  stopAllLogs();
  stopAllCompanions();
  await closed;
}
