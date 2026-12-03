// One field with an icon button in front and a choice after it (shadcn's input group): the icon does something, the
// rest of the field picks from a menu. The action (Run, Build, …) and the destination (↻ searches again) both use it.
// A Menu with a ghost trigger, as the HTTP extension's method: Select's ghost variant is newer than Stellar 2.0.9.
import { Icon, InputGroup, InputGroupAddon, InputGroupButton, Menu } from 'stellar/ui';

/**
 * `icon`, `iconLabel`, `iconTitle`, `iconDisabled`, `onIcon`: the button in front. `label`: what the field shows,
 * `items`: the menu's rows (Menu's items), `menuLabel`: the field's name for screen readers. `tone="destructive"`: the
 * label in red (it says what went wrong). Without items the field can't open.
 */
export function ActionField({ icon, iconLabel, iconTitle, iconDisabled, onIcon, label, items, menuLabel, tone }) {
  return (
    <InputGroup>
      <InputGroupAddon>
        <InputGroupButton size="icon-xs" aria-label={iconLabel} title={iconTitle} disabled={iconDisabled} onClick={onIcon}>
          <Icon name={icon} size={14} />
        </InputGroupButton>
      </InputGroupAddon>
      <div className="min-w-0 flex-1 pr-1">
        <Menu align="left" items={items} trigger={({ open, toggle }) => (
          <InputGroupButton className="w-full justify-between" aria-label={menuLabel} aria-haspopup="menu" aria-expanded={open}
            disabled={!items.length} onClick={toggle}>
            <span className={tone === 'destructive' ? 'truncate text-destructive' : 'truncate'}>{label}</span>
            <Icon name="ChevronsUpDown" size={14} className="text-muted-foreground" />
          </InputGroupButton>
        )} />
      </div>
    </InputGroup>
  );
}
