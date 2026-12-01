// Looking at and using a simulator for an agent (mcp.mjs), as the Android tools do: a screenshot with its long edge at
// most 1200 px, and every coordinate in that screenshot's pixels (turned into the simulator's points here), the
// elements on screen with their centre, and taps and swipes.
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { run } from './exec.mjs';
import { accessibility, gesture, screenOf } from './input.mjs';
import { screenshot as takeScreenshot } from './sim.mjs';

export const AGENT_LONG_EDGE = 1200;

/** The screen in points and in the agent's pixels: { points: { width, height }, width, height, scale (px per pt) }. */
async function agentScreen(udid) {
  const screen = await screenOf(udid);
  const points = { width: screen?.width_points || 0, height: screen?.height_points || 0 };
  const pixels = { width: screen?.width || points.width, height: screen?.height || points.height };
  if (!points.width || !pixels.width) throw new Error('De schermgrootte van de simulator is nog niet bekend; probeer het zo opnieuw.');
  const fit = Math.min(1, AGENT_LONG_EDGE / Math.max(pixels.width, pixels.height));
  const width = Math.round(pixels.width * fit);
  const height = Math.round(pixels.height * fit);
  return { points, width, height, scale: width / points.width };
}

/** A screenshot as PNG, scaled to the agent's pixels: { png, width, height }. */
export async function screenshot(udid) {
  const { width, height } = await agentScreen(udid);
  const dir = await mkdtemp(path.join(os.tmpdir(), 'stellar-sim-'));
  try {
    const file = path.join(dir, 'screen.png');
    await takeScreenshot(udid, file);
    await run('/usr/bin/sips', ['-z', String(height), String(width), file]);
    return { png: await readFile(file), width, height };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const toPoints = (scale, { x, y }) => ({ x: x / scale, y: y / scale });

export async function tap(udid, x, y) {
  const { scale } = await agentScreen(udid);
  const at = toPoints(scale, { x, y });
  await gesture(udid, at);
}

export async function swipe(udid, from, to, ms = 300) {
  const { scale } = await agentScreen(udid);
  await gesture(udid, toPoints(scale, from), toPoints(scale, to), ms);
}

/** "{{20, 100}, {80, 44}}" or { x, y, width, height } → the frame. */
function frameOf(element) {
  if (element.frame && Number.isFinite(element.frame.x)) return element.frame;
  const m = String(element.AXFrame || '').match(/\{\{([\d.-]+),\s*([\d.-]+)\},\s*\{([\d.-]+),\s*([\d.-]+)\}\}/);
  return m ? { x: Number(m[1]), y: Number(m[2]), width: Number(m[3]), height: Number(m[4]) } : null;
}

const KIND = { Button: 'knop', TextField: 'veld', SecureTextField: 'veld', SearchField: 'veld', TextView: 'veld', Switch: 'schakelaar', Cell: 'rij', Link: 'link', Tab: 'tab' };

/** The elements that say or do something, each with its centre in the agent's pixels. */
export function summarizeElements(elements, scale = 1) {
  const lines = [];
  for (const element of elements) {
    const frame = frameOf(element);
    if (!frame || frame.width <= 0 || frame.height <= 0) continue;
    const label = element.AXLabel || element.title || '';
    const value = element.AXValue || '';
    const kind = KIND[element.type] || (label || value ? 'tekst' : null);
    if (!kind || element.type === 'Application') continue;
    const id = element.AXUniqueId ? ` #${element.AXUniqueId}` : '';
    const x = Math.round((frame.x + frame.width / 2) * scale);
    const y = Math.round((frame.y + frame.height / 2) * scale);
    const text = [label && `"${label}"`, value && value !== label && `= "${value}"`].filter(Boolean).join(' ') || '(zonder tekst)';
    lines.push(`${kind}: ${text}${id} @ (${x}, ${y})`);
  }
  return lines.join('\n') || 'Geen elementen gevonden (een spel of een webview geeft geen UI-boom; gebruik de screenshot).';
}

export async function uiTree(udid) {
  const [{ scale }, elements] = await Promise.all([agentScreen(udid), accessibility(udid)]);
  return summarizeElements(elements, scale);
}
