import { beforeEach, expect, it } from "vite-plus/test";

import { removeLocalStorageItem } from "../hooks/useLocalStorage";
import {
  pickRecentSnooze,
  RECENT_CUSTOM_SNOOZES_KEY,
  rememberCustomSnooze,
  resolveRecentSnoozes,
} from "./recentCustomSnoozes";

const at = (day: number, hour = 9) => new Date(2027, 2, day, hour);
const labels = (now: Date) => resolveRecentSnoozes(now, "24-hour").map((preset) => preset.label);
const duration = (amount: string, unit: "minutes" | "hours" | "days") =>
  ({ mode: "duration", amount, unit }) as const;

beforeEach(() => removeLocalStorageItem(RECENT_CUSTOM_SNOOZES_KEY));

it("lists the last three custom snoozes, last used first, without repeats", () => {
  rememberCustomSnooze(duration("2", "hours"), at(1, 9));
  rememberCustomSnooze(duration("4", "days"), at(1, 10));
  rememberCustomSnooze(duration("45", "minutes"), at(1, 11));
  rememberCustomSnooze(duration("5", "hours"), at(1, 12));
  expect(labels(at(1, 13))).toEqual(["In 5 hours", "In 45 minutes", "In 4 days"]);

  const id = resolveRecentSnoozes(at(1, 13), "24-hour")[2]!.id;
  expect(pickRecentSnooze(id, at(1, 14), "24-hour")?.snoozedUntil).toBe(at(5, 14).toISOString());
  expect(labels(at(1, 15))).toEqual(["In 4 days", "In 5 hours", "In 45 minutes"]);
});

it("drops a snooze 72 hours after its last use", () => {
  rememberCustomSnooze(duration("2", "hours"), at(1));
  rememberCustomSnooze(duration("5", "hours"), at(2));
  expect(labels(at(3, 23))).toEqual(["In 5 hours", "In 2 hours"]);
  expect(labels(at(4))).toEqual(["In 5 hours"]);
  expect(labels(at(5))).toEqual([]);
});

it("keeps a picked date until it passes, then fills its place", () => {
  rememberCustomSnooze(duration("2", "hours"), at(1, 8));
  for (const time of ["12:00", "15:00", "16:00"])
    rememberCustomSnooze({ mode: "date", date: "2027-03-02", time }, at(1, 9));
  const [latest] = resolveRecentSnoozes(at(1, 10), "24-hour");
  expect(latest).toMatchObject({
    label: "Tomorrow",
    whenLabel: "16:00",
    snoozedUntil: at(2, 16).toISOString(),
  });
  expect(labels(at(2, 13))).toEqual(["Today", "Today", "In 2 hours"]);
  expect(pickRecentSnooze(latest!.id, at(2, 17), "24-hour")).toBeUndefined();
});
