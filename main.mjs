// The Xcode extension (was Stellar's own Xcode tab, together with the iOS Simulator extension), set up as the Android
// extension: build, run, test, clean and archive an Xcode project in a terminal tab (a task that knows what it is, also
// when reopened), the archives with an upload to App Store Connect, and the user's own simulators (Xcode's), headless,
// each in a panel of its own, the same for every project and window. Its icon shows a dot while one runs.
import { execFile } from 'node:child_process';
import path from 'node:path';
import { activityBar, chats, commands, i18n, notify, panels, sidebar, storage, terminal } from 'stellar/extension';
import { openSimulatorPanel, prepareRun, startInPanel } from './lib/simPanel.mjs';
import * as xcode from './lib/xcode.mjs';
import { trackAction } from './lib/status.mjs';
import { runAction } from './lib/actions.mjs';
import { listDevices } from './lib/devices.mjs';
import * as simulators from './lib/sim/controller.mjs';
import { startBridge, stopBridge } from './lib/sim/server.mjs';
import { forgetRuntimes, listRuntimes } from './lib/sim/sim.mjs';
import { followSimulators } from './lib/simStatus.mjs';

const PLATFORMS = ['iOS', 'watchOS', 'tvOS', 'visionOS'];

/** The project of the window a handler runs for; an error without one. */
function rootOf(context) {
  const root = context?.project?.root;
  if (!root) throw new Error(i18n.t('openProject'));
  return root;
}

/** Where the panels' pictures come from: the local server, started the first time it is asked. */
async function bridge(log) {
  const { url, own } = await startBridge();
  if (!own) log(`Er draaide al een simulator-server op ${url}; die wordt gebruikt.`);
  return { url };
}

/** A new simulator from the wizard ({ name, type, runtime }): made, then started in its own panel. */
async function create(spec) {
  return startInPanel(await simulators.make(spec));
}

/**
 * A new simulator whose OS isn't installed yet ({ name, type, platform }): the newest of that platform downloaded in a
 * terminal tab (where its progress shows), then the simulator made with it and started in its panel.
 */
async function downloadAndCreate({ name, type, platform }) {
  if (!PLATFORMS.includes(platform)) throw new Error(`Onbekend platform: ${platform}`);
  const started = await terminal.run(`xcodebuild -downloadPlatform ${platform}`, { title: i18n.t('downloading', { name: platform }) });
  if (!started?.terminal) return false;
  const ended = terminal.onExit(started.terminal, async ({ exitCode }) => {
    ended.dispose();
    if (exitCode !== 0) {
      await notify.error({ title: i18n.t('downloadFailed', { name: platform }), body: i18n.t('downloadFailedText') });
      return;
    }
    forgetRuntimes();
    const runtime = (await listRuntimes()).find((r) => r.platform === platform && r.models.includes(type));
    if (!runtime) {
      await notify.error({ title: i18n.t('downloadFailed', { name: platform }), body: i18n.t('noRuntimeAfter') });
      return;
    }
    await create({ name, type, runtime: runtime.id }).catch((error) => notify.error({ title: i18n.t('sim.new'), body: error.message }));
  });
  return true;
}

export async function activate(context) {
  // Xcode and the simulators are macOS only; elsewhere the icon stays away.
  if (process.platform !== 'darwin') await activityBar.update({ visible: false }, { window: 'all' });
  else context.subscriptions.push(followSimulators());
  // ⌘P "Simulator: openen": the panel of the simulator used last (or that runs); without simulators the sidebar.
  const openSimulator = async () => {
    const udid = await simulators.defaultSimulator().catch(() => null);
    if (!udid) { await sidebar.show(); return false; }
    return openSimulatorPanel(udid);
  };
  // What the sidebar and the simulator panel both ask: the server, starting and making simulators, the wizard's lists.
  const simulatorHandlers = {
    bridge: () => bridge(context.log),
    start: ({ udid }) => startInPanel(String(udid || '')),
    create,
    // Only made (the empty panel it was made from becomes its panel, then starts it).
    make: (spec) => simulators.make(spec),
    downloadAndCreate,
    hardware: () => simulators.hardware(),
    freeName: ({ base }) => simulators.freeName(String(base || 'Simulator').slice(0, 70)),
    openPanel: ({ udid } = {}) => (udid ? openSimulatorPanel(String(udid)) : openSimulator()),
    failed: ({ title, message }) => notify.error({ title, body: String(message || '').slice(-400) }),
  };

  context.subscriptions.push(
    // A tab of an Xcode action: the command is made here each time it starts (projects, schemes and teams checked).
    terminal.task('xcode', (args, { project }) => xcode.taskCommand(project?.root || '', args)),

    sidebar.handle({
      // Xcode
      info: (args, ctx) => xcode.projectInfo(rootOf(ctx)),
      formatter: () => xcode.hasFormatter(),
      teams: () => xcode.listTeams(),
      schemes: ({ project }, ctx) => xcode.listSchemes(rootOf(ctx), project),
      destinations: ({ project, scheme }, ctx) => xcode.listDestinations(rootOf(ctx), project, scheme),
      archives: ({ scheme }) => xcode.listArchives(scheme),
      // The choices of the sidebar (project, scheme, configuration, destination, team), per project.
      choices: async () => (await storage.project.get('choices')) || {},
      choose: async (patch) => {
        const next = { ...((await storage.project.get('choices')) || {}), ...patch };
        await storage.project.set('choices', next);
        return next;
      },
      run: async ({ task: asked }) => {
        // Run on a simulator: in its own panel, started there.
        const task = await prepareRun(asked);
        const title = task.action === 'upload' ? `upload ${task.scheme}` : `${task.action} ${task.scheme}`;
        const started = await terminal.runTask('xcode', task, { title, icon: 'Hammer' });
        // While it runs, and how it ended, in the status bar.
        trackAction(started?.terminal, title);
        return started;
      },
      // Opens the project in Xcode, or an archive in the Organizer.
      open: ({ project, path: file }, ctx) => new Promise((resolve, reject) => {
        const target = project ? path.join(rootOf(ctx), project) : file;
        if (!target || !(project || /\.xcarchive$/.test(target))) { reject(new Error('Niets om te openen.')); return; }
        execFile('/usr/bin/open', [target], (error) => (error ? reject(error) : resolve(true)));
      }),
      installFormatter: () => terminal.run('brew install xcbeautify', { title: 'xcbeautify installeren' }),
      // Devices
      devices: () => listDevices(),
      ...simulatorHandlers,
    }),
    panels.handle('simulator', simulatorHandlers),
    // The simulator's tab closed: it shuts down (a tab that only went behind another keeps it running).
    ...(panels.onClose ? [panels.onClose('simulator', ({ instance }) => (instance ? simulators.shutdown(instance) : undefined))] : []),
    // /xcode-build in a chat: build with the sidebar's choices (a scheme after it overrules), and the result with the
    // last lines into that chat, so its agent can act on the errors.
    commands.register('xcode.buildInChat', async ({ chat, text = '' } = {}, ctx) => {
      const result = await runAction({ action: 'build', ...(text.trim() ? { scheme: text.trim() } : {}), wait: true }, ctx);
      if (chat) await chats.send(chat, `${i18n.t('buildResult')}\n\n${result}`);
      return result;
    }),
    commands.register('xcode.simulator', openSimulator),
    commands.register('xcode.simulatorShutdown', async () => {
      await simulators.shutdownOwn();
      await notify({ title: 'Simulator', body: i18n.t('simulatorsOff') });
    }),
  );
}

export async function deactivate() {
  // The simulators keep running: they survive a restart of the extension, and their panels pick them up again.
  await stopBridge();
}
