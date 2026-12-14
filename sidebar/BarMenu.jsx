// A menu in the bar above the Xcode sidebar's sections, as in Xcode's toolbar: a row with a title and a second line
// (ListRow, as the rows of the Devices section: no border or fill until pointed at) that opens a Menu. Select picks one
// value and has one line; the scheme's menu picks two (scheme and configuration).
import { Icon, ListRow, Menu, Skeleton } from 'stellar/ui';

/**
 * `title` and `subtitle`: the two lines the row shows, `icon`: before them, `items`: the menu's rows (Menu's items),
 * `label`: its name for screen readers, `onOpen`: runs as the menu opens (to look again). Without items it can't open.
 * `loading`: nothing to show yet, skeletons in the shape of the row. Both lines keep their height, empty or not, so
 * the bar never changes height while its content loads.
 */
export function BarMenu({ label, icon, title, subtitle, items, onOpen, loading = false }) {
  return (
    // Its own space around it. Under each other (a narrow bar) the full width; side by side as wide as what it shows,
    // and narrower (cut off with …) when the bar is.
    <div className="min-w-0 self-stretch p-1.5 @[254px]:self-center">
      <Menu align="left" items={items} trigger={({ open, toggle }) => (
        <ListRow aria-label={label} aria-haspopup="menu" aria-expanded={open} disabled={!items.length}
          onClick={() => { if (!open) onOpen?.(); toggle(); }}>
          {loading ? <Skeleton className="size-3.5 shrink-0" /> : icon && <Icon name={icon} size={14} />}
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="flex h-5 min-w-0 items-center text-foreground">
              {loading ? <Skeleton className="h-3 w-24" /> : <span className="truncate">{title}</span>}
            </span>
            <span className="flex h-4 min-w-0 items-center text-xs">
              {loading ? <Skeleton className="h-2.5 w-16" /> : <span className="truncate">{subtitle}</span>}
            </span>
          </span>
        </ListRow>
      )} />
    </div>
  );
}


/**
 * One of the bar's buttons: the icon with its name (`label`) under it, as in Xcode's toolbar. A ListRow, as the bar's menus: no border or fill until pointed at. `hint`: a tooltip only
 * when it adds something (why it can't, or what it does), never the name it already shows.
 */
export function BarButton({ icon, label, hint, disabled, onClick }) {
  return (
    <ListRow className="min-w-0 flex-col justify-center gap-1" aria-label={label} disabled={disabled} onClick={onClick}
      title={hint}>
      <Icon name={icon} size={14} />
      <span className="max-w-full truncate text-xs">{label}</span>
    </ListRow>
  );
}
