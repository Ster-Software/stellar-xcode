// The real devices in the Devices section of the Xcode sidebar, as Xcode's Devices window: the iPhones, iPads and
// others Xcode reaches by cable or on the network; a click shows its details. Pairing a new one is done in Xcode; Run uses one through the
// Bouwen section's destination.
import { useEffect, useState } from 'react';
import { useExtension, useStellar } from 'stellar';
import { DeviceInfo } from './DeviceInfo.jsx';
import { Icon, ListRow } from 'stellar/ui';
import { kindIcon } from '../shared/kinds.js';

const POLL_MS = 10_000;

/** A real device's second line, here and in the Bouwen section's destinations: "iOS 18.2 · Wi-Fi". */
export const deviceSubtitle = (d) => [d.os, d.connection === 'usb' ? 'USB' : 'Wi-Fi'].filter(Boolean).join(' · ');

/** The devices' part of the Devices section: { list, count, empty, children }. */
export function useDevicesSection() {
  const extension = useExtension();
  const stellar = useStellar();
  const [devices, setDevices] = useState(null);
  useEffect(() => {
    let alive = true;
    const load = () => extension.call('devices').then((list) => alive && setDevices(list), () => alive && setDevices([]));
    load();
    const timer = setInterval(load, POLL_MS);
    return () => { alive = false; clearInterval(timer); };
  }, [extension]);

  // A click shows what the device is (DeviceInfo.jsx).
  const openInfo = (d) => stellar.openDialog(DeviceInfo, { title: d.name, subtitle: d.model || d.os, size: 'small', props: { device: { ...d, simulator: false } } });

  return {
    list: devices || [],
    count: devices?.length || 0,
    empty: devices?.length === 0,
    children: devices?.length > 0 && (
      <div>
        {devices.map((d) => (
          <ListRow key={d.id} aria-haspopup="dialog" onClick={() => openInfo(d)}>
            <Icon name={kindIcon(d.kind)} size={14} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-foreground">{d.name}</span>
              <span className="truncate text-xs">{deviceSubtitle(d)}</span>
            </span>
          </ListRow>
        ))}
      </div>
    ),
  };
}
