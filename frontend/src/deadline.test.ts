import { expect, test } from "vitest";
import { deadlineInput, formatDeadline, parseDeadline } from "./deadline";

test("Myanmar midnight round-trips across UTC year boundaries", () => {
  const instant = parseDeadline("2030-01-01T00:00").toISOString();
  expect(instant).toBe("2029-12-31T17:30:00.000Z");
  expect(deadlineInput(instant)).toBe("2030-01-01T00:00");
  expect(formatDeadline(instant)).toBe("1 Jan 2030, 00:00 MMT (UTC+06:30)");
});

test("existing deadlines retain seconds and milliseconds when edited", () => {
  const instant = "2030-03-10T19:45:00.123Z";
  expect(parseDeadline(deadlineInput(instant)).toISOString()).toBe(instant);
});
