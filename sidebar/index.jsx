// The Xcode sidebar: Bouwen and Archives for the project's Xcode project (when it has one) and Devices: the user's
// simulators (Xcode's own) and the real devices Xcode reaches, sections under each other that share the height, as in
// the Android extension. + in Devices makes a simulator.
import { useEffect, useState } from 'react';
import { useExtension, useT } from 'stellar';
import { Empty, IconButton, Section, Sections } from 'stellar/ui';
import { setBridge, useSimulators } from '../shared/api.js';
import { useXcodeSections } from './Xcode.jsx';
import { useSimulatorSection } from './Simulators.jsx';
import { useDevicesSection } from './Devices.jsx';

// Dialogs are opened with stellar.openDialog, which asks this file for them by name.
export { ArchiveDetails } from './Xcode.jsx';
export { NewSimulator } from './NewSimulator.jsx';

export default function XcodeSidebar() {
  const t = useT();
  const extension = useExtension();
  const xcode = useXcodeSections();
  const [bridgeError, setBridgeError] = useState(null);
  useEffect(() => { extension.call('bridge').then(({ url }) => setBridge(url), (e) => setBridgeError(e.message)); }, [extension]);
  const simulators = useSimulatorSection(useSimulators(), bridgeError);
  const devices = useDevicesSection();
  return (
    <div className="flex h-full flex-col">
      <Sections id="xcode">
        {(xcode || []).map(({ id, ...section }) => <Section key={id} id={id} {...section} />)}
        <Section key="devices" id="devices" title={t('dev.title')} count={simulators.count + devices.count || undefined} weight={1}
          actions={simulators.newItem && <IconButton size="xs" icon="Plus" title={simulators.newItem.label} tooltip={false} onClick={simulators.newItem.onClick} />}>
          {simulators.children}
          {devices.children}
          {simulators.empty && devices.empty && <Empty className="min-h-16 text-xs">{t('dev.none')}</Empty>}
        </Section>
      </Sections>
    </div>
  );
}
