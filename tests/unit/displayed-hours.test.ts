import { describe, expect, it } from "vitest";
import { displayedWorkedMinutes } from "@/lib/reports/displayed-hours";

describe("displayedWorkedMinutes", () => {
  it("includes vacation credit in the displayed worked total", () => {
    expect(displayedWorkedMinutes(120, 540)).toBe(660);
  });

  it("keeps ordinary worked time unchanged without vacation", () => {
    expect(displayedWorkedMinutes(482, 0)).toBe(482);
  });

  it("sanitizes invalid or negative input", () => {
    expect(displayedWorkedMinutes(Number.NaN, -60)).toBe(0);
  });
});
