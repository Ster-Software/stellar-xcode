// The real iPhones, iPads, Apple Watches and Apple TVs Xcode can reach (devicectl), for the Devices section, as
// Xcode's Devices window shows them: connected by cable or reachable on the network. Paired ones that are out of reach
// are left out. Pairing a new one is done in Xcode (Window → Devices and Simulators).
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { run } from './sim/exec.mjs';

const KIND_OF_TYPE = { iPhone: 'phone', iPad: 'tablet', appleWatch: 'watch', appleTV: 'tv', appleVision: 'vision' };

/** devicectl's list as [{ id, udid, name, model, kind, os, connection: 'usb' | 'wifi', connected }]. */
export function parseDevices(json) {
  return (json?.result?.devices || [])
    .filter((d) => d.connectionProperties?.transportType)
    .map((d) => ({
      id: d.identifier,
      udid: d.hardwareProperties?.udid || d.identifier,
      name: d.deviceProperties?.name || d.hardwareProperties?.marketingName || 'Apparaat',
      model: d.hardwareProperties?.marketingName || null,
      kind: KIND_OF_TYPE[d.hardwareProperties?.deviceType] || 'phone',
      os: [d.hardwareProperties?.platform, d.deviceProperties?.osVersionNumber].filter(Boolean).join(' '),
      connection: d.connectionProperties.transportType === 'wired' ? 'usb' : 'wifi',
      connected: d.connectionProperties.tunnelState === 'connected',
    }));
}

/** The devices Xcode can reach now; [] when devicectl is missing (Xcode before 15). */
export async function listDevices() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'stellar-devicectl-'));
  const file = path.join(dir, 'devices.json');
  try {
    await run('xcrun', ['devicectl', 'list', 'devices', '--quiet', '--json-output', file], { timeout: 20_000 });
    return parseDevices(JSON.parse(await readFile(file, 'utf8')));
  } catch {
    return [];
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
