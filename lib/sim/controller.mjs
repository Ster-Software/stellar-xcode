// The user's simulators (Xcode's own, the same as in Xcode), for the panels, the sidebar and the agents: as many as
// you start, each by its udid, with its own boot progress; making, stopping and removing one, and its screen size and
// appearance. The same for every project and window: the extension runs once. Only what Stellar booted is ever
// stopped by Stellar on its own (after its panel closed); a simulator Xcode started is left alone.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { HOME_DIR, STATE_FILE } from './config.mjs';
import { companionFor, stopCompanion } from './input.mjs';
import { setupChecks, setupProgress } from './setup.mjs';
import {
  KINDS, KIND_OF_FAMILY, PLATFORM_OF_KIND, boot as bootDevice, createDevice, deleteDevice, freeName, getAppearance, listDeviceTypes, listDevices, listRuntimes,
  setAppearance as applyAppearance, shutdown as shutdownDevice,
} from './sim.mjs';
import { stopStream, streamGeneration } from './stream.mjs';
import { stopLogs } from './logs.mjs';

let state = { last: null }; // the simulator used last: what agents get when none runs
let loaded = false;
const work = new Map(); // udid (or the name of one being made) → { busy: 'starting' | 'stopping', boot: { phase } | null }
const booted = new Set(); // what Stellar booted: only these does it stop by itself
const details = new Map(); // udid → { screen, appearance, loading }
const listeners = new Set();

/** `fn()` whenever a simulator starts or stops, or a boot phase changes. */
export function onChange(fn) {
  listeners.add(fn);
  return { dispose: () => listeners.delete(fn) };
}

function changed() {
  for (const fn of listeners) {
    try { fn(); } catch { /* a listener's problem */ }
  }
}

function setWork(key, next) {
  if (next) work.set(key, next);
  else work.delete(key);
  changed();
}

async function loadState() {
  if (loaded) return;
  loaded = true;
  try {
    state = { ...state, ...JSON.parse(await readFile(STATE_FILE, 'utf8')) };
  } catch {
    // first run
  }
}

async function saveState(next) {
  state = { ...state, ...next };
  await mkdir(HOME_DIR, { recursive: true });
  await writeFile(STATE_FILE, JSON.stringify(state, null, 2));
}

/** Screen size and appearance of a running simulator: they take seconds to read, so they fill in on a later status. */
function detailsOf(udid) {
  const known = details.get(udid);
  if (!known) {
    const entry = { screen: null, appearance: null, loading: true };
    details.set(udid, entry);
    Promise.all([companionFor(udid).then((c) => c.screen).catch(() => null), getAppearance(udid)])
      .then(([screen, appearance]) => { details.set(udid, { screen, appearance, loading: false }); });
    return entry;
  }
  if (!known.loading && !known.appearance) {
    // SpringBoard wasn't up yet the first time: ask again.
    details.set(udid, { ...known, loading: true });
    getAppearance(udid).then((appearance) => details.set(udid, { ...details.get(udid), appearance, loading: false }));
  }
  return known;
}

/** The simulators with what people read: model, OS and kind; iPhones first (KINDS), newest OS first, then by name. */
async function simulators() {
  const [devices, runtimes, types] = await Promise.all([listDevices(), listRuntimes(), listDeviceTypes()]);
  return devices.map((d) => {
    const runtime = runtimes.find((r) => r.id === d.runtime);
    const type = types.find((ty) => ty.id === d.model);
    const doing = work.get(d.udid);
    const shown = d.booted ? detailsOf(d.udid) : null;
    return {
      udid: d.udid,
      name: d.name,
      model: type?.name || d.model.split('.').pop().replace(/-/g, ' '),
      kind: type?.kind || 'phone',
      os: runtime?.name || d.runtime.split('.').pop().replace(/-(\d+)-(\d+)$/, ' $1.$2'),
      platform: runtime?.platform || null,
      booted: d.booted && !doing,
      busy: doing?.busy || null,
      boot: doing?.boot || null,
      // Points, as the companion reports them; else the model's pixels over its scale.
      screen: shown?.screen?.width_points
        ? { width: shown.screen.width_points, height: shown.screen.height_points }
        : type?.screen ? { width: Math.round(type.screen.width / type.screen.scale), height: Math.round(type.screen.height / type.screen.scale) } : null,
      appearance: shown?.appearance || null,
    };
  }).filter((s) => s.platform)
    .sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || b.os.localeCompare(a.os, undefined, { numeric: true }) || a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/**
 * Everything the panels and the sidebar show: whether simulators can run at all (and the setup), the simulators with
 * how each is doing, those being made, and the stream's generation (a panel reconnects when it goes up).
 */
export async function status() {
  await loadState();
  const checks = await setupChecks();
  const ready = Boolean(checks.platform && checks.xcode && checks.companion && checks.grpc);
  const base = { ready, checks, setup: setupProgress(), stream: streamGeneration() };
  if (!checks.xcode) return { ...base, simulators: [], making: [] };
  const list = await simulators();
  const making = [...work.entries()].filter(([key]) => !list.some((s) => s.udid === key)).map(([name, doing]) => ({ name, ...doing }));
  return { ...base, simulators: list, making };
}

async function findSimulator(udid) {
  const found = (await listDevices()).find((d) => d.udid === udid);
  if (!found) throw new Error('Deze simulator bestaat niet (meer).');
  return found;
}

/** Starts simulator `udid` (others keep running) and waits until its home screen is up. */
export async function start(udid) {
  await loadState();
  const sim = await findSimulator(udid);
  if (sim.booted && !work.has(udid)) { await saveState({ last: udid }); return udid; }
  const doing = work.get(udid);
  if (doing) throw new Error(doing.busy === 'starting' ? 'Deze simulator start al.' : 'Deze simulator stopt nog.');
  setWork(udid, { busy: 'starting', boot: { phase: 'Starting' } });
  try {
    await bootDevice(udid, (phase) => setWork(udid, { busy: 'starting', boot: { phase } }));
    booted.add(udid);
    details.delete(udid);
    await saveState({ last: udid });
    return udid;
  } finally {
    setWork(udid, null);
  }
}

/**
 * Makes a new simulator ({ name, type, runtime }, as the wizard gives it); resolves with its udid. While it is made it
 * shows under its name (status().making). Starting it is up to the caller (in its panel).
 */
export async function make({ name, type, runtime }) {
  const clean = String(name || '').trim();
  setWork(clean, { busy: 'starting', boot: { phase: 'Creating' } });
  try {
    return await createDevice(clean, type, runtime);
  } finally {
    setWork(clean, null);
  }
}

/** Shuts simulator `udid` down. */
export async function shutdown(udid) {
  const sim = await findSimulator(udid);
  if (!sim.booted) return;
  setWork(udid, { busy: 'stopping', boot: null });
  try {
    stopStream(udid);
    stopLogs(udid);
    stopCompanion(udid);
    await shutdownDevice(udid);
    booted.delete(udid);
    details.delete(udid);
  } finally {
    setWork(udid, null);
  }
}

/** Shuts down what Stellar booted and still runs (⌘P Simulator: afsluiten, and the extension stopping). */
export async function shutdownOwn() {
  await Promise.all([...booted].map((udid) => shutdown(udid).catch(() => {})));
}

/** Shuts simulator `udid` down when Stellar booted it (its panel closed a while ago). */
export async function shutdownIfOwn(udid) {
  if (booted.has(udid)) await shutdown(udid);
}

/** Removes simulator `udid` with its apps and data (stopping it first when it runs). */
export async function remove(udid) {
  await shutdown(udid);
  await deleteDevice(udid);
  changed();
}

export async function setAppearance(udid, appearance) {
  await applyAppearance(udid, appearance);
  details.set(udid, { ...(details.get(udid) || { screen: null, loading: false }), appearance });
}

/**
 * The simulator an agent means without naming one: a running one (the last used of those), else the last used, else
 * the first iPhone; null when there are none.
 */
export async function defaultSimulator() {
  await loadState();
  const list = await listDevices();
  const running = list.filter((d) => d.booted);
  return running.find((d) => d.udid === state.last)?.udid || running[0]?.udid
    || list.find((d) => d.udid === state.last)?.udid || list.find((d) => /iPhone/.test(d.model))?.udid || list[0]?.udid || null;
}

/** For an agent: starts `udid` (or the default one; an iPhone with the newest iOS when there are none). */
export async function startForAgent(udid) {
  const chosen = udid || await defaultSimulator();
  if (chosen) return start(chosen);
  const runtime = (await listRuntimes()).find((r) => r.platform === 'iOS');
  if (!runtime) throw new Error('Er is geen iOS-versie voor simulators geïnstalleerd (Xcode → Settings → Components).');
  const types = await listDeviceTypes();
  const type = types.find((t) => t.kind === 'phone' && runtime.models.includes(t.id));
  if (!type) throw new Error('Geen iPhone-model voor deze iOS-versie.');
  return start(await make({ name: await freeName(type.name), type: type.id, runtime: runtime.id }));
}

/** The booted simulator `udid` (or the default one) for a tool; an error when it doesn't run. */
export async function bootedSimulator(udid) {
  const chosen = udid || await defaultSimulator();
  const sim = chosen ? (await listDevices()).find((d) => d.udid === chosen) : null;
  if (!sim?.booted) throw new Error('Er draait geen simulator. Start er een met xcode_simulator.');
  return sim;
}

/** The models a new simulator can be, with per kind the OS versions installed (for the wizard). */
export async function hardware() {
  const [types, runtimes] = await Promise.all([listDeviceTypes(), listRuntimes()]);
  return types.map((t) => ({ ...t, runtimes: runtimes.filter((r) => r.models.includes(t.id)).map(({ id, name, version, platform }) => ({ id, name, version, platform })) }));
}

export { KIND_OF_FAMILY, PLATFORM_OF_KIND, freeName };

/** 'starting' or 'stopping' while any simulator does that, else null (the activity bar's pulse). */
export function busyNow() {
  return [...work.values()].find((w) => w.busy)?.busy || null;
}
