// The dot on the activity bar icon while one of the user's simulators runs (pulsing while one starts or stops), as
// Android's for its emulators. It follows the controller's changes at once, and polls for what happens outside it (a
// simulator Xcode started or stopped).
import { activityBar } from 'stellar/extension';
import * as simulators from './sim/controller.mjs';
import { listDevices } from './sim/sim.mjs';

const POLL_MS = 3000;

/** Starts following; returns { dispose }. */
export function followSimulators() {
  let last = null;
  let running = false;
  let again = false;
  const refresh = async () => {
    // One at a time; a change while one runs gets a fresh look right after.
    if (running) { again = true; return; }
    running = true;
    try {
      const devices = await listDevices().catch(() => []);
      const busy = simulators.busyNow();
      const state = { booted: devices.some((d) => d.booted), busy };
      const key = JSON.stringify(state);
      if (key === last) return;
      last = key;
      activityBar.update({ state }, { window: 'all' }).catch(() => {});
    } finally {
      running = false;
      if (again) { again = false; refresh(); }
    }
  };
  const sub = simulators.onChange(refresh);
  const timer = setInterval(refresh, POLL_MS);
  refresh();
  return { dispose() { sub.dispose(); clearInterval(timer); } };
}
