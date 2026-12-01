// "Nieuwe simulator" (+ in Devices), Xcode's Create New Simulator in Stellar's style and the same steps as Android's
// Nieuwe emulator: one dialog in steps (openDialog with layout: 'steps') in Stellar's StepsDialog.
// 1. Hardware: the kinds on the left, a search and the models with their resolution and scale.
// 2. OS version: the installed ones that run the model; with none, the newest to download.
// 3. Name, with what was chosen.
// It closes with { name, type, runtime, download }; the sidebar makes it (download: the platform to fetch first).
import { useEffect, useState } from 'react';
import { useDialog, useExtension, useT } from 'stellar';
import { DIALOG_BODY, DialogField, Icon, Input, ListRow, ScrollArea, StepsDialog } from 'stellar/ui';
import { kindIcon } from '../shared/kinds.js';

const KINDS = ['phone', 'tablet', 'watch', 'tv', 'vision'];
const PLATFORM_OF_KIND = { phone: 'iOS', tablet: 'iOS', watch: 'watchOS', tv: 'tvOS', vision: 'visionOS' };
const HARDWARE_COLUMNS = 'grid grid-cols-[minmax(0,1fr)_6.5rem_3rem] items-center gap-2';
const OS_COLUMNS = 'grid grid-cols-[minmax(0,1fr)_1.5rem] items-center gap-2';

/** A choice in a list: a plain ListRow, the picked one highlighted (aria-checked). */
function Choice({ selected, onClick, onDoubleClick, className, children }) {
  return (
    <ListRow role="radio" aria-checked={selected} onClick={onClick} onDoubleClick={onDoubleClick} className={`w-full ${className || ''}`}>
      {children}
    </ListRow>
  );
}

const resolution = (d) => (d.screen ? `${d.screen.width}×${d.screen.height}` : '');
const scale = (d) => (d.screen?.scale ? `@${d.screen.scale}x` : '');

function Hardware({ hardware, kind, setKind, device, setDevice, onNext }) {
  const t = useT();
  const [search, setSearch] = useState('');
  const needle = search.trim().toLowerCase();
  const models = hardware.filter((d) => (needle ? d.name.toLowerCase().includes(needle) : d.kind === kind));
  return (
    <div className="flex min-h-0 flex-1 gap-3 px-4 pt-2 pb-2">
      <div role="radiogroup" aria-label={t('wizard.kind')} className="flex w-32 flex-none flex-col gap-0.5">
        {KINDS.map((k) => (
          <Choice key={k} selected={!needle && k === kind} onClick={() => { setKind(k); setSearch(''); }}>
            <Icon name={kindIcon(k)} size={14} />
            <span className="truncate">{t(`wizard.category.${k}`)}</span>
          </Choice>
        ))}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Input size="lg" value={search} placeholder={t('wizard.search')} onChange={(e) => setSearch(e.target.value)} />
        <div className={`${HARDWARE_COLUMNS} px-2 text-xs text-muted-foreground`}>
          <span>{t('wizard.col.name')}</span><span>{t('wizard.col.resolution')}</span><span>{t('wizard.col.scale')}</span>
        </div>
        <ScrollArea className="min-h-0 flex-1">
          <div role="radiogroup" aria-label={t('wizard.hardware')} className="flex flex-col gap-0.5">
            {models.map((d) => (
              <Choice key={d.id} selected={d.id === device?.id} onClick={() => setDevice(d)} onDoubleClick={() => { setDevice(d); onNext(); }}
                className={HARDWARE_COLUMNS}>
                <span className="truncate text-foreground">{d.name}</span>
                <span className="tabular-nums">{resolution(d)}</span>
                <span>{scale(d)}</span>
              </Choice>
            ))}
          </div>
        </ScrollArea>
      </div>
    </div>
  );
}

function Versions({ versions, image, setImage, onNext }) {
  const t = useT();
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 px-4 pt-2 pb-2">
      <div className={`${OS_COLUMNS} px-2 text-xs text-muted-foreground`}><span>{t('wizard.col.os')}</span><span /></div>
      <ScrollArea className="min-h-0 flex-1">
        <div role="radiogroup" aria-label={t('wizard.image')} className="flex flex-col gap-0.5">
          {versions.map((v) => (
            <Choice key={v.id} selected={v.id === image?.id} onClick={() => setImage(v)} onDoubleClick={() => { setImage(v); onNext(v); }}
              className={OS_COLUMNS}>
              <span className="truncate text-foreground">{v.name}</span>
              <span>{v.download ? <Icon name="Download" size={13} /> : null}</span>
            </Choice>
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}

function Name({ device, image, name, setName, onFinish }) {
  const t = useT();
  return (
    <div className={`${DIALOG_BODY} flex flex-1 flex-col gap-4`}>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 [&_dd]:m-0 [&_dt]:text-muted-foreground">
        <dt>{t('wizard.device')}</dt><dd>{device.name} <span className="text-muted-foreground">{[resolution(device), scale(device)].filter(Boolean).join(' · ')}</span></dd>
        <dt>{t('wizard.os')}</dt><dd>{image.name}{image.download ? <span className="text-muted-foreground"> · {t('wizard.toDownload')}</span> : null}</dd>
      </dl>
      <DialogField label={t('wizard.nameLabel')}>
        <Input size="lg" value={name} autoFocus onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && name.trim()) onFinish(); }} />
      </DialogField>
    </div>
  );
}

export function NewSimulator() {
  const t = useT();
  const extension = useExtension();
  const { close } = useDialog();
  const [step, setStep] = useState(0);
  const [kind, setKind] = useState('phone');
  const [hardware, setHardware] = useState([]);
  const [device, setDevice] = useState(null);
  const [image, setImage] = useState(null);
  const [name, setName] = useState('');
  const [error, setError] = useState(null);
  useEffect(() => { extension.call('hardware').then(setHardware, (e) => setError(e.message)); }, [extension]);
  useEffect(() => { setImage(null); }, [device]);

  // The installed OS versions that run the model, newest first; with none, the newest of its platform to download.
  const platform = PLATFORM_OF_KIND[device?.kind || kind];
  const versions = device?.runtimes.length
    ? device.runtimes.map((r) => ({ id: r.id, name: r.name, download: false }))
    : [{ id: `download:${platform}`, name: t('wizard.newest', { platform }), download: platform }];
  const prepareName = async () => setName(await extension.call('freeName', { base: device.name }).catch(() => device.name));
  // A double-click on a row goes on, as Next does.
  const toImage = () => setStep(1);
  const toName = async () => { await prepareName(); setStep(2); };
  const finish = () => close({ name: name.trim(), type: device.id, runtime: image.download ? null : image.id, download: image.download || null });

  return (
    <StepsDialog title={t('wizard.title')} step={step} onStep={setStep} error={error}
      finish={{ label: t(image?.download ? 'wizard.downloadMake' : 'wizard.make'), icon: image?.download ? 'Download' : 'Plus', onClick: finish }}>
      <StepsDialog.Step subtitle={t('wizard.hardware')} ready={Boolean(device)}>
        <Hardware hardware={hardware} kind={kind} setKind={setKind} device={device} setDevice={setDevice} onNext={toImage} />
      </StepsDialog.Step>
      <StepsDialog.Step subtitle={t('wizard.image')} ready={Boolean(image)} onNext={prepareName}>
        <Versions versions={versions} image={image} setImage={setImage} onNext={toName} />
      </StepsDialog.Step>
      <StepsDialog.Step subtitle={t('wizard.name')} ready={Boolean(name.trim())}>
        {device && image && <Name device={device} image={image} name={name} setName={setName} onFinish={finish} />}
      </StepsDialog.Step>
    </StepsDialog>
  );
}
