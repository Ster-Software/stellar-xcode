// The Xcode sidebar: the bar and Archives for the project's Xcode project (when it has one) and Devices: the user's
// simulators (Xcode's own) and the real devices Xcode reaches, sections under each other that share the height, as in
// the Android extension, with Archives at the bottom. + in Devices makes a simulator.
import { useEffect, useState } from 'react';
import { useExtension, useT } from 'stellar';
import { Empty, IconButton, Section, Sections } from 'stellar/ui';
import { setBridge, useSimulators } from '../shared/api.js';
import { useXcodeSections } from './Xcode.jsx';
import { useSimulatorSection } from './Simulators.jsx';
import { useDevicesSection } from './Devices.jsx';
import { GroupHeading } from './GroupHeading.jsx';

// Dialogs are opened with stellar.openDialog, which asks this file for them by name.
export { ArchiveDetails } from './Xcode.jsx';
export { NewSimulator } from './NewSimulator.jsx';
export { DeviceInfo } from './DeviceInfo.jsx';

export default function XcodeSidebar() {
  const t = useT();
  const extension = useExtension();
  const sims = useSimulators();
  // The bar at the top, Archives under Devices. The simulators that are on go first in its destinations.
  const booted = new Set((sims.status?.simulators || []).filter((s) => s.booted).map((s) => s.udid));
  const devices = useDevicesSection();
  const [archives, bar] = useXcodeSections({ booted, devices: devices.list }) || [];
  const [bridgeError, setBridgeError] = useState(null);
  useEffect(() => { extension.call('bridge').then(({ url }) => setBridge(url), (e) => setBridgeError(e.message)); }, [extension]);
  const simulators = useSimulatorSection(sims, bridgeError);
  return (
    <div className="flex h-full flex-col">
      {bar}
      <Sections id="xcode">
        <Section key="devices" id="devices" title={t('dev.title')} count={simulators.count + devices.count || undefined} weight={1}
          actions={simulators.newItem && <IconButton size="xs" icon="Plus" title={simulators.newItem.label} tooltip={false} onClick={simulators.newItem.onClick} />}>
          {/* The simulators that are on, then the real devices (few, they would otherwise sit below every simulator), then the rest. */}
          {/* One block: the section puts space between its children, the groups sit close as in a menu. */}
          <div>
            {simulators.running && <><GroupHeading>{t('running')}</GroupHeading>{simulators.running}</>}
            {devices.children && <><GroupHeading>{t('devices')}</GroupHeading>{devices.children}</>}
            {simulators.hasOthers && <GroupHeading>{t('simulators')}</GroupHeading>}
            {simulators.children}
          </div>
          {simulators.empty && devices.empty && <Empty className="min-h-16 text-xs">{t('dev.none')}</Empty>}
        </Section>
        {archives && <Section key="archives" {...archives} />}
      </Sections>
    </div>
  );
}
