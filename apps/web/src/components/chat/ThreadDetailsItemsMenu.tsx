import { T, useMessages } from "gt-react";
import {
  getClientSettings,
  updateClientSettings,
  useClientSettings,
} from "../../hooks/useSettings";
import {
  setThreadDetailsLayoutMode,
  useThreadDetailsLayoutMode,
} from "../../threadDetailsLayoutStore";
import { MenuCheckboxItem, MenuGroup, MenuGroupLabel, MenuItem, MenuSeparator } from "../ui/menu";
import {
  isDefaultThreadDetailsOrder,
  isDefaultThreadDetailsVisibility,
  resolveThreadDetailsOrder,
  resolveThreadDetailsVisibility,
  RESET_THREAD_DETAILS_ITEMS,
  setThreadDetailsItem,
  THREAD_DETAILS_ITEMS,
} from "./threadDetailsItems";

/** Menu body that shows and hides thread details items. The card's context menu and Settings share it. */
export function ThreadDetailsItemsMenuItems() {
  const layoutMode = useThreadDetailsLayoutMode();
  const visibility = useClientSettings(resolveThreadDetailsVisibility);
  const order = useClientSettings(resolveThreadDetailsOrder);
  const m = useMessages();
  return (
    <>
      <MenuCheckboxItem
        checked={layoutMode === "bar"}
        onCheckedChange={(checked) => setThreadDetailsLayoutMode(checked ? "bar" : "card")}
      >
        <T>Use bottom status bar</T>
      </MenuCheckboxItem>
      <MenuSeparator />
      <MenuGroup>
        <MenuGroupLabel>
          <T>Show in thread details</T>
        </MenuGroupLabel>
        {THREAD_DETAILS_ITEMS.map((item) => (
          <MenuCheckboxItem
            key={item.id}
            checked={visibility[item.id]}
            onCheckedChange={(checked) =>
              updateClientSettings({
                threadDetailsItems: setThreadDetailsItem(getClientSettings(), item, checked),
              })
            }
          >
            {m(item.label)}
          </MenuCheckboxItem>
        ))}
      </MenuGroup>
      <MenuSeparator />
      <MenuItem
        disabled={
          layoutMode === "bar" &&
          isDefaultThreadDetailsVisibility(visibility) &&
          isDefaultThreadDetailsOrder(order)
        }
        onClick={() => {
          setThreadDetailsLayoutMode("bar");
          updateClientSettings(RESET_THREAD_DETAILS_ITEMS);
        }}
      >
        <T>Reset to default</T>
      </MenuItem>
    </>
  );
}
