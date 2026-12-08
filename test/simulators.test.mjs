import { test } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/stellarShim.mjs';

const { parseDevices } = await import('../lib/devices.mjs');
const { summarizeElements } = await import('../lib/sim/look.mjs');
const { parseLine } = await import('../lib/sim/logs.mjs');
const { keycodesFor } = await import('../shared/keys.js');

test('real devices: only those Xcode reaches, with kind and connection', () => {
  const device = (type, transport, tunnel, name) => ({
    identifier: name, deviceProperties: { name, osVersionNumber: '26.1' },
    hardwareProperties: { deviceType: type, platform: 'iOS', udid: `U-${name}`, marketingName: `${type} Pro` },
    connectionProperties: { transportType: transport, tunnelState: tunnel },
  });
  const list = parseDevices({ result: { devices: [
    device('iPhone', 'wired', 'connected', 'Telefoon'),
    device('iPad', 'localNetwork', 'disconnected', 'Tablet'),
    device('appleWatch', null, 'unavailable', 'Horloge'),
  ] } });
  assert.deepEqual(list.map((d) => [d.name, d.kind, d.connection, d.udid, d.os]), [
    ['Telefoon', 'phone', 'usb', 'U-Telefoon', 'iOS 26.1'],
    ['Tablet', 'tablet', 'wifi', 'U-Tablet', 'iOS 26.1'],
  ]);
  assert.equal(list[0].model, 'iPhone Pro');
  assert.deepEqual(parseDevices({}), []);
});

test('the UI for an agent: elements that say or do something, centres in screenshot pixels', () => {
  const text = summarizeElements([
    { type: 'Application', AXLabel: 'App', frame: { x: 0, y: 0, width: 402, height: 874 } },
    { type: 'Button', AXLabel: 'Inloggen', AXUniqueId: 'login', frame: { x: 100, y: 200, width: 100, height: 40 } },
    { type: 'TextField', AXLabel: 'E-mail', AXValue: 'a@b.nl', AXFrame: '{{20, 100}, {200, 30}}' },
    { type: 'Other', frame: { x: 0, y: 0, width: 10, height: 10 } },
  ], 2);
  assert.equal(text, 'knop: "Inloggen" #login @ (300, 440)\nveld: "E-mail" = "a@b.nl" @ (240, 230)');
  assert.match(summarizeElements([]), /Geen elementen/);
});

test('log lines get logcat-like levels', () => {
  assert.equal(parseLine('2026-12-01 11:40:02.123 E  SpringBoard[1:2] boom').level, 'E');
  assert.equal(parseLine('2026-12-01 11:40:02.123 Fa MyApp[1:2] crash').level, 'F');
  assert.equal(parseLine('2026-12-01 11:40:02.123 Df MyApp[1:2] hello').level, 'I');
  assert.equal(parseLine('Filtering the log data').level, '');
});

test('typing: characters to HID codes, shift where needed', () => {
  assert.deepEqual(keycodesFor({ key: 'a' }), [4]);
  assert.deepEqual(keycodesFor({ key: 'A' }), [225, 4]);
  assert.deepEqual(keycodesFor({ key: '@' }), [225, 31]);
  assert.deepEqual(keycodesFor({ key: 'Enter' }), [40]);
  assert.equal(keycodesFor({ key: 'é' }), null);
});
