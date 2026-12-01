// The live log of a simulator for its panel, as logcat is for Android: one `log stream` in the simulator per simulator
// while a panel follows it, keeping the last lines with a sequence number, so a panel asks only for what is new
// (GET /logs?udid=…&since=…). It stops a while after the last panel stopped asking. And the last minutes at once, for
// an agent (recentLogs).
import { spawn } from 'node:child_process';
import { DEVICE_SET } from './config.mjs';
import { run } from './exec.mjs';
import { assertUdid } from './sim.mjs';

const MAX_LINES = 3000;
const IDLE_MS = 30_000;
/** "2026-12-01 11:40:02.123 E  SpringBoard[123:4567] message" → its type: Df, I, Db, E or Fa. */
const TYPE = /^\S+ \S+ (Df|Db|I|E|Fa)\s/;
const LEVEL_OF_TYPE = { Df: 'I', I: 'I', Db: 'D', E: 'E', Fa: 'F' };

/** One log line as { level, text }: level D, I, E or F (as logcat's letters), or '' for a line without one. */
export function parseLine(text) {
  return { level: LEVEL_OF_TYPE[text.match(TYPE)?.[1]] || '', text };
}

const logArgs = (udid, args) => ['simctl', '--set', DEVICE_SET, 'spawn', assertUdid(udid), 'log', ...args];

class Follower {
  constructor(udid, onEnd) {
    this.lines = [];
    this.next = 0;
    this.lastAsked = Date.now();
    let rest = '';
    this.process = spawn('xcrun', logArgs(udid, ['stream', '--style', 'compact']), { stdio: ['ignore', 'pipe', 'ignore'] });
    this.process.stdout.setEncoding('utf8');
    this.process.stdout.on('data', (chunk) => {
      const parts = (rest + chunk).split('\n');
      rest = parts.pop();
      for (const line of parts) {
        // The header log stream starts with ("Filtering the log data…", "Timestamp  Ty  Process…").
        if (!line.trim() || !TYPE.test(line)) continue;
        this.lines.push({ seq: this.next, ...parseLine(line) });
        this.next += 1;
      }
      if (this.lines.length > MAX_LINES) this.lines = this.lines.slice(-MAX_LINES);
    });
    this.process.on('exit', () => onEnd(this));
    this.idle = setInterval(() => { if (Date.now() - this.lastAsked > IDLE_MS) this.stop(); }, IDLE_MS / 3);
    this.idle.unref?.();
  }

  since(seq) {
    this.lastAsked = Date.now();
    const from = Number.isFinite(seq) ? seq : 0;
    return { lines: this.lines.filter((l) => l.seq >= from), next: this.next };
  }

  stop() {
    clearInterval(this.idle);
    this.process.kill();
  }
}

const followers = new Map(); // udid → Follower

/** The lines of simulator `udid` from sequence number `since` on: { lines: [{ seq, level, text }], next }. */
export function logsSince(udid, since) {
  let follower = followers.get(udid);
  if (!follower) {
    follower = new Follower(udid, (ended) => { clearInterval(ended.idle); if (followers.get(udid) === ended) followers.delete(udid); });
    followers.set(udid, follower);
  }
  return follower.since(since);
}

export function stopLogs(udid) {
  followers.get(udid)?.stop();
}

export function stopAllLogs() {
  for (const follower of followers.values()) follower.stop();
  followers.clear();
}

/**
 * The last `minutes` of the log at once, for an agent: of process `processName` (the app's executable) when given,
 * else only the errors and faults of the whole simulator; at most `lines` lines.
 */
export async function recentLogs(udid, { processName, minutes = 2, lines = 200 } = {}) {
  const name = String(processName || '').replace(/["\\]/g, '');
  const predicate = name ? `process == "${name}"` : 'messageType == error OR messageType == fault';
  const out = await run('xcrun', logArgs(udid, ['show', '--last', `${Math.max(1, Math.min(30, minutes))}m`, '--style', 'compact', '--predicate', predicate]), { timeout: 60_000 });
  return out.split('\n').filter((line) => TYPE.test(line)).slice(-lines).join('\n');
}
