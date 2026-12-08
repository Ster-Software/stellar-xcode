// One of the user's simulators, headless, in a panel of its own (panels.open with instance and props { udid }), as the
// Android emulators: its live screen in Stellar's DeviceScreen (in Stellar's case of the device, the side buttons
// pressing the simulator's), touches and typing passed on, Home, Lock and Light/Dark under it, and its log beside it. The
// simulators run in the extension's own process, the same for every window.
import { useEffect, useState } from 'react';
import { useExtension, usePanelEvent, usePanelState, useStellar, useSubtitle, useT } from 'stellar';
import { Button, DeviceScreen, Empty, Icon, IconButton, ListRow, Resizer } from 'stellar/ui';
import { call, sayGoodbye, setBridge, stateOf, streamUrl, useSimulators } from '../../shared/api.js';
import { kindIcon } from '../../shared/kinds.js';
import { rotated, rotationOf } from '../../shared/orientation.js';
import { useSimulatorInput } from './input.js';
import { ErrorBar, PlayOverlay } from './Overlay.jsx';
import { SetupCheck } from './SetupCheck.jsx';
import { Logs } from './Logs.jsx';
import { NewSimulator } from '../../sidebar/NewSimulator.jsx';
import { useCreateSimulator } from '../../sidebar/Simulators.jsx';

// The wizard is opened with stellar.openDialog, which asks this file for it by name.
export { NewSimulator };

/** The log's width beside the screen, at first and at least. */
const LOG_WIDTH = 420;
const LOG_MIN = 240;
/** iPhone 17 screen, in points; used until the bridge reports the real one. */
const DEFAULT_SCREEN = { width: 402, height: 874 };
/** DeviceScreen's device per kind of simulator (lib/devices.mjs). */
const DEVICE_OF = { phone: 'iphone', tablet: 'tablet', watch: 'watch', tv: 'tv', vision: 'vision' };
/** The simulator's button for a side button of DeviceScreen's case. */
const SIM_BUTTON = { power: 'LOCK', volumeUp: 'VOLUME_UP', volumeDown: 'VOLUME_DOWN' };

/** The bridge's address from the extension; its error when it doesn't start. */
function useBridgeAddress() {
  const extension = useExtension();
  const [error, setError] = useState(null);
  useEffect(() => { extension.call('bridge').then(({ url }) => setBridge(url), (e) => setError(e.message)); }, [extension]);
  return error;
}

/** Opened without a simulator (from Stellar's + menu): the simulators to choose from, or a new one; this panel becomes it. */
function NoneChosen() {
  const t = useT();
  const extension = useExtension();
  const stellar = useStellar();
  const bridgeError = useBridgeAddress();
  const [error, setError] = useState(null);
  const { online, status } = useSimulators();
  // The chosen (or new) simulator in this panel, the same tab; then it starts here.
  const showHere = async (udid, name) => {
    await stellar.setInstance?.({ instance: udid, props: { udid }, title: name });
    await extension.call('start', { udid });
  };
  const create = useCreateSimulator(undefined, showHere);
  if (bridgeError) return <Empty>{bridgeError}</Empty>;
  if (!status) return null;
  if (!status.ready) return <div className="h-full overflow-auto"><SetupCheck online={Boolean(online)} status={status} /></div>;
  const start = (sim) => showHere(sim.udid, sim.name).catch((e) => setError(e.message));
  const sims = status.simulators || [];
  return (
    <Empty>
      <div className="flex w-full max-w-80 flex-col items-center gap-3 text-center">
        <div className="flex flex-col gap-1">
          <strong>{t(sims.length ? 'sim.noneChosen.title' : 'sim.noneYet.title')}</strong>
          <p className="text-sm text-muted-foreground">{t(sims.length ? 'sim.noneChosen.text' : 'sim.noneYet.text')}</p>
        </div>
        {sims.length > 0 && (
          <div className="flex max-h-96 w-full flex-col gap-1 overflow-auto text-left">
            {sims.map((sim) => (
              <ListRow key={sim.udid} variant="tile" onClick={() => start(sim)}>
                <Icon name={kindIcon(sim.kind)} size={14} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-foreground">{sim.name}</span>
                  <span className="truncate text-xs">{sim.os}</span>
                </span>
                <Icon name={sim.booted ? 'CircleCheck' : 'Play'} size={14} className={sim.booted ? 'text-success' : undefined} />
              </ListRow>
            ))}
          </div>
        )}
        <Button variant={sims.length ? 'outline' : 'default'} icon="Plus" onClick={create}>{t('sim.new')}</Button>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    </Empty>
  );
}

export default function Simulator({ udid = null }) {
  if (!udid) return <NoneChosen />;
  return <SimulatorScreen udid={udid} />;
}

/**
 * The simulator's orientation while it runs: read once it is on, and `rotate(direction)` turns it (shown at once, then
 * set; a failure turns it back and says why with `onError`).
 */
function useOrientation(udid, live, onError) {
  const [orientation, setOrientation] = useState('PORTRAIT');
  useEffect(() => {
    if (!live) { setOrientation('PORTRAIT'); return undefined; }
    let gone = false;
    call(`/orientation?udid=${encodeURIComponent(udid)}`).then((data) => { if (!gone) setOrientation(data.orientation); }, () => {});
    return () => { gone = true; };
  }, [udid, live]);
  const rotate = (direction) => {
    const before = orientation;
    const next = rotated(before, direction);
    setOrientation(next);
    call('/orientation', { udid, orientation: next }).catch((error) => { setOrientation(before); onError?.(error); });
  };
  return { orientation, rotate };
}

function SimulatorScreen({ udid }) {
  const t = useT();
  const bridgeError = useBridgeAddress();
  const { online, status, refresh } = useSimulators();
  const sim = status?.simulators?.find((s) => s.udid === udid);
  // The tab says which model and OS it is (its title is the simulator's name); undefined until known, so it doesn't jump.
  useSubtitle(sim ? (sim.name === sim.model ? sim.os : `${sim.model} · ${sim.os}`) : undefined);
  const screen = sim?.screen || DEFAULT_SCREEN;
  const live = Boolean(sim) && stateOf(sim) === 'on';
  // A failed turn says why in the panel's error bar (setError, below; called later, when it is there).
  const turn = useOrientation(udid, live, (e) => setError(e?.message || String(e)));
  const input = useSimulatorInput(udid, screen, turn.orientation, turn.rotate);
  const [error, setError] = useState(null);
  const [starting, setStarting] = useState(false);
  const [showLog, setShowLog] = usePanelState('log', false);
  const [logWidth, setLogWidth] = usePanelState('logWidth', LOG_WIDTH);
  // A hidden panel can lose its picture: reconnect as soon as it is shown again. (Not on focus: a tap on the screen
  // focuses the panel, and reconnecting would cut through it.)
  const [connection, setConnection] = useState(0);
  usePanelEvent('show', () => setConnection((n) => n + 1));
  // Closing the tab shuts the simulator down at once (main.mjs, panels.onClose). The panel unloading otherwise (its
  // window closed, an older Stellar) says goodbye: it stops, when Stellar started it, unless it comes back in time.
  useEffect(() => {
    const bye = () => sayGoodbye(udid);
    window.addEventListener('pagehide', bye);
    return () => window.removeEventListener('pagehide', bye);
  }, [udid]);

  if (bridgeError) return <Empty>{bridgeError}</Empty>;
  if (online === undefined) return null;
  if (!online || !status?.ready) return <div className="h-full overflow-auto"><SetupCheck online={Boolean(online)} status={status} bridgeError={bridgeError} /></div>;
  if (!sim) return <Empty>{t('sim.gone')}</Empty>;


  const busy = sim.busy ?? (starting ? 'starting' : null);
  const fail = (e) => setError(e?.message || String(e));
  const act = (path, body = {}) => call(path, { udid, ...body }).then(refresh, fail);
  const play = async () => {
    setError(null);
    setStarting(true);
    try {
      await call('/start', { udid });
      refresh();
    } catch (e) {
      fail(e);
    } finally {
      setStarting(false);
    }
  };
  const dark = sim.appearance === 'dark';

  // The log's button in the top right corner: on the screen while the log is shut, at the end of the log's bar when open.
  const logToggle = <IconButton icon="Terminal" size="sm" title={t('sim.log')} tooltip={false} active={showLog} onClick={() => setShowLog(!showLog)} />;

  return (
    <div data-panel-edge className="flex min-h-0 flex-1">
      <div className="relative flex min-w-0 flex-1 flex-col">
        {!showLog && <div className="absolute top-2 right-2 z-10">{logToggle}</div>}
        <DeviceScreen
          device={DEVICE_OF[sim.kind]}
          onButton={live ? (name) => act('/button', { button: SIM_BUTTON[name] }) : undefined}
          src={live ? `${streamUrl(udid, status.stream)}&c=${connection}` : null}
          screen={screen}
          rotation={rotationOf(turn.orientation)}
          onTouch={live ? input.onTouch : undefined}
          onKey={live ? (event) => input.onKey(event, fail) : undefined}
          onError={fail}
          overlay={(
            <>
              {!live && <PlayOverlay busy={busy} boot={sim.boot} onPlay={play} />}
              <ErrorBar message={error} onClose={() => setError(null)} />
            </>
          )}
        />
        <div className="flex flex-none items-center justify-center gap-1 pb-2">
          <IconButton icon="Circle" size="sm" title={t('sim.home')} tooltip={false} disabled={!live} onClick={() => act('/button', { button: 'HOME' })} />
          <IconButton icon="Lock" size="sm" title={t('sim.lock')} tooltip={false} disabled={!live} onClick={() => act('/button', { button: 'LOCK' })} />
          <IconButton icon={dark ? 'Sun' : 'Moon'} size="sm" title={t(dark ? 'sim.light' : 'sim.dark')} tooltip={false} disabled={!live || !sim.appearance}
            onClick={() => act('/appearance', { appearance: dark ? 'light' : 'dark' })} />
          <IconButton icon="RotateDevice" size="sm" title={`${t('sim.rotate')}  ⌘←`} disabled={!live} onClick={() => turn.rotate('left')} />
        </div>
      </div>
      {showLog && (
        <div className="relative flex-none border-l border-border" style={{ width: logWidth }}>
          <Resizer axis="x" size={logWidth} className="-left-1 right-auto"
            onResize={(start, delta) => setLogWidth(Math.max(LOG_MIN, start - delta))} onReset={() => setLogWidth(LOG_WIDTH)} />
          <Logs udid={udid} actions={logToggle} />
        </div>
      )}
    </div>
  );
}
