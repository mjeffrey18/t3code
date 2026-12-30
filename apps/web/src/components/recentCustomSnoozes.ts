import {
  localSnoozeDate,
  resolveCustomSnooze,
  resolveSnoozePreset,
  type CustomSnoozeInput,
  type SnoozePreset,
} from "@t3tools/client-runtime/state/thread-settled";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import * as Schema from "effect/Schema";
import { mSource, msg } from "gt-react";

import { readLocalStorageValue, writeLocalStorageValue } from "../hooks/useLocalStorage";
import type { MessageResolver } from "../i18n/messages";
import { getFormattingLocale } from "../i18n/runtime";
import { formatShortTimestamp } from "../timestampFormat";

const SHOWN_COUNT = 3;
// Some stored dates pass before they expire, so keep spares to fill their places.
const STORED_COUNT = 10;
const EXPIRES_AFTER_MS = 72 * 3_600_000;
const ID_PREFIX = "recent:";
export const RECENT_CUSTOM_SNOOZES_KEY = "t3code:custom:recent-snoozes:v1";

const RecentSnooze = Schema.Struct({
  choice: Schema.Union([
    Schema.Struct({ kind: Schema.Literal("after"), minutes: Schema.Int }),
    Schema.Struct({ kind: Schema.Literal("date"), date: Schema.String, time: Schema.String }),
  ]),
  usedAt: Schema.Number,
});
type RecentSnooze = typeof RecentSnooze.Type;
type RecentChoice = RecentSnooze["choice"];
const RecentSnoozes = Schema.Array(RecentSnooze);

const MINUTES_PER_UNIT = { minutes: 1, hours: 60, days: 24 * 60 };

function choiceId(choice: RecentChoice): string {
  return choice.kind === "after"
    ? `${ID_PREFIX}after:${choice.minutes}`
    : `${ID_PREFIX}date:${choice.date}T${choice.time}`;
}

function readRecent(now: Date): ReadonlyArray<RecentSnooze> {
  return readLocalStorageValue(RECENT_CUSTOM_SNOOZES_KEY, [], RecentSnoozes).filter(
    ({ usedAt }) => now.getTime() - usedAt < EXPIRES_AFTER_MS,
  );
}

function remember(choice: RecentChoice, now: Date) {
  const id = choiceId(choice);
  writeLocalStorageValue(
    RECENT_CUSTOM_SNOOZES_KEY,
    [
      { choice, usedAt: now.getTime() },
      ...readRecent(now).filter((recent) => choiceId(recent.choice) !== id),
    ].slice(0, STORED_COUNT),
    [],
    RecentSnoozes,
  );
}

export function rememberCustomSnooze(input: CustomSnoozeInput, now: Date) {
  if (input.mode === "date") {
    remember({ kind: "date", date: input.date, time: input.time }, now);
    return;
  }
  const amount = Number(input.amount.trim().replace(",", "."));
  remember(
    { kind: "after", minutes: Math.max(1, Math.round(amount * MINUTES_PER_UNIT[input.unit])) },
    now,
  );
}

function resolveChoice(
  choice: RecentChoice,
  now: Date,
  timestampFormat: TimestampFormat,
  resolve: MessageResolver,
): SnoozePreset | null {
  const locale = getFormattingLocale();
  const formatTime = (date: Date) =>
    formatShortTimestamp(date.toISOString(), timestampFormat, locale);
  const id = choiceId(choice);
  if (choice.kind === "after") {
    const preset = resolveSnoozePreset(choice, now, formatTime, resolve, locale);
    return preset && { ...preset, id };
  }
  const snoozedUntil = resolveCustomSnooze({ mode: "date", ...choice }, now);
  if (snoozedUntil === null) return null;
  const wake = new Date(snoozedUntil);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const label =
    choice.date === localSnoozeDate(now)
      ? resolve(msg("Today"))
      : choice.date === localSnoozeDate(tomorrow)
        ? resolve(msg("Tomorrow"))
        : wake.toLocaleDateString(locale, {
            weekday: "short",
            month: "short",
            day: "numeric",
            year: wake.getFullYear() === now.getFullYear() ? undefined : "numeric",
          });
  return { id, label, whenLabel: formatTime(wake), snoozedUntil };
}

/** The latest custom snoozes that can still be used, last used first. */
export function resolveRecentSnoozes(
  now: Date,
  timestampFormat: TimestampFormat,
  resolve: MessageResolver = mSource,
): ReadonlyArray<SnoozePreset> {
  return readRecent(now)
    .flatMap(({ choice }) => resolveChoice(choice, now, timestampFormat, resolve) ?? [])
    .slice(0, SHOWN_COUNT);
}

export function isRecentSnoozeId(id: string): boolean {
  return id.startsWith(ID_PREFIX);
}

/** Resolves a recent snooze as picked and moves it to the top of the list. */
export function pickRecentSnooze(
  id: string,
  now: Date,
  timestampFormat: TimestampFormat,
  resolve: MessageResolver = mSource,
): SnoozePreset | undefined {
  const recent = readRecent(now).find(({ choice }) => choiceId(choice) === id);
  const picked = recent && resolveChoice(recent.choice, now, timestampFormat, resolve);
  if (!picked) return undefined;
  remember(recent.choice, now);
  return picked;
}
