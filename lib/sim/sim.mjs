// The simulators themselves, through xcrun simctl: the user's own (Xcode's default device set, the same as in Xcode),
// of every kind (iPhone, iPad, Apple Watch, Apple TV, Apple Vision). Booting this way is headless.
import { spawn } from 'node:child_process';
import { COMPANION_BIN, DEVICE_SET } from './config.mjs';
import { run } from './exec.mjs';

function simctl(args, options) {
  return run('xcrun', ['simctl', '--set', DEVICE_SET, ...args], options);
}

const UDID = /^[0-9A-F-]{36}$/i;
const APPEARANCES = ['light', 'dark'];
const APPEARANCE_TIMEOUT_MS = 5000;
const BOOT_TIMEOUT_MS = 300_000;

/** The kind of device per simctl product family, as the sidebar, wizard and panel show it. */
export const KIND_OF_FAMILY = { iPhone: 'phone', iPad: 'tablet', 'Apple Watch': 'watch', 'Apple TV': 'tv', 'Apple Vision': 'vision' };
/** The platform (runtime) each kind runs, and the name xcodebuild -downloadPlatform knows it by. */
export const PLATFORM_OF_KIND = { phone: 'iOS', tablet: 'iOS', watch: 'watchOS', tv: 'tvOS', vision: 'visionOS' };
export const KINDS = ['phone', 'tablet', 'watch', 'tv', 'vision'];

export function assertUdid(udid) {
  if (typeof udid !== 'string' || !UDID.test(udid)) throw new Error('Ongeldige simulator-id.');
  return udid;
}

const compareVersions = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });

/**
 * Installed OS versions (iOS, watchOS, tvOS, visionOS), newest first, each with the models it can run. simctl can list
 * one identifier twice (26.4 and 26.4.1): the newest version wins.
 */
let runtimesCache = null; // { at, list }: read at most once a minute (every status asks)
const RUNTIMES_TTL_MS = 60_000;

export async function listRuntimes() {
  if (runtimesCache && Date.now() - runtimesCache.at < RUNTIMES_TTL_MS) return runtimesCache.list;
  const json = JSON.parse(await run('xcrun', ['simctl', 'list', 'runtimes', 'available', '-j']));
  const byId = new Map();
  for (const runtime of json.runtimes) {
    if (!runtime.isAvailable || !Object.values(PLATFORM_OF_KIND).includes(runtime.platform)) continue;
    const known = byId.get(runtime.identifier);
    if (known && compareVersions(known.version, runtime.version) >= 0) continue;
    byId.set(runtime.identifier, {
      id: runtime.identifier,
      platform: runtime.platform,
      version: runtime.version,
      name: runtime.name,
      models: (runtime.supportedDeviceTypes || []).map((type) => type.identifier),
    });
  }
  const list = [...byId.values()].sort((a, b) => a.platform.localeCompare(b.platform) || compareVersions(b.version, a.version));
  runtimesCache = { at: Date.now(), list };
  return list;
}

/** After a download: read the OS versions again on the next ask. */
export function forgetRuntimes() {
  runtimesCache = null;
}

/** A model's screen from its profile.plist: { width, height, scale } in pixels, or null. */
async function screenOfType(bundlePath) {
  try {
    const json = JSON.parse(await run('/usr/bin/plutil', ['-convert', 'json', '-o', '-', `${bundlePath}/Contents/Resources/profile.plist`]));
    return json.mainScreenWidth ? { width: json.mainScreenWidth, height: json.mainScreenHeight, scale: json.mainScreenScale || 1 } : null;
  } catch {
    return null;
  }
}

let typesCache = null;

/**
 * The models a new simulator can be, as Xcode lists them: [{ id, name, kind, screen }], newest first within a kind
 * (simctl's own order). Read once per run of the extension.
 */
export async function listDeviceTypes() {
  if (!typesCache) {
    typesCache = (async () => {
      const json = JSON.parse(await run('xcrun', ['simctl', 'list', 'devicetypes', '-j']));
      const types = json.devicetypes.filter((type) => KIND_OF_FAMILY[type.productFamily]);
      return Promise.all(types.map(async (type) => ({
        id: type.identifier,
        name: type.name,
        kind: KIND_OF_FAMILY[type.productFamily],
        screen: await screenOfType(type.bundlePath),
      })));
    })().catch((error) => { typesCache = null; throw error; });
  }
  return typesCache;
}

/** Every simulator of the set that can run: { udid, name, runtime, model, booted }. */
export async function listDevices() {
  const json = JSON.parse(await simctl(['list', 'devices', 'available', '-j']));
  return Object.entries(json.devices).flatMap(([runtime, list]) => list.map((device) => ({
    udid: device.udid,
    name: device.name,
    runtime,
    model: device.deviceTypeIdentifier,
    booted: device.state === 'Booted',
    lastBooted: device.lastBootedAt || null,
  })));
}

/** Makes a new simulator named `name` of model `type` on OS `runtime`; returns its udid. */
export async function createDevice(name, type, runtime) {
  const clean = String(name || '').trim();
  if (!clean || clean.length > 80) throw new Error('Geef de simulator een naam (hooguit 80 tekens).');
  const runtimes = await listRuntimes();
  if (!runtimes.find((r) => r.id === runtime)?.models.includes(type)) throw new Error('Dit model kan deze OS-versie niet draaien.');
  return assertUdid((await simctl(['create', clean, type, runtime])).trim());
}

/** Deletes simulator `udid` with all its apps and data. */
export async function deleteDevice(udid) {
  await simctl(['delete', assertUdid(udid)]);
}

/** Boot phases as idb-companion logs them. */
export const BOOT_PHASES = ['Starting', 'Booting', 'WaitingOnDataMigration', 'WaitingOnBackboard', 'WaitingOnSystemApp', 'Finished'];
const BOOT_STATUS = /Boot Status Changed: (\w+)/;

/**
 * Boots headless through idb-companion: unlike a bare `simctl boot` that also sets up the display surface the video
 * stream reads, and it returns once the home screen is up. onPhase gets each of BOOT_PHASES.
 */
export function boot(udid, onPhase = () => {}) {
  assertUdid(udid);
  onPhase('Starting');
  return new Promise((resolve, reject) => {
    const child = spawn(COMPANION_BIN, ['--boot', udid, '--device-set-path', DEVICE_SET, '--log-level', 'info'], { stdio: ['ignore', 'ignore', 'pipe'] });
    const timer = setTimeout(() => child.kill(), BOOT_TIMEOUT_MS);
    let tail = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (text) => {
      tail = (tail + text).slice(-2000);
      for (const line of text.split('\n')) {
        const phase = BOOT_STATUS.exec(line)?.[1];
        if (phase && BOOT_PHASES.includes(phase)) onPhase(phase);
      }
    });
    child.on('error', (error) => { clearTimeout(timer); reject(error); });
    child.on('exit', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`Opstarten mislukt: ${tail.trim().split('\n').pop() || `code ${code}`}`));
    });
  });
}

export async function shutdown(udid) {
  await simctl(['shutdown', assertUdid(udid)]).catch((error) => {
    if (!/current state: Shutdown/i.test(error.message)) throw error;
  });
}

/** A screenshot of simulator `udid` as PNG, in `file`. */
export async function screenshot(udid, file) {
  await simctl(['io', assertUdid(udid), 'screenshot', '--type=png', file], { timeout: 20_000 });
}

export async function getAppearance(udid) {
  // simctl ui can hang while SpringBoard isn't fully up: give up quickly.
  const out = await simctl(['ui', assertUdid(udid), 'appearance'], { timeout: APPEARANCE_TIMEOUT_MS }).catch(() => '');
  const value = out.trim();
  return APPEARANCES.includes(value) ? value : null;
}

export async function setAppearance(udid, appearance) {
  if (!APPEARANCES.includes(appearance)) throw new Error('Weergave moet light of dark zijn.');
  await simctl(['ui', assertUdid(udid), 'appearance', appearance], { timeout: APPEARANCE_TIMEOUT_MS });
}

/** "iPhone 17 Pro" → "iPhone 17 Pro 2" when the first is taken: a name no simulator has yet. */
export async function freeName(base) {
  const taken = new Set((await listDevices()).map((d) => d.name));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n += 1) if (!taken.has(`${base} ${n}`)) return `${base} ${n}`;
}
