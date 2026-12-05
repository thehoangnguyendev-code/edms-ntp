import { describe, expect, it } from "vitest";
import { todayInSiteZone } from "@/utils/format";

describe("todayInSiteZone", () => {
  it("reads the day in the time zone of the site (UTC+7), not in UTC or in the zone of the browser", () => {
    expect(todayInSiteZone(new Date("2026-12-03T16:59:59Z"))).toBe("2026-12-03");
    expect(todayInSiteZone(new Date("2026-12-03T17:00:00Z"))).toBe("2026-12-04"); // midnight at the site
    expect(todayInSiteZone(new Date("2026-01-05T02:00:00Z"))).toBe("2026-01-05"); // month and day padded
  });
});
