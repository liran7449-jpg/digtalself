/**
 * 从请求头推出「大致地点 + 设备」，给登录和每次打开用。
 *
 * 只存推导结果，不存原始 IP 和完整 User-Agent：
 * - 地点用 Vercel 边缘网络注入的请求头（国家 / 省 / 城市），不调第三方查询，
 *   原始 IP 不进库。开了代理时显示的是代理出口的位置。
 * - 设备只留「机型 · 系统 · 浏览器」三段。
 * 本地开发没有这些请求头，地点显示为「本地」。
 */

const CN_REGIONS: Record<string, string> = {
  BJ: "北京", TJ: "天津", HE: "河北", SX: "山西", NM: "内蒙古", LN: "辽宁", JL: "吉林",
  HL: "黑龙江", SH: "上海", JS: "江苏", ZJ: "浙江", AH: "安徽", FJ: "福建", JX: "江西",
  SD: "山东", HA: "河南", HB: "湖北", HN: "湖南", GD: "广东", GX: "广西", HI: "海南",
  CQ: "重庆", SC: "四川", GZ: "贵州", YN: "云南", XZ: "西藏", SN: "陕西", GS: "甘肃",
  QH: "青海", NX: "宁夏", XJ: "新疆", TW: "台湾", HK: "香港", MO: "澳门",
};

const COUNTRIES: Record<string, string> = {
  CN: "中国", HK: "中国香港", MO: "中国澳门", TW: "中国台湾", US: "美国", JP: "日本",
  KR: "韩国", SG: "新加坡", GB: "英国", DE: "德国", FR: "法国", CA: "加拿大", AU: "澳大利亚",
};

function decode(v: string | null): string {
  if (!v) return "";
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

/** 「广东 · Shenzhen」「美国 · Los Angeles」「本地」 */
export function locationFrom(h: Headers): string {
  const country = h.get("x-vercel-ip-country") ?? "";
  if (!country) return "本地";
  const region = h.get("x-vercel-ip-country-region") ?? "";
  const city = decode(h.get("x-vercel-ip-city"));
  const place =
    country === "CN" ? CN_REGIONS[region] ?? "中国" : COUNTRIES[country] ?? country;
  return [place, city].filter(Boolean).join(" · ").slice(0, 60);
}

/** 「iPhone · iOS 18.2 · 微信」「Mac · macOS · Chrome」 */
export function deviceFrom(ua: string | null): string {
  if (!ua) return "未知设备";

  let model = "电脑";
  let os = "";
  const ios = ua.match(/(iPhone|iPad).*?OS (\d+)[_.](\d+)/);
  const android = ua.match(/Android (\d+(?:\.\d+)?)/);
  if (ios) {
    model = ios[1];
    os = `iOS ${ios[2]}.${ios[3]}`;
  } else if (android) {
    model = "Android 手机";
    os = `Android ${android[1]}`;
  } else if (/Macintosh|Mac OS X/.test(ua)) {
    model = "Mac";
    os = "macOS";
  } else if (/Windows/.test(ua)) {
    model = "Windows 电脑";
    os = "Windows";
  } else if (/Linux/.test(ua)) {
    os = "Linux";
  }

  let browser = "浏览器";
  if (/MicroMessenger/.test(ua)) browser = "微信";
  else if (/QQBrowser|MQQBrowser/.test(ua)) browser = "QQ 浏览器";
  else if (/Edg\//.test(ua)) browser = "Edge";
  else if (/Firefox\//.test(ua)) browser = "Firefox";
  else if (/Chrome\/|CriOS/.test(ua)) browser = "Chrome";
  else if (/Safari\//.test(ua)) browser = "Safari";

  return [model, os, browser].filter(Boolean).join(" · ").slice(0, 60);
}

export function requestContext(h: Headers): { location: string; client: string } {
  return { location: locationFrom(h), client: deviceFrom(h.get("user-agent")) };
}
