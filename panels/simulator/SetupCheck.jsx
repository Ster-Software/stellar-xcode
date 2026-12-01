// The check for what the simulators need, shown instead of the screen until everything is there: a Mac with Apple
// silicon, Xcode, and idb (installed with one button).
import { useState } from 'react';
import { useT } from 'stellar';
import { Badge, Button } from 'stellar/ui';
import { call } from '../../shared/api.js';

function Step({ number, title, done, waiting, children }) {
  return (
    <div className="flex gap-2.5 border-t border-border py-2.5">
      <Badge tone={done ? 'ok' : 'default'}>{done ? '✓' : number}</Badge>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <strong className={done || waiting ? 'text-muted-foreground' : 'text-foreground'}>{title}</strong>
        {!done && !waiting && children}
      </div>
    </div>
  );
}

export function SetupCheck({ online, status, bridgeError }) {
  const t = useT();
  const [error, setError] = useState(null);
  const checks = status?.checks ?? {};
  const setup = status?.setup;
  const install = async () => {
    setError(null);
    try { await call('/setup', {}); } catch (e) { setError(e.message); }
  };

  return (
    <div className="flex flex-col p-4">
      <Step number={1} title={t('sim.setup.bridge')} done={online}>
        <span className={bridgeError ? 'text-destructive' : 'text-muted-foreground'}>{bridgeError || t('sim.setup.bridgeText')}</span>
      </Step>
      <Step number={2} title={t('sim.setup.platform')} done={online && checks.platform} waiting={!online}>
        <span className="text-destructive">{t('sim.setup.platformText')}</span>
      </Step>
      <Step number={3} title={t('sim.setup.xcode')} done={online && checks.xcode} waiting={!online}>
        <span className="text-muted-foreground">{t('sim.setup.xcodeText')} <code>sudo xcode-select -s /Applications/Xcode.app</code></span>
      </Step>
      <Step number={4} title={t('sim.setup.idb')} done={online && checks.companion && checks.grpc} waiting={!online || !checks.xcode || !checks.platform}>
        <span className="text-muted-foreground">{t('sim.setup.idbText')}</span>
        <div><Button variant="default" icon="Download" loading={setup?.running} onClick={install}>{t('sim.setup.install')}</Button></div>
        {(error || setup?.error) && <span className="text-destructive">{error || setup.error}</span>}
      </Step>
    </div>
  );
}
