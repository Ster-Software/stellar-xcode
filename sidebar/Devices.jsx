// The real devices in the Devices section of the Xcode sidebar, as Xcode's Devices window: the iPhones, iPads and
// others Xcode reaches by cable or on the network. Pairing a new one is done in Xcode; Run uses one through the
// Bouwen section's destination.
import { useEffect, useState } from 'react';
import { useExtension } from 'stellar';
import { Icon, ListRow } from 'stellar/ui';
import { kindIcon } from '../shared/kinds.js';

const POLL_MS = 10_000;

/** The devices' part of the Devices section: { count, empty, children }. */
export function useDevicesSection() {
  const extension = useExtension();
  const [devices, setDevices] = useState(null);
  useEffect(() => {
    let alive = true;
    const load = () => extension.call('devices').then((list) => alive && setDevices(list), () => alive && setDevices([]));
    load();
    const timer = setInterval(load, POLL_MS);
    return () => { alive = false; clearInterval(timer); };
  }, [extension]);

  return {
    count: devices?.length || 0,
    empty: devices?.length === 0,
    children: devices?.length > 0 && (
      <div>
        {devices.map((d) => (
          <ListRow key={d.id}>
            <Icon name={kindIcon(d.kind)} size={14} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-foreground">{d.name}</span>
              <span className="truncate text-xs">{[d.os, d.connection === 'usb' ? 'USB' : 'Wi-Fi'].filter(Boolean).join(' · ')}</span>
            </span>
          </ListRow>
        ))}
      </div>
    ),
  };
}
