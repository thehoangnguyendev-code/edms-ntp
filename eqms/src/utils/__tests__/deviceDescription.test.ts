import { describe, expect, it } from "vitest";
import { describeUserAgent, learnThisDevice, platformName } from "@/utils/deviceDescription";

const nav = (ua: string, data?: unknown) => ({ userAgent: ua, userAgentData: data }) as unknown as Navigator;

describe("device description", () => {
  it("uses the precise values of a Chromium browser: Windows 11 and the phone model", async () => {
    const edge = nav("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36 Edg/131.0", {
      brands: [], platform: "Windows",
      getHighEntropyValues: async () => ({ platform: "Windows", platformVersion: "15.0.0", model: "", fullVersionList: [{ brand: "Not_A Brand", version: "24" }, { brand: "Chromium", version: "131.0.1" }, { brand: "Microsoft Edge", version: "131.0.2903" }] }),
    });
    expect(await learnThisDevice(edge)).toBe("Microsoft Edge 131 · Windows 11");
    const phone = nav("Mozilla/5.0 (Linux; Android 10; K) Chrome/131.0 Mobile Safari/537.36", {
      brands: [], platform: "Android",
      getHighEntropyValues: async () => ({ platform: "Android", platformVersion: "14.0.0", model: "SM-S918B", fullVersionList: [{ brand: "Google Chrome", version: "131.0" }] }),
    });
    expect(await learnThisDevice(phone)).toBe("Google Chrome 131 · Android 14 · SM-S918B");
  });

  it("reads Safari and Firefox from the User-Agent", async () => {
    expect(await learnThisDevice(nav("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"))).toBe("Safari 17 · iPhone · iOS 17.5");
    expect(describeUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0")).toBe("Mozilla Firefox 133 · Windows");
    expect(platformName("Windows", "10.0.0")).toBe("Windows 10");
    expect(platformName("macOS", "14.5.0")).toBe("macOS 14.5");
  });

  it("falls back to the User-Agent when the precise values cannot be read", async () => {
    const failing = nav("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36", { getHighEntropyValues: async () => { throw new Error("denied"); } });
    expect(await learnThisDevice(failing)).toBe("Google Chrome 131 · Windows");
  });
});
