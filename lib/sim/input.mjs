// Touches, buttons and keys, sent to a simulator through idb-companion's gRPC `hid` stream, and what is on its screen
// (the accessibility tree); one companion per simulator, so several can run and be used at once.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { COMPANION_BIN, DEVICE_SET, NODE_DIR, PROTO_FILE } from './config.mjs';
import { freePort } from './ports.mjs';
import { assertUdid } from './sim.mjs';
import { keycodesFor } from '../../shared/keys.js';
import { ORIENTATIONS } from '../../shared/orientation.js';

const CONNECT_TIMEOUT_MS = 20_000;
const RETRY_MS = 300;
const BUTTONS = ['HOME', 'LOCK', 'SIDE_BUTTON', 'SIRI', 'VOLUME_UP', 'VOLUME_DOWN'];

let grpcModule = null;
function loadGrpc() {
  if (grpcModule) return grpcModule;
  const require = createRequire(join(NODE_DIR, 'package.json'));
  const grpc = require('@grpc/grpc-js');
  const loader = require('@grpc/proto-loader');
  const definition = loader.loadSync(PROTO_FILE, { keepCase: true, longs: Number, enums: String, defaults: true, oneofs: true });
  grpcModule = { grpc, idb: grpc.loadPackageDefinition(definition).idb };
  return grpcModule;
}

/** The running companions, one per simulator: udid → { udid, process, client, ready: Promise, screen }. */
const companions = new Map();
/** The touch currently held down per simulator: an open hid call. */
const gestures = new Map();

function describe(client) {
  return new Promise((resolve, reject) => {
    client.describe({}, { deadline: Date.now() + 3000 }, (error, response) => (error ? reject(error) : resolve(response)));
  });
}

async function waitForCompanion(client) {
  const until = Date.now() + CONNECT_TIMEOUT_MS;
  for (;;) {
    try {
      return await describe(client);
    } catch (error) {
      if (Date.now() > until) throw new Error(`idb-companion antwoordt niet: ${error.message}`);
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
    }
  }
}

function startCompanion(udid) {
  stopCompanion(udid);
  const entry = { udid, process: null, client: null, screen: null, ready: null };
  entry.ready = freePort().then((port) => {
    if (companions.get(udid) !== entry) throw new Error('idb-companion is vervangen.');
    const { grpc, idb } = loadGrpc();
    entry.process = spawn(COMPANION_BIN, ['--udid', udid, '--device-set-path', DEVICE_SET, '--grpc-port', String(port), '--log-level', 'info'], { stdio: 'ignore' });
    entry.process.on('exit', () => { if (companions.get(udid) === entry) companions.delete(udid); });
    entry.client = new idb.CompanionService(`127.0.0.1:${port}`, grpc.credentials.createInsecure(), { 'grpc.max_receive_message_length': 32 * 1024 * 1024 });
    return waitForCompanion(entry.client);
  }).then((response) => {
    entry.screen = response.target_description?.screen_dimensions ?? null;
    return entry;
  });
  entry.ready.catch(() => { if (companions.get(udid) === entry) stopCompanion(udid); });
  companions.set(udid, entry);
  return entry;
}

/** Stops the companion of simulator `udid` (when it shuts down). */
export function stopCompanion(udid) {
  const entry = companions.get(udid);
  if (!entry) return;
  gestures.delete(udid);
  entry.client?.close();
  entry.process?.kill();
  companions.delete(udid);
}

export function stopAllCompanions() {
  for (const udid of [...companions.keys()]) stopCompanion(udid);
}

/** The companion for this simulator, started when needed. */
export function companionFor(udid) {
  assertUdid(udid);
  return (companions.get(udid) ?? startCompanion(udid)).ready;
}

/** Screen size in points and pixels, e.g. { width_points: 402, height_points: 874, width: 1206, … }. */
export async function screenOf(udid) {
  return (await companionFor(udid)).screen;
}

const touchEvent = (x, y, direction) => ({ press: { action: { touch: { point: { x, y } } }, direction } });

function openHid(client) {
  return client.hid((error) => { if (error) console.error('[input] hid:', error.message); });
}

/** phase: 'down' | 'move' | 'up', x/y in points. */
export async function touch(udid, phase, x, y) {
  if (![x, y].every(Number.isFinite)) throw new Error('x en y moeten getallen zijn.');
  const { client } = await companionFor(udid);
  if (phase === 'down') {
    gestures.get(udid)?.end();
    const gesture = openHid(client);
    gestures.set(udid, gesture);
    gesture.write(touchEvent(x, y, 'DOWN'));
    return;
  }
  const gesture = gestures.get(udid);
  if (!gesture) return; // a move or up without a down (e.g. after a restart): ignore
  if (phase === 'move') {
    gesture.write(touchEvent(x, y, 'DOWN'));
    return;
  }
  gesture.write(touchEvent(x, y, 'UP'));
  gesture.end();
  gestures.delete(udid);
}

/** A whole tap or swipe (for agents), in points: down, the moves in between over `ms`, up. */
export async function gesture(udid, from, to = from, ms = 0) {
  const steps = to === from ? 0 : Math.max(4, Math.round(ms / 16));
  await touch(udid, 'down', from.x, from.y);
  for (let i = 1; i <= steps; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, ms / steps));
    await touch(udid, 'move', from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps);
  }
  await new Promise((resolve) => setTimeout(resolve, steps ? 30 : 60));
  await touch(udid, 'up', to.x, to.y);
}

const AX_TRIES = 4;
const AX_RETRY_MS = 1500;

/**
 * What is on screen as idb's accessibility tree reads it: the flat list of elements (label, type, frame in points).
 * Just after booting (or while an app opens) there is no frontmost app yet: it tries again a few times.
 */
export async function accessibility(udid) {
  const { client } = await companionFor(udid);
  const read = () => new Promise((resolve, reject) => {
    client.accessibility_info({ format: 'LEGACY' }, { deadline: Date.now() + 15_000 }, (error, response) => (error ? reject(error) : resolve(response.json)));
  });
  for (let attempt = 1; ; attempt += 1) {
    try {
      const parsed = JSON.parse((await read()) || '[]');
      return Array.isArray(parsed) ? parsed : [parsed];
    } catch (error) {
      if (attempt >= AX_TRIES || !/frontmost/i.test(error.message)) throw new Error(`De UI-boom lezen lukte niet: ${error.details || error.message}`);
      await new Promise((resolve) => setTimeout(resolve, AX_RETRY_MS));
    }
  }
}

/** One complete HID sequence (button or key press) on its own call. */
async function sendEvents(udid, events) {
  const { client } = await companionFor(udid);
  await new Promise((resolve, reject) => {
    const call = client.hid((error) => (error ? reject(error) : resolve()));
    for (const event of events) call.write(event);
    call.end();
  });
}

export async function pressButton(udid, button) {
  if (!BUTTONS.includes(button)) throw new Error(`Onbekende knop: ${button}`);
  const press = (direction) => ({ press: { action: { button: { button } }, direction } });
  await sendEvents(udid, [press('DOWN'), press('UP')]);
}

/** The orientation each simulator was last turned to here: a simulator can't be asked (CoreDevice says no). */
const orientations = new Map();

/** The device's orientation: 'PORTRAIT', 'LANDSCAPE_LEFT', 'PORTRAIT_UPSIDE_DOWN' or 'LANDSCAPE_RIGHT'. */
export function getOrientation(udid) {
  assertUdid(udid);
  return orientations.get(udid) || 'PORTRAIT';
}

/**
 * Turns the device to `orientation` (one of ORIENTATIONS), as rotating a real one: an orientation event in the HID
 * stream (idb's set_orientation call is refused for simulators).
 */
export async function setOrientation(udid, orientation) {
  if (!ORIENTATIONS.includes(orientation)) throw new Error(`Onbekende stand: ${orientation}`);
  await sendEvents(udid, [{ orientation: { orientation } }]);
  orientations.set(udid, orientation);
}

/** keycodes: USB HID usages, pressed in order and released in reverse (so [SHIFT, A] gives "A"). */
export async function pressKeys(udid, keycodes) {
  if (!Array.isArray(keycodes) || keycodes.length === 0 || !keycodes.every((k) => Number.isInteger(k) && k > 0 && k < 256)) {
    throw new Error('keycodes moet een lijst HID-codes zijn.');
  }
  const key = (keycode, direction) => ({ press: { action: { key: { keycode } }, direction } });
  await sendEvents(udid, [...keycodes.map((k) => key(k, 'DOWN')), ...[...keycodes].reverse().map((k) => key(k, 'UP'))]);
}

/** Types `text` into the focused field, key by key (characters a US keyboard has; a newline is Enter). */
export async function typeText(udid, text) {
  const codes = [...String(text)].map((ch) => keycodesFor({ key: ch === '\n' ? 'Enter' : ch }));
  const missing = [...String(text)].find((_, i) => !codes[i]);
  if (missing !== undefined) throw new Error(`Dit teken kan niet getypt worden: ${JSON.stringify(missing)}`);
  for (const keycodes of codes) await pressKeys(udid, keycodes);
}
