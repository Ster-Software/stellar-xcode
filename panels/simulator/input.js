// Touches and typing from Stellar's DeviceScreen → the simulators' server. A drag up from the bottom edge goes home, as
// on a real iPhone (injected touches don't trigger iOS's own home gesture), and ⇧⌘H presses Home.
import { useRef } from 'react';
import { call } from '../../shared/api.js';
import { keycodesFor } from '../../shared/keys.js';

/** A drag up that starts this close to the bottom edge (pt) goes home. */
const HOME_EDGE = 24;
const HOME_DISTANCE = 60;

/** { onTouch, onKey } for DeviceScreen, for simulator `udid` with a screen of `screen` points. */
export function useSimulatorInput(udid, screen) {
  const start = useRef(null);
  const pressHome = () => call('/button', { udid, button: 'HOME' });
  const onTouch = async (phase, point) => {
    if (phase === 'down') start.current = point;
    await call('/touch', { udid, phase, ...point });
    if (phase !== 'up') return;
    const from = start.current;
    start.current = null;
    if (from && from.y >= screen.height - HOME_EDGE && from.y - point.y >= HOME_DISTANCE) await pressHome();
  };
  // DeviceScreen runs onKey synchronously; the requests go out without waiting, their errors to onError.
  const onKey = (event, onError) => {
    if (event.metaKey && event.shiftKey && event.key.toLowerCase() === 'h') { pressHome().catch(onError); return true; }
    const keycodes = keycodesFor(event);
    if (!keycodes) return false;
    call('/keys', { udid, keycodes }).catch(onError);
    return true;
  };
  return { onTouch, onKey };
}
