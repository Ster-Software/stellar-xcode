// A simulator's orientation (idb's names, as iOS's interface orientations: landscape left has Home on the left, the
// device turned clockwise) as the panel shows it: how far the picture is turned, and the next one when it is rotated,
// as Simulator.app's Rotate Left (⌘←, anticlockwise) and Rotate Right (⌘→, clockwise).

export const ORIENTATIONS = ['PORTRAIT', 'LANDSCAPE_LEFT', 'PORTRAIT_UPSIDE_DOWN', 'LANDSCAPE_RIGHT'];

/**
 * Degrees clockwise the picture is shown turned. A simulator's picture stays upright with the screen drawn turned in it
 * (checked on an iPad: in landscape left the clock is at the bottom left, the Dock on the right), so landscape left is
 * shown a quarter turn clockwise, landscape right a quarter anticlockwise.
 */
const ROTATION = { PORTRAIT: 0, LANDSCAPE_LEFT: 90, PORTRAIT_UPSIDE_DOWN: 180, LANDSCAPE_RIGHT: 270 };

export const rotationOf = (orientation) => ROTATION[orientation] ?? 0;

/** The orientation after turning `direction` ('left': anticlockwise, 'right': clockwise; ORIENTATIONS go clockwise). */
export function rotated(orientation, direction) {
  const at = Math.max(0, ORIENTATIONS.indexOf(orientation));
  const step = direction === 'right' ? 1 : -1;
  return ORIENTATIONS[(at + step + ORIENTATIONS.length) % ORIENTATIONS.length];
}

/**
 * Whether a drag from `from` to `to` (upright points of a `width`×`height` screen) is a swipe up from the bottom edge as
 * the user sees it, with the device turned `orientation`: that goes home, as on a real iPhone.
 */
export function homeSwipe(from, to, { width, height }, orientation, edge = 24, distance = 60) {
  switch (orientation) {
    case 'LANDSCAPE_LEFT': return from.x >= width - edge && from.x - to.x >= distance;
    case 'LANDSCAPE_RIGHT': return from.x <= edge && to.x - from.x >= distance;
    case 'PORTRAIT_UPSIDE_DOWN': return from.y <= edge && to.y - from.y >= distance;
    default: return from.y >= height - edge && from.y - to.y >= distance;
  }
}
