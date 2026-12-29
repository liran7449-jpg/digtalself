import { describe, expect, it } from "vitest";
import { deviceFrom, locationFrom } from "./context";

describe("locationFrom", () => {
  it("中国按省份中文名", () => {
    const h = new Headers({ "x-vercel-ip-country": "CN", "x-vercel-ip-country-region": "GD", "x-vercel-ip-city": "Shenzhen" });
    expect(locationFrom(h)).toBe("广东 · Shenzhen");
  });
  it("海外显示国家，城市名解码", () => {
    const h = new Headers({ "x-vercel-ip-country": "US", "x-vercel-ip-city": "San%20Jose" });
    expect(locationFrom(h)).toBe("美国 · San Jose");
  });
  it("没有边缘请求头（本地开发）显示本地", () => {
    expect(locationFrom(new Headers())).toBe("本地");
  });
});

describe("deviceFrom", () => {
  it("iPhone 微信", () => {
    const ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.50";
    expect(deviceFrom(ua)).toBe("iPhone · iOS 18.2 · 微信");
  });
  it("Mac Chrome", () => {
    const ua = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
    expect(deviceFrom(ua)).toBe("Mac · macOS · Chrome");
  });
  it("Android", () => {
    const ua = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
    expect(deviceFrom(ua)).toBe("Android 手机 · Android 14 · Chrome");
  });
  it("没有 UA", () => {
    expect(deviceFrom(null)).toBe("未知设备");
  });
});
