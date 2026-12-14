// A group's heading in the Devices section (Aan, Apparaten, Simulators): the same as a heading in Stellar's menus
// (MenuHeading), so it matches the Bouwen section's destinations.
export const GroupHeading = ({ children }) => (
  <div className="flex items-center gap-1.5 px-2 pt-2 pb-1 text-[12.5px] text-muted-foreground">{children}</div>
);
