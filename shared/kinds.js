// The icon for each kind of device (simctl's product families), the same in the sidebar, the wizard and the panel.
export const KIND_ICON = { phone: 'Smartphone', tablet: 'Tablet', watch: 'Watch', tv: 'Tv', vision: 'Vision' };

export const kindIcon = (kind) => KIND_ICON[kind] || 'Smartphone';
