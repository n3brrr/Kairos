import { messages } from "../messages";
import { duration, formatDay, longDate, shortId, timeAgo } from "./format";

describe("shortId", () => {
  it.each([
    ["BOOT-034", "BOOT-034"],
    ["abcdefghijkl", "abcdefghijkl"],
    ["abcdefghijklm", "abcdefgh"],
    ["a".repeat(32), "a".repeat(8)],
  ])("shows %s as %s", (id, shown) => {
    expect(shortId(id)).toBe(shown);
  });
});

describe("timeAgo", () => {
  // Midday, so the dates read the same in any time zone.
  const now = new Date("2026-12-03T12:00:00Z");
  const before = (seconds: number) => new Date(now.getTime() - seconds * 1000).toISOString();
  const MINUTE = 60;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;

  it.each([
    [30, "just now"],
    [18 * MINUTE, "18 min ago"],
    [2 * HOUR, "2 h ago"],
    [30 * HOUR, "yesterday"],
    [3 * DAY, "3 days ago"],
    [20 * DAY, "13 Nov"],
    [400 * DAY, "29 Oct 2025"],
    [-90, "just now"],
  ])("reads %i seconds back as %s", (seconds, text) => {
    expect(timeAgo(before(seconds), now)).toBe(text);
  });
});

it("formats a stored date as day and month", () => {
  expect(formatDay("2026-12-02")).toBe("2 Dec");
});

it("formats the long date of the Dashboard", () => {
  expect(longDate(new Date(2026, 11, 3, 12))).toBe("Thursday, 3 December");
});

it.each([
  ["justNow", 30],
  ["minutesAgo", 18 * 60],
  ["hoursAgo", 2 * 3600],
  ["yesterday", 30 * 3600],
  ["daysAgo", 3 * 86400],
] as const)("takes the words of %s from the message catalog", (key, seconds) => {
  const now = new Date("2026-12-03T12:00:00Z");
  const spy = vi.spyOn(messages.time, key).mockReturnValue("from the catalog");
  expect(timeAgo(new Date(now.getTime() - seconds * 1000).toISOString(), now)).toBe(
    "from the catalog",
  );
  spy.mockRestore();
});

it("says a duration in minutes, hours or days", () => {
  const now = new Date("2026-12-04T12:00:00Z");
  expect(duration("2026-12-04T11:59:40Z", now)).toBe("0 min");
  expect(duration("2026-12-04T11:43:00Z", now)).toBe("17 min");
  expect(duration("2026-12-04T09:00:00Z", now)).toBe("3 h");
  expect(duration("2026-12-02T11:00:00Z", now)).toBe("2 d");
  expect(duration("2026-12-04T13:00:00Z", now)).toBe("0 min");
});
