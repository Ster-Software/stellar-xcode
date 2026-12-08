// What a simulator or real device is, in a dialog: a click on its row in Devices opens it (▶ at the end starts a
// simulator). For a simulator the footer starts it or, while it runs, brings its panel forward.
import { useDialog, useT } from 'stellar';
import { Button, CopyButton, DIALOG_BODY, DialogFooter } from 'stellar/ui';

/** The rows of the dialog: [label, value], without the ones that are unknown. */
export function deviceRows(device, t) {
  const rows = device.simulator
    ? [
      [t('dev.type'), t('dev.simulator')],
      [t('dev.model'), device.model],
      ['OS', device.os],
      [t('dev.state'), t(device.on ? 'dev.on' : 'dev.off')],
      [t('dev.screen'), device.screen ? `${device.screen.width} × ${device.screen.height} pt` : null],
    ]
    : [
      [t('dev.type'), t('dev.device')],
      [t('dev.model'), device.model],
      ['OS', device.os],
      [t('dev.connection'), device.connection === 'usb' ? 'USB' : 'Wi-Fi'],
      [t('dev.state'), t(device.connected ? 'dev.connected' : 'dev.reachable')],
    ];
  return rows.filter(([, value]) => value);
}

/** The dialog's content; `device`: { simulator, name, model, os, udid, on?, screen?, connection?, connected? }. */
export function DeviceInfo({ device }) {
  const t = useT();
  const { close } = useDialog();
  return (
    <>
      <dl className={`${DIALOG_BODY} grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-3 pb-4 [&_dd]:m-0 [&_dt]:text-muted-foreground`}>
        {deviceRows(device, t).map(([label, value]) => <div key={label} className="contents"><dt>{label}</dt><dd>{value}</dd></div>)}
        <dt>UDID</dt>
        <dd className="flex min-w-0 items-center gap-1"><span className="truncate font-mono text-xs">{device.udid}</span><CopyButton text={device.udid} /></dd>
      </dl>
      {device.simulator && (
        <DialogFooter>
          <Button onClick={() => close()}>{t('dev.close')}</Button>
          {device.on
            ? <Button variant="default" icon="Smartphone" onClick={() => close('openPanel')}>{t('openPanel')}</Button>
            : <Button variant="default" icon="Play" onClick={() => close('start')}>{t('sim.boot')}</Button>}
        </DialogFooter>
      )}
    </>
  );
}
