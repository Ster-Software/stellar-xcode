// The simulators in the Devices section of the Xcode sidebar, a device manager for the user's own simulators (Xcode's,
// the same in every project): each with its name and OS. As many run as you start, each in a panel of its own: a click
// shows what it is (DeviceInfo.jsx, with Starten or Paneel openen); ▶/■ at the end starts it in its panel (which shows it
// booting) or stops it, right-click for the rest (remove). Nieuwe simulator under the section's + opens the wizard (NewSimulator.jsx).
import { useState } from 'react';
import { useExtension, useStellar, useT } from 'stellar';
import { Button, ContextMenu, Icon, IconButton, ListRow } from 'stellar/ui';
import { NewSimulator } from './NewSimulator.jsx';
import { DeviceInfo } from './DeviceInfo.jsx';
import { call, stateOf } from '../shared/api.js';
import { kindIcon } from '../shared/kinds.js';

/** What is missing before simulators can run (idb), with the button that installs it. */
function Missing({ status }) {
  const t = useT();
  const [error, setError] = useState(null);
  const install = () => call('/setup', {}).catch((e) => setError(e.message));
  if (!status.checks.platform || !status.checks.xcode) {
    return <p className="pt-1 text-muted-foreground">{t(status.checks.platform ? 'sim.setup.xcodeMissing' : 'sim.setup.platformText')}</p>;
  }
  return (
    <div className="flex flex-col items-start gap-2 pt-1">
      <p className="text-muted-foreground">{t('sim.setup.idbShort')}</p>
      <Button size="sm" variant="default" icon="Download" loading={status.setup?.running} onClick={install}>{t('sim.setup.install')}</Button>
      {(error || status.setup?.error) && <p className="text-destructive">{error || status.setup.error}</p>}
    </div>
  );
}

/** One simulator: a click shows its details, ▶/■ starts or stops it. */
function SimRow({ sim, state, onOpen, onToggle, onMenu }) {
  const t = useT();
  const busy = state === 'starting' || state === 'stopping';
  return (
    <div className="flex items-center gap-1" onContextMenu={onMenu}>
      <ListRow onClick={onOpen} className="flex-1" aria-haspopup="dialog">
        <Icon name={kindIcon(sim.kind)} size={14} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-foreground">{sim.name}</span>
          <span className="truncate text-xs">{sim.name === sim.model ? sim.os : `${sim.model} · ${sim.os}`}</span>
        </span>
      </ListRow>
      {busy ? <IconButton size="sm" icon="LoaderRing" className="[&_svg]:animate-spin" title={t(`sim.${state}`)} tooltip={false} disabled />
        : <IconButton size="sm" icon={state === 'on' ? 'Stop' : 'Play'} title={t(state === 'on' ? 'sim.shutdown' : 'sim.boot')} tooltip={false} onClick={onToggle} />}
    </div>
  );
}

/**
 * Opens the wizard and makes what it gives (downloading the OS first when needed); errors as a toast. `into(udid)`: the
 * made simulator goes there instead of a panel of its own (the empty panel it was made from becomes it).
 */
export function useCreateSimulator(onDone = () => {}, into = null) {
  const t = useT();
  const extension = useExtension();
  const stellar = useStellar();
  return async () => {
    try {
      const made = await stellar.openDialog(NewSimulator, { title: t('wizard.title'), layout: 'steps' });
      if (!made) return;
      const { download, ...spec } = made;
      if (download) await extension.call('downloadAndCreate', { ...spec, platform: download });
      else if (into) await into(await extension.call('make', spec), spec.name);
      else await extension.call('create', spec);
      onDone();
    } catch (e) {
      extension.call('failed', { title: t('sim.new'), message: e.message }).catch(() => {});
    }
  };
}

/** The simulators' part of the Devices section: { count, newItem (for +), empty, children }. `simulators`: useSimulators(). */
export function useSimulatorSection({ online, status, refresh }, bridgeError) {
  const t = useT();
  const extension = useExtension();
  const stellar = useStellar();
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(null); // { udid, action } until the server answers
  const [menu, setMenu] = useState(null); // { at, sim }
  const create = useCreateSimulator(refresh);

  const act = async (path, body, mark) => {
    setError(null);
    setPending(mark);
    try {
      await call(path, body);
      refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setPending(null);
    }
  };
  const openPanel = (sim) => extension.call('openPanel', { udid: sim.udid }).catch(() => {});
  // Starting goes through the extension: it opens the simulator's own panel and starts it there.
  const start = (sim) => extension.call('start', { udid: sim.udid }).then(refresh, (e) => setError(e.message));
  const stop = (sim) => act('/shutdown', { udid: sim.udid }, { udid: sim.udid, action: 'stopping' });
  const remove = async (sim) => {
    const ok = await stellar.dialogs.confirm({
      title: t('sim.removeTitle', { name: sim.name }), subtitle: t('sim.removeText'), confirm: t('sim.remove'), destructive: true,
    });
    if (ok) act('/delete', { udid: sim.udid }, { udid: sim.udid, action: 'stopping' });
  };
  const state = (sim) => (pending?.udid === sim.udid ? pending.action : stateOf(sim));
  // A click on a row: its details; the dialog's button starts it or brings its panel forward.
  const openInfo = async (sim) => {
    const on = state(sim) !== 'off';
    const device = { simulator: true, name: sim.name, model: sim.model, os: sim.os, udid: sim.udid, screen: sim.screen, on };
    const chosen = await stellar.openDialog(DeviceInfo, { title: sim.name, subtitle: sim.name === sim.model ? sim.os : `${sim.model} · ${sim.os}`, size: 'small', props: { device } });
    if (chosen === 'start') start(sim);
    else if (chosen === 'openPanel') openPanel(sim);
  };

  const ready = online && status?.ready;
  const sims = status?.simulators || [];
  const menuItems = (sim) => {
    const on = state(sim) === 'on';
    return [
      on ? { label: t('openPanel'), icon: 'Smartphone', onClick: () => openPanel(sim) } : { label: t('sim.boot'), icon: 'Play', onClick: () => start(sim) },
      ...(on ? [{ label: t('sim.shutdown'), icon: 'Stop', onClick: () => stop(sim) }] : []),
      { separator: true },
      { label: t('sim.remove'), icon: 'Trash2', destructive: true, onClick: () => remove(sim) },
    ];
  };

  const row = (sim) => (
    <SimRow key={sim.udid} sim={sim} state={state(sim)}
      onOpen={() => openInfo(sim)}
      onToggle={() => (state(sim) === 'on' ? stop(sim) : start(sim))}
      onMenu={(e) => { e.preventDefault(); setMenu({ at: { x: e.clientX, y: e.clientY }, sim }); }} />
  );
  // The ones that are on in a group of their own, at the top of the section (as in Bouwen's destinations).
  const running = ready ? sims.filter((sim) => sim.booted) : [];
  const others = ready ? sims.filter((sim) => !sim.booted) : [];

  return {
    count: ready ? sims.length + (status.making?.length || 0) : 0,
    running: running.length > 0 && <div>{running.map(row)}</div>,
    hasOthers: others.length > 0 || Boolean(ready && status.making?.length),
    newItem: ready ? { label: t('sim.new'), icon: 'Plus', onClick: create } : null,
    empty: ready && sims.length === 0 && !status.making?.length,
    children: (
      <div>
        {bridgeError && <p className="text-destructive">{bridgeError}</p>}
        {online && status && !status.ready && <Missing status={status} />}
        {others.map(row)}
        {ready && (status.making || []).map((m) => (
          <div key={m.name} className="flex items-center gap-2.5 px-2 py-2 text-muted-foreground">
            <Icon name="LoaderRing" size={14} className="animate-spin" />
            <span className="min-w-0 flex-1 truncate text-foreground">{m.name}</span>
          </div>
        ))}
        {error && <p className="pt-2 text-destructive">{error}</p>}
        {menu && <ContextMenu at={menu.at} items={menuItems(menu.sim)} onClose={() => setMenu(null)} />}
      </div>
    ),
  };
}
