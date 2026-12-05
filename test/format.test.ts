import { describe, expect, it } from "vitest";
import { formatDate, formatVnd, todayVn } from "../shared/format.ts";

describe("định dạng", () => {
  it("tiền VND", () => {
    expect(formatVnd(1234567)).toBe("1.234.567 đ");
    expect(formatVnd(0)).toBe("0 đ");
    expect(formatVnd(-5000)).toBe("-5.000 đ");
    expect(formatVnd(372600, { unit: false })).toBe("372.600");
    expect(formatVnd(null)).toBe("");
  });
  it("ngày dd/mm/yyyy", () => {
    expect(formatDate("2026-12-05")).toBe("05/12/2026");
    expect(formatDate(null)).toBe("");
  });
  it("hôm nay theo giờ Việt Nam", () => {
    // 20:00 UTC ngày 05/12 là 03:00 ngày 06/12 ở Việt Nam.
    expect(todayVn(new Date("2026-12-05T20:00:00Z"))).toBe("2026-12-06");
  });
});
