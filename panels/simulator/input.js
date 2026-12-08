// Touches and typing from Stellar's DeviceScreen → the simulators' server. A drag up from the bottom edge (as the device
// is turned) goes home, as on a real iPhone (injected touches don't trigger iOS's own home gesture); ⇧⌘H presses Home,
// ⌘← and ⌘→ turn the device, as in Simulator.app.
import { useRef } from 'react';
import { call } from '../../shared/api.js';
import { keycodesFor } from '../../shared/keys.js';
import { homeSwipe } from '../../shared/orientation.js';

/**
 * { onTouch, onKey } for DeviceScreen, for simulator `udid` with a screen of `screen` points, turned `orientation`;
 * `onRotate(direction)` turns it ('left' or 'right').
 */
export function useSimulatorInput(udid, screen, orientation = 'PORTRAIT', onRotate = null) {
  const start = useRef(null);
  const pressHome = () => call('/button', { udid, button: 'HOME' });
  const onTouch = async (phase, point) => {
    if (phase === 'down') start.current = point;
    await call('/touch', { udid, phase, ...point });
    if (phase !== 'up') return;
    const from = start.current;
    start.current = null;
    if (from && homeSwipe(from, point, screen, orientation)) await pressHome();
  };
  // DeviceScreen runs onKey synchronously; the requests go out without waiting, their errors to onError.
  const onKey = (event, onError) => {
    if (event.metaKey && event.shiftKey && event.key.toLowerCase() === 'h') { pressHome().catch(onError); return true; }
    if (event.metaKey && onRotate && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      onRotate(event.key === 'ArrowLeft' ? 'left' : 'right');
      return true;
    }
    const keycodes = keycodesFor(event);
    if (!keycodes) return false;
    call('/keys', { udid, keycodes }).catch(onError);
    return true;
  };
  return { onTouch, onKey };
}
