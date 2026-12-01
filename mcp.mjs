// The Xcode extension's tools for agents (Stellar offers them as xcode_…), as the Android extension's: which Xcode
// projects and schemes the chat's project has, an action (build, run, test, clean) as a terminal task (the same tab the
// sidebar starts; what isn't given comes from the sidebar's choices), the user's simulators, and looking at and using
// one: screenshot, the UI as a list, tap, swipe, type, keys and its log. Coordinates are in the screenshot's pixels.
import { storage, tools, z } from 'stellar/extension';
import * as xcode from './lib/xcode.mjs';
import { AGENT_ACTIONS, rootOf, runAction } from './lib/actions.mjs';
import { listDevices } from './lib/devices.mjs';
import * as simulators from './lib/sim/controller.mjs';
import { keepAlive } from './lib/sim/server.mjs';
import { pressButton, pressKeys, typeText } from './lib/sim/input.mjs';
import * as look from './lib/sim/look.mjs';
import { recentLogs } from './lib/sim/logs.mjs';

tools.register('projects', {
  title: 'Xcode-projecten',
  description: 'De Xcode-projecten en -workspaces in het project van deze chat, met hun schemes en configuraties, en wat '
    + 'er in de Xcode-zijbalk gekozen is (project, scheme, configuratie, bestemming).',
  readOnly: true,
  run: async (_args, context) => {
    const root = rootOf(context);
    const { projects } = xcode.projectInfo(root);
    if (!projects.length) return 'Geen Xcode-project gevonden in dit project.';
    const listed = await Promise.all(projects.map(async (p) => ({
      ...p, ...(await xcode.listSchemes(root, p.path).catch((error) => ({ error: error.message }))),
    })));
    return { projects: listed, chosen: (await storage.project.get('choices')) || {} };
  },
});

tools.register('run', {
  title: 'Xcode-actie',
  description: 'Bouwt, start, test of schoont een Xcode-scheme op in een terminaltab van Stellar (dezelfde als de knoppen '
    + 'in de Xcode-zijbalk). Wat je weglaat komt uit de keuzes van de zijbalk. Met wait: true wacht hij en geeft de '
    + 'laatste regels en de uitslag; anders het terminal-id (lees de uitvoer met terminal_wait of terminal_read).',
  input: {
    action: z.enum(AGENT_ACTIONS).describe('build, run (bouwen en starten), test of clean'),
    project: z.string().optional().describe('Pad van het .xcodeproj of .xcworkspace, zoals xcode_projects het geeft'),
    scheme: z.string().optional(),
    configuration: z.string().optional().describe('Bv. Debug of Release'),
    destination: z.string().optional().describe('Id van een simulator of toestel, of "generic:<platform>" (bv. "generic:iOS")'),
    wait: z.boolean().optional().describe('Wachten tot het klaar is (hooguit 4 minuten) en de laatste regels en de exitcode teruggeven; niet bij run (de app blijft draaien)'),
  },
  run: (args, context) => runAction(args, context),
});

const device = z.string().optional().describe('Udid van de simulator (zie xcode_simulator status); standaard die draait');

/** The booted simulator a tool works on; using it keeps it from stopping after its panel closed. */
async function on(udid) {
  keepAlive(udid || null);
  return simulators.bootedSimulator(udid);
}

tools.register('devices', {
  title: 'Xcode-apparaten',
  description: 'De simulators die draaien en de echte iPhones, iPads en andere apparaten die Xcode bereikt (kabel of netwerk). '
    + 'Een echt apparaat kies je als destination in xcode_run; de tools om te kijken en te tikken werken alleen op simulators.',
  readOnly: true,
  run: async () => {
    const { simulators: list } = await simulators.status();
    const running = list.filter((s) => s.booted).map((s) => ({ udid: s.udid, name: s.name, model: s.model, os: s.os, kind: 'simulator' }));
    const real = (await listDevices()).map((d) => ({ udid: d.udid, name: d.name, os: d.os, kind: 'device', connection: d.connection }));
    return running.length || real.length ? [...running, ...real] : 'Geen simulator aan en geen apparaat bereikbaar. Start een simulator met xcode_simulator.';
  },
});

tools.register('simulator', {
  title: 'Simulators',
  description: 'De simulators van de gebruiker (dezelfde als in Xcode en in de Xcode-zijbalk, voor elk project): status geeft ze '
    + 'allemaal met udid, model, OS en of ze draaien; start start er een (udid, standaard die het laatst gebruikt is) en wacht '
    + 'tot het beginscherm er is; stop zet er een uit. Er kunnen er meerdere tegelijk draaien. Maak geen nieuwe ongevraagd.',
  input: {
    action: z.enum(['start', 'stop', 'status']),
    udid: z.string().optional().describe('Udid van de simulator, zoals status hem geeft'),
  },
  run: async ({ action, udid }) => {
    keepAlive();
    if (action === 'start') {
      const started = await simulators.startForAgent(udid);
      const sim = (await simulators.status()).simulators.find((s) => s.udid === started);
      return `${sim?.name || started} (${sim?.os || ''}) draait, udid ${started}.`;
    }
    if (action === 'stop') {
      const chosen = udid || await simulators.defaultSimulator();
      if (!chosen) return 'Er draait geen simulator.';
      await simulators.shutdown(chosen);
      return 'De simulator is uit.';
    }
    const { simulators: list } = await simulators.status();
    return list.map((s) => ({ udid: s.udid, name: s.name, model: s.model, os: s.os, running: s.booted, busy: s.busy }));
  },
});

tools.register('screenshot', {
  title: 'Simulator-screenshot',
  description: 'Een screenshot van de simulator. Coördinaten voor xcode_tap en xcode_swipe zijn in pixels van dit beeld.',
  input: { device },
  readOnly: true,
  run: async ({ device: udid }) => {
    const sim = await on(udid);
    const shot = await look.screenshot(sim.udid);
    return {
      content: [
        { type: 'image', data: shot.png.toString('base64'), mimeType: 'image/png' },
        { type: 'text', text: `${sim.name} (${sim.udid}), ${shot.width}×${shot.height}.` },
      ],
    };
  },
});

tools.register('ui', {
  title: 'Simulator-UI',
  description: 'De knoppen, velden en teksten op het scherm met hun middelpunt (in pixels van xcode_screenshot), uit de '
    + 'toegankelijkheidsboom. Sneller en preciezer dan een screenshot om iets te vinden om op te tikken.',
  input: { device },
  readOnly: true,
  run: async ({ device: udid }) => look.uiTree((await on(udid)).udid),
});

tools.register('tap', {
  title: 'Tikken op de simulator',
  description: 'Tikt op (x, y), in pixels van xcode_screenshot.',
  input: { x: z.number(), y: z.number(), device },
  run: async ({ x, y, device: udid }) => {
    await look.tap((await on(udid)).udid, x, y);
    return `Getikt op (${x}, ${y}).`;
  },
});

tools.register('swipe', {
  title: 'Vegen op de simulator',
  description: 'Veegt van (x1, y1) naar (x2, y2), in pixels van xcode_screenshot (omhoog vegen scrolt naar beneden).',
  input: { x1: z.number(), y1: z.number(), x2: z.number(), y2: z.number(), duration: z.number().optional().describe('Milliseconden, standaard 300'), device },
  run: async ({ x1, y1, x2, y2, duration, device: udid }) => {
    await look.swipe((await on(udid)).udid, { x: x1, y: y1 }, { x: x2, y: y2 }, duration ?? 300);
    return 'Geveegd.';
  },
});

tools.register('type', {
  title: 'Typen op de simulator',
  description: 'Typt tekst in het veld dat focus heeft (tik er eerst op), toets voor toets. Tekens van een Amerikaans toetsenbord; een regeleinde is Enter.',
  input: { text: z.string().min(1).max(1000), device },
  run: async ({ text, device: udid }) => {
    await typeText((await on(udid)).udid, text);
    return 'Getypt.';
  },
});

const BUTTON_KEYS = { home: 'HOME', lock: 'LOCK', siri: 'SIRI', volumeUp: 'VOLUME_UP', volumeDown: 'VOLUME_DOWN' };
const HID_KEYS = { enter: 40, escape: 41, delete: 42, tab: 43, space: 44, right: 79, left: 80, down: 81, up: 82 };

tools.register('key', {
  title: 'Toets op de simulator',
  description: `Drukt een knop of toets: ${[...Object.keys(BUTTON_KEYS), ...Object.keys(HID_KEYS)].join(', ')}.`,
  input: { key: z.enum([...Object.keys(BUTTON_KEYS), ...Object.keys(HID_KEYS)]), device },
  run: async ({ key, device: udid }) => {
    const sim = await on(udid);
    if (BUTTON_KEYS[key]) await pressButton(sim.udid, BUTTON_KEYS[key]);
    else await pressKeys(sim.udid, [HID_KEYS[key]]);
    return `${key} gedrukt.`;
  },
});

tools.register('logs', {
  title: 'Simulator-log',
  description: 'De laatste regels van het log van de simulator (os_log/Logger; print() komt in de terminal van xcode_run): '
    + 'van een proces (de naam van de app) als je dat geeft, anders de fouten van de hele simulator.',
  input: {
    process: z.string().optional().describe('Naam van het proces, meestal de naam van de app (bv. "MyApp")'),
    minutes: z.number().int().min(1).max(30).optional().describe('Hoeveel minuten terug, standaard 2'),
    lines: z.number().int().min(10).max(2000).optional().describe('Standaard 200'),
    device,
  },
  readOnly: true,
  run: async ({ process: processName, minutes, lines, device: udid }) => {
    const text = await recentLogs((await on(udid)).udid, { processName, minutes, lines });
    return text || 'Geen regels in die tijd.';
  },
});
