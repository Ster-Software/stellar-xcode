// The shape of a simulator's screen in its panel, per kind of device (DeviceScreen's radius and bezel, in points). An
// iPhone gets its own frame with side buttons (PhoneFrame.jsx); the others a plain black bezel.

/** The screen's corners and bezel for an iPad, Apple Watch, Apple TV or Apple Vision: { radius, bezel }. */
export function screenShape(kind, screen) {
  const short = Math.min(screen.width, screen.height);
  if (kind === 'tablet') return { radius: 18, bezel: 18 };
  if (kind === 'watch') return { radius: Math.round(short * 0.22), bezel: Math.round(short * 0.07) };
  if (kind === 'tv' || kind === 'vision') return { radius: 0, bezel: Math.round(short * 0.015) };
  return {};
}
