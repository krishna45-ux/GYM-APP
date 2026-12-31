import { describe, expect, it } from "vitest";
import {
  addDays,
  calculateInclusiveExpiry,
  diffDays,
  formatDateDisplay,
  getMonthRange,
  getNextContinuousStart,
  isValidIsoDate,
  shiftYearMonth,
} from "./date";

describe("date helpers (strict inclusive & timezone-safe YYYY-MM-DD)", () => {
  it("calculates strict 30-day inclusive expiry: Jan 1 -> Jan 30", () => {
    expect(calculateInclusiveExpiry("2026-01-01", 30)).toBe("2026-01-30");
    expect(getNextContinuousStart("2026-01-30")).toBe("2026-01-31");
    expect(calculateInclusiveExpiry("2026-01-31", 30)).toBe("2026-03-01");
  });

  it("handles leap year Feb 29 correctly", () => {
    expect(calculateInclusiveExpiry("2024-02-01", 30)).toBe("2024-03-01");
    expect(calculateInclusiveExpiry("2025-02-01", 30)).toBe("2025-03-02");
    expect(isValidIsoDate("2024-02-29")).toBe(true);
    expect(isValidIsoDate("2025-02-29")).toBe(false);
  });

  it("computes exact day diffs and month ranges", () => {
    expect(diffDays("2026-01-01", "2026-01-30")).toBe(29);
    expect(addDays("2026-01-30", 1)).toBe("2026-01-31");
    expect(getMonthRange("2024-02")).toEqual({
      start: "2024-02-01",
      end: "2024-02-29",
    });
    expect(shiftYearMonth("2026-01", -1)).toBe("2025-12");
    expect(formatDateDisplay("2026-01-05")).toBe("05 Jan 2026");
  });
});
