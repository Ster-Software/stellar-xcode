// Talks to the simulators' local server (lib/sim/server.mjs, in the extension's own process). The extension says where
// it runs (useExtension().call('bridge')).
import { useEffect, useState } from 'react';

const POLL_MS = 1500;

let bridgeUrl = null;
let found = null;
const waiting = new Promise((resolve) => { found = resolve; });

/** The extension told where its server runs. */
export function setBridge(url) {
  bridgeUrl = url;
  found(url);
}

export async function call(path, body) {
  const url = bridgeUrl ?? await waiting;
  let response;
  try {
    response = await fetch(`${url}${path}`, body === undefined
      ? { cache: 'no-store' }
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch (error) {
    throw new Error(`De simulators antwoorden niet (${error.message}).`);
  }
  const json = await response.json().catch(() => ({ ok: false, error: `Antwoord ${response.status}` }));
  if (!json.ok) throw new Error(json.error || 'Onbekende fout.');
  return json.data;
}

/** Tells the server simulator `udid`'s panel is going away (it stops, when Stellar started it, unless used again soon). */
export function sayGoodbye(udid) {
  // sendBeacon still goes out while the view is being torn down; plain text, so no CORS preflight.
  if (bridgeUrl && udid) navigator.sendBeacon(`${bridgeUrl}/bye?udid=${encodeURIComponent(udid)}`, '');
}

/** Simulator `udid`'s picture; only used once /status answered, so the address is known. */
export const streamUrl = (udid, generation) => `${bridgeUrl}/stream?udid=${encodeURIComponent(udid)}&g=${generation}`;

/** Polls /status: { online: undefined | boolean, status, refresh }; online undefined while the first poll runs. */
export function useSimulators() {
  const [online, setOnline] = useState(undefined);
  const [status, setStatus] = useState(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    let timer = null;
    const poll = async () => {
      try {
        const next = await call('/status');
        if (!alive) return;
        setStatus(next);
        setOnline(true);
      } catch {
        if (!alive) return;
        setOnline(false);
        setStatus(null);
      }
      if (alive) timer = setTimeout(poll, POLL_MS);
    };
    poll();
    return () => { alive = false; clearTimeout(timer); };
  }, [tick]);
  return { online, status, refresh: () => setTick((t) => t + 1) };
}

/** 'starting' | 'stopping' | 'on' | 'off' for one simulator of the status. */
export function stateOf(sim) {
  if (sim.busy) return sim.busy;
  return sim.booted ? 'on' : 'off';
}
