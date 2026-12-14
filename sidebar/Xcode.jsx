// The Xcode part of the sidebar (was Stellar's own Xcode tab): a bar to pick project, scheme, configuration, team and
// destination, and to Run, Build, Test, Clean or Archive in a terminal tab; and the archives of the scheme, each with its
// details and an upload to App Store Connect. The main code (main.mjs, lib/xcode.mjs) does the work.
import { useCallback, useEffect, useState } from 'react';
import { useDialog, useExtension, useStellar, useT } from 'stellar';
import { Button, Icon, IconButton } from 'stellar/ui';
import { BarButton, BarMenu } from './BarMenu.jsx';
import { kindIcon } from '../shared/kinds.js';
import { deviceSubtitle } from './Devices.jsx';

const TASKS = [
  { action: 'run', label: 'Run', icon: 'Play' },
  { action: 'build', label: 'Build', icon: 'Hammer' },
  { action: 'test', label: 'Test', icon: 'Flask' },
  { action: 'clean', label: 'Clean', icon: 'Broom' },
  { action: 'archive', label: 'Archive', icon: 'Archive', titleKey: 'archiveTitle' },
];
const destKey = (d) => d.id || `generic:${d.platform}`;
// As a row of the Devices section: the kind's icon, the name, and the platform with its version below it.
const destKind = (d) => (d.platform === 'macOS' ? 'mac' : /iPad/.test(d.name) ? 'tablet' : /watch/i.test(d.platform) ? 'watch'
  : /tv/i.test(d.platform) ? 'tv' : /vision|xr/i.test(d.platform) ? 'vision' : 'phone');
const destIcon = (d) => (destKind(d) === 'mac' ? 'Computer' : kindIcon(destKind(d)));
const destSubtitle = (d) => [d.platform.replace(/ Simulator$/, ''), d.os].filter(Boolean).join(' ');
const pick = (list, chosen, preferred) => (list?.includes(chosen) ? chosen : list?.includes(preferred) ? preferred : list?.[0] || null);

/**
 * By default a simulator that is on (the one you're using), else a real iPhone or iPad Xcode reaches, else an iPhone
 * simulator (Xcode's usual first choice).
 */
function defaultDestination(list, booted) {
  const concrete = list.filter((d) => !d.generic);
  return concrete.find((d) => booted.has(d.id)) || concrete.find((d) => d.platform === 'iOS')
    || concrete.find((d) => d.platform === 'iOS Simulator' && /^iPhone/.test(d.name)) || concrete[0] || list[0] || null;
}

// The menu's groups; the simulators that are on (`booted`: their udids) in one of their own, at the top.
const groups = (booted) => [
  ['running', (d) => booted.has(d.id)],
  ['devices', (d) => !d.generic && !/Simulator$/.test(d.platform)],
  ['simulators', (d) => !d.generic && /Simulator$/.test(d.platform) && !booted.has(d.id)],
  ['generic', (d) => d.generic],
];

/** One of the main code's answers as `{ data, error, loading, reload }`; `args` null: not asked (yet). */
function useCall(extension, method, args) {
  const key = args === null ? null : JSON.stringify(args);
  const [state, setState] = useState({ data: null, error: '', loading: key !== null });
  const reload = useCallback(() => {
    if (key === null) { setState({ data: null, error: '', loading: false }); return Promise.resolve(); }
    setState((s) => ({ ...s, loading: true }));
    return extension.call(method, JSON.parse(key)).then((data) => setState({ data, error: '', loading: false }), (e) => setState({ data: null, error: e.message, loading: false }));
  }, [extension, method, key]);
  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload };
}


const archiveDate = (archive, t, locale) => (archive.created
  ? new Date(archive.created).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) : t('dateUnknown'));

/** An archive's details, in a dialog (opened with openDialog from the Archives section). */
export function ArchiveDetails({ archive, locale }) {
  const t = useT();
  const extension = useExtension();
  const dialog = useDialog();
  const upload = () => extension.call('run', { task: { action: 'upload', scheme: archive.scheme, archivePath: archive.path } }).then(() => dialog.close(true));
  return (
    <div className="p-6">
      <div className="mb-6 flex items-center gap-4 [&>div]:flex [&>div]:flex-col [&>div]:gap-[5px] [&_strong]:text-[18px] [&_span]:text-muted-foreground">
        <Icon name="Archive" size={28} />
        <div><strong>{archive.name}</strong><span>{archive.version}{archive.build ? ` (${archive.build})` : ''}</span></div>
      </div>
      <dl className="mb-6 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-3 [&_dt]:text-muted-foreground [&_dd]:m-0 [&_dd]:wrap-anywhere">
        <dt>Scheme</dt><dd>{archive.scheme}</dd>
        <dt>{t('created')}</dt><dd>{archiveDate(archive, t, locale)}</dd>
        <dt>Bundle ID</dt><dd>{archive.bundleId || t('noApp')}</dd>
        <dt>{t('location')}</dt><dd>{archive.path}</dd>
      </dl>
      <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-5">
        <Button variant="outline" icon="ExternalLink" autoFocus onClick={() => extension.call('open', { path: archive.path })}>{t('openXcode')}</Button>
        <Button variant="default" icon="Upload" disabled={!archive.uploadable} title={t('uploadTitle')} onClick={upload}>{t('upload')}</Button>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">{t('uploadNote')}</p>
    </div>
  );
}

/**
 * The Archives section, as props for <Section>, and the bar above the sections (project, scheme, configuration, team,
 * destination and the actions). Null while the project has no Xcode project. `booted`: the
 * udids of the simulators that are on, listed first among the destinations. `devices`: the real devices (Devices
 * section), whose kind, version and connection their destinations show, as in that section.
 */
export function useXcodeSections({ booted = new Set(), devices = [] } = {}) {
  const t = useT();
  const extension = useExtension();
  const stellar = useStellar();
  // Dates as the computer shows them.
  const locale = undefined;
  const info = useCall(extension, 'info', {});
  const formatter = useCall(extension, 'formatter', {});
  const teams = useCall(extension, 'teams', {});
  const [choices, setChoices] = useState({});
  useEffect(() => { extension.call('choices').then(setChoices, () => {}); }, [extension]);
  const choose = (patch) => { setChoices((c) => ({ ...c, ...patch })); extension.call('choose', patch).catch(() => {}); };
  const failed = (title) => (e) => extension.call('failed', { title, message: e.message }).catch(() => {});

  const projects = info.data?.projects || [];
  const project = pick(projects.map((p) => p.path), choices.project);
  const schemes = useCall(extension, 'schemes', project ? { project } : null);
  const scheme = pick(schemes.data?.schemes, choices.scheme);
  const configuration = pick(schemes.data?.configurations, choices.configuration, 'Debug');
  const destinations = useCall(extension, 'destinations', scheme ? { project, scheme } : null);
  const list = destinations.data || [];
  const destination = list.find((d) => destKey(d) === choices.destination) || defaultDestination(list, booted);
  const team = teams.data?.some((x) => x.id === choices.team) ? choices.team : '';
  const archives = useCall(extension, 'archives', scheme ? { scheme } : null);
  // New archives show up by themselves (Xcode's Organizer, or an archive that just finished).
  useEffect(() => {
    if (!scheme) return undefined;
    const timer = setInterval(archives.reload, 10000);
    return () => clearInterval(timer);
  }, [scheme, archives.reload]);
  useEffect(() => { if (schemes.error) failed(t('schemesFailed'))({ message: schemes.error }); }, [schemes.error]); // eslint-disable-line react-hooks/exhaustive-deps

  // A real device as in the Devices section (Xcode's destination has no version or connection), else from the destination.
  const rowLook = (d) => {
    const device = !d.generic && devices.find((x) => x.udid === d.id || x.id === d.id);
    return device ? { icon: kindIcon(device.kind), subtitle: deviceSubtitle(device) } : { icon: destIcon(d), subtitle: destSubtitle(d) };
  };
  // The destinations as menu rows, under a heading per group (running, devices, simulators, any device).
  const destinationItems = groups(booted).flatMap(([heading, test]) => {
    const rows = list.filter(test).map((d) => ({ label: d.name, ...rowLook(d), chevron: false, checked: destKey(d) === destKey(destination || {}), onClick: () => choose({ destination: destKey(d) }) }));
    return rows.length ? [{ heading: t(heading) }, ...rows] : [];
  });

  if (!info.data || !projects.length) return null;
  const ready = Boolean(scheme && configuration && destination);
  const start = (action) => extension.call('run', { task: { action, project, scheme, configuration, destination, team: team || null } }).catch(failed(action));
  // Run needs a real device or simulator; the rest also builds for "any device".
  const canDo = (x) => ready && !(x.action === 'run' && destination.generic);


  const archivesSection = {
    id: 'archives',
    flush: true,
    title: 'Archives',
    count: archives.data?.length,
    weight: 1,
    actions: scheme && <IconButton size="sm" icon="RotateCw" title={t('refreshArchives')} tooltip={false} disabled={archives.loading} onClick={archives.reload} />,
    children: !scheme ? <div className="p-4 text-center text-muted-foreground">{t('pickScheme')}</div> : (
      <>
        {archives.error && <div className="p-4 text-center text-muted-foreground">{t('archivesError')}</div>}
        {archives.data?.length === 0 && <div className="p-4 text-center text-muted-foreground">{t('noArchives', { scheme })}</div>}
        <div className="flex flex-col gap-1" role="group" aria-label="Archives">
          {archives.data?.map((archive) => (
            <button type="button" key={archive.path} className="flex w-full cursor-pointer items-center gap-2.5 rounded-md border border-transparent bg-transparent px-[7px] py-2 text-left hover:bg-accent" aria-haspopup="dialog"
              onClick={() => stellar.openDialog(ArchiveDetails, { title: archive.name, subtitle: t('archive'), icon: 'Xcode', props: { archive, locale } }).then(archives.reload)}>
              <Icon name="Archive" size={15} />
              <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
                <span className="truncate">{archive.name} {archive.version}{archive.build ? ` (${archive.build})` : ''}</span>
                <span className="text-xs text-muted-foreground">{archiveDate(archive, t, locale)}</span>
              </span>
            </button>
          ))}
        </div>
      </>
    ),
  };
  // The bar above the sections, as Xcode's toolbar: scheme with its configuration and the destination (opening their
  // menu looks for them again), and under them a button for every action. What went wrong loading them in red under it.
  // The project (workspace) with its path in the project above the schemes; with more than one, picking one switches.
  const schemeItems = schemes.data ? [
    { heading: 'Project' },
    ...projects.map((p) => ({ label: p.name, icon: 'Xcode', subtitle: p.path, chevron: false, checked: p.path === project, onClick: () => choose({ project: p.path }) })),
    { heading: 'Scheme' },
    ...schemes.data.schemes.map((x) => ({ label: x, chevron: false, checked: x === scheme, onClick: () => choose({ scheme: x }) })),
    { heading: t('configuration') },
    ...schemes.data.configurations.map((c) => ({ label: c, chevron: false, checked: c === configuration, onClick: () => choose({ configuration: c }) })),
    // The team that signs, when the Mac knows any (Xcode's accounts); the project's own by default.
    ...(teams.data?.length ? [
      { heading: 'Team' },
      ...[{ id: '', name: t('projectTeam') }, ...teams.data].map((x) => ({
        label: x.name, subtitle: x.id || undefined, chevron: false, checked: x.id === team, onClick: () => choose({ team: x.id }),
      })),
    ] : []),
  ] : [];
  const problem = schemes.error ? t('schemesError') : destinations.error ? t('destinationsError')
    : scheme && !destinations.loading && !list.length ? t('noDestinations', { scheme }) : '';
  const bar = (
    // A container: how wide the sidebar is decides the layout (Stellar's is 170–560px, 260 to start with). Narrow, scheme
    // and destination under each other; side by side from the sidebar's width to start with (260px), which leaves 254px
    // inside its card (4px margin, 1px border either side; Sidebar.jsx). No Tailwind size for it: @3xs is 256.
    <div className="@container flex shrink-0 flex-col border-b border-sidebar-border">
      <div className="flex flex-col @[254px]:flex-row @[254px]:items-stretch">
        {/* Scheme and configuration in one menu, as Xcode's scheme menu: the scheme, its configuration under it. */}
        <BarMenu label="Scheme" icon="Xcode" title={scheme} subtitle={configuration} items={schemeItems} loading={!schemes.data && !schemes.error} onOpen={() => { schemes.reload(); teams.reload(); }} />
        {/* Scheme › destination, as in Xcode's toolbar; under each other the arrow points down. */}
        <Icon name="ChevronDown" size={14} className="shrink-0 self-center text-muted-foreground @[254px]:hidden" />
        <Icon name="ChevronRight" size={14} className="hidden shrink-0 self-center text-muted-foreground @[254px]:block" />
        <BarMenu label={t('destination')} icon={destination && rowLook(destination).icon} title={destination?.name}
          subtitle={destination && rowLook(destination).subtitle} items={destinationItems} onOpen={destinations.reload}
          loading={!destination && !problem} />
      </div>
      {/* Every action as a button of its own, as Xcode's ▶ and its Product menu, and Xcode itself at the end: the icon with
          its name under it, sharing the bar's width; under that width three by three, on two lines. */}
      <div className="grid grid-cols-3 gap-0.5 border-t border-sidebar-border p-1.5 @[254px]:grid-cols-6">
        {TASKS.map((x) => {
          const hint = x.action === 'run' && destination?.generic ? t('pickDevice') : x.titleKey ? t(x.titleKey) : undefined;
          return <BarButton key={x.action} icon={x.icon} label={x.label} hint={hint} disabled={!canDo(x)} onClick={() => start(x.action)} />;
        })}
        <BarButton icon="ExternalLink" label="Xcode" hint={t('openXcode')} onClick={() => extension.call('open', { project })} />
      </div>
      {problem && <div className="border-t border-sidebar-border px-2 py-1.5 text-xs whitespace-pre-wrap text-destructive">{problem}</div>}
      {formatter.data === false && (
        <div className="m-2 mt-0 flex gap-[9px] rounded-lg bg-muted px-[11px] py-2.5 text-[12px]">
          <Icon name="Sparkles" size={14} className="mt-px shrink-0 text-foreground" />
          <div className="flex min-w-0 flex-col items-start gap-1 [&_p]:mb-1.5 [&_p]:text-muted-foreground [&_p]:leading-[1.45]">
            <strong>{t('formatterTitle')}</strong>
            <p>{t('formatterText')}</p>
            <Button variant="default" icon="Download" onClick={() => extension.call('installFormatter').then(() => setTimeout(formatter.reload, 15000))}>{t('formatterInstall')}</Button>
          </div>
        </div>
      )}
    </div>
  );
  return [archivesSection, bar];
}
