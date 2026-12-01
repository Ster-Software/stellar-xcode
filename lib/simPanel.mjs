// A simulator's own panel: one per simulator (panels.open with instance = its udid), titled with its name. Used by the
// sidebar, ⌘P and Run: running an app on a simulator opens that simulator's panel and starts it there, as Android's Run
// does with an emulator, instead of Simulator.app.
import { i18n, notify, panels } from 'stellar/extension';
import * as simulators from './sim/controller.mjs';
import { setupChecks } from './sim/setup.mjs';
import { listDevices } from './sim/sim.mjs';

/** Simulator `udid`'s panel; the one already open comes forward. */
export async function openSimulatorPanel(udid) {
  const known = (await listDevices()).find((d) => d.udid === udid);
  return panels.open('simulator', { instance: udid, props: { udid }, title: known?.name || i18n.t('simulator') });
}

/** Opens simulator `udid`'s panel and starts it there (the panel shows it booting); a problem as a toast. */
export async function startInPanel(udid) {
  await openSimulatorPanel(udid);
  simulators.start(udid).catch((error) => notify.error({ title: i18n.t('sim.startFailed'), body: error.message }));
  return true;
}

/**
 * A Run task on one of the user's simulators: its panel opened and the simulator started there, and the task told so
 * (inPanel: it waits for the boot instead of opening Simulator.app). Other tasks, and when simulators can't show in
 * Stellar (idb not installed), stay as they are.
 */
export async function prepareRun(task) {
  const { destination } = task;
  if (task.action !== 'run' || !destination?.id || !/ Simulator$/.test(destination.platform || '')) return task;
  const checks = await setupChecks().catch(() => ({}));
  if (!(checks.platform && checks.xcode && checks.companion && checks.grpc)) return task;
  if (!(await listDevices()).some((d) => d.udid === destination.id)) return task;
  await startInPanel(destination.id);
  return { ...task, inPanel: true };
}
