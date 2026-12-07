import type { WindowPreset } from "./config.js";

export interface TimeWindow {
  preset: WindowPreset | "custom";
  since: Date;
  until: Date;
  phrase: string;
}

const DURATION_MS: Record<WindowPreset, number> = {
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
};

/** Weekday gate and the pinned scheduled week. Dubai is UTC+4 with no daylight saving. */
export const SCHEDULE_TIMEZONE = "Asia/Dubai";

const WEEKDAY_FROM_SUNDAY: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function windowPhrase(preset: WindowPreset | "custom"): string {
  if (preset === "24h") return "past 24 hours";
  if (preset === "7d") return "last week";
  return "the selected window";
}

export function resolveWindow(input: {
  preset: WindowPreset;
  now: Date;
  override?: WindowPreset;
  since?: string;
  until?: string;
  /** Scheduled weekly run: end at Monday 00:00 in the schedule timezone, not at now. */
  scheduledWeek?: boolean;
  scheduleTimezone?: string;
}): TimeWindow {
  if (input.since || input.until) {
    if (!input.since || !input.until) {
      throw new Error("Both --since and --until are required for an explicit window.");
    }
    const since = new Date(input.since);
    const until = new Date(input.until);
    if (Number.isNaN(since.getTime()) || Number.isNaN(until.getTime())) {
      throw new Error("--since and --until must be ISO timestamps.");
    }
    if (since >= until) throw new Error("--since must be earlier than --until.");
    const preset = input.override ?? "custom";
    return { preset, since, until, phrase: windowPhrase(preset) };
  }
  if (input.scheduledWeek) {
    const until = startOfWeek(input.now, input.scheduleTimezone ?? SCHEDULE_TIMEZONE);
    const since = new Date(until.getTime() - DURATION_MS["7d"]);
    return { preset: "7d", since, until, phrase: windowPhrase("7d") };
  }
  const preset = input.override ?? input.preset;
  const until = input.now;
  const since = new Date(until.getTime() - DURATION_MS[preset]);
  return { preset, since, until, phrase: windowPhrase(preset) };
}

function calendarInTimeZone(date: Date, timeZone: string): { year: number; month: number; day: number; weekday: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    weekday: parts.weekday ?? "",
  };
}

function zoneOffsetMs(date: Date, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  const hour = Number(parts.hour) === 24 ? 0 : Number(parts.hour);
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    hour,
    Number(parts.minute),
    Number(parts.second),
  );
  return asUtc - date.getTime();
}

/** Monday 00:00 in `timeZone` at or before `now`. */
export function startOfWeek(now: Date, timeZone: string): Date {
  const calendar = calendarInTimeZone(now, timeZone);
  const weekday = WEEKDAY_FROM_SUNDAY[calendar.weekday];
  if (weekday === undefined) throw new Error(`Could not read the weekday in ${timeZone}.`);
  const daysBack = (weekday + 6) % 7;
  const probe = new Date(Date.UTC(calendar.year, calendar.month - 1, calendar.day, 12, 0, 0));
  const midnight = Date.UTC(calendar.year, calendar.month - 1, calendar.day, 0, 0, 0) - zoneOffsetMs(probe, timeZone);
  return new Date(midnight - daysBack * 24 * 60 * 60 * 1000);
}

export function weekdayInTimeZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(date);
}

export function formatInTimeZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .format(date)
    .replace(",", "");
}

export function hourBucket(date: Date, timeZone: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}`;
}

export function shouldRunScheduled(input: {
  cadence: "daily" | "weekly";
  weeklyWeekday: string;
  timezone: string;
  now: Date;
}): { run: boolean; reason?: string } {
  if (input.cadence === "daily") return { run: true };
  const weekday = weekdayInTimeZone(input.now, input.timezone);
  if (weekday === input.weeklyWeekday) return { run: true };
  return {
    run: false,
    reason: `cadence is weekly; ${weekday} is not ${input.weeklyWeekday} in ${input.timezone}`,
  };
}

export function inWindow(iso: string | null | undefined, since: Date, until: Date): boolean {
  if (!iso) return false;
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return false;
  return time >= since.getTime() && time <= until.getTime();
}
