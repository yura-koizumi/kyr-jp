import indexHtml from "./index.html";
import privacyHtml from "./privacy.html";
import aboutHtml from "./about.html";
import sitemapXml from "./sitemap.xml";
import robotsTxt from "./robots.txt";
import llmsTxt from "./llms.txt";
import faviconPng from "./assets/favicon-32.png";
import appleTouchIconPng from "./assets/apple-touch-icon.png";
import ogImagePng from "./assets/og-image.png";
import geistWoff2 from "./assets/geist-latin.woff2";
import plexJp400Woff2 from "./assets/plexjp-400.woff2";
import plexJp600Woff2 from "./assets/plexjp-600.woff2";

const CANONICAL_HOST = "kyr.jp";
// ブラウザで HTML として表示するページ（http:// で来たブラウザは https:// へ 301）
const HTML_PAGE_PATHS = new Set(["/", "/privacy", "/about"]);
// /json や /headers を http:// で叩かれた際に https:// へ強制誘導する場合は true に変更
const REDIRECT_HTTP_JSON_HEADERS = false;

const CLI_UA_REGEX =
  /\b(curl|wget|windowspowershell|powershell|httpie|go-http-client|python-requests|python-httpx|libwww-perl|aria2|undici|node-fetch)\b/i;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

// /headers で値を伏せ字にする機密ヘッダー（キーは小文字）
const REDACTED_REQUEST_HEADERS = new Set([
  "cookie",
  "authorization",
  "proxy-authorization",
  "x-api-key",
  "x-auth-token",
]);

const PUBLIC_CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
};

const HTML_SECURITY_HEADERS = {
  ...NO_STORE_HEADERS,
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy":
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  // HSTS はブラウザのみに適用される（curl 等の http:// CLI 応答には影響しない）
  "Strict-Transport-Security": "max-age=31536000",
  "X-Frame-Options": "DENY",
  "Permissions-Policy":
    "geolocation=(), camera=(), microphone=(), payment=(), usb=()",
};

// クローラー向けファイル・画像（静的アセット）用のヘッダー
const SITE_FILE_HEADERS = {
  "Cache-Control": "public, max-age=3600",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};
const XML_HEADERS = {
  ...SITE_FILE_HEADERS,
  "Content-Type": "application/xml; charset=utf-8",
};
// 同梱フォント（サブセット化済み woff2）。内容が変わったらファイル名か ?v= を更新する
const FONT_HEADERS = {
  "Cache-Control": "public, max-age=31536000, immutable",
  "Content-Type": "font/woff2",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};
const FONT_ROUTES = {
  "/fonts/geist-latin.woff2": geistWoff2,
  "/fonts/plexjp-400.woff2": plexJp400Woff2,
  "/fonts/plexjp-600.woff2": plexJp600Woff2,
};
const TXT_HEADERS = {
  ...SITE_FILE_HEADERS,
  "Content-Type": "text/plain; charset=utf-8",
};
const IMAGE_HEADERS = {
  "Cache-Control": "public, max-age=86400",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Content-Type": "image/png",
};

function isLocalHost(hostname) {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]" ||
    hostname.endsWith(".localhost")
  );
}

function isCliRequest(ua, accept) {
  if (CLI_UA_REGEX.test(ua)) return true;
  if (!accept.includes("text/html") && !/mozilla\/5\.0/i.test(ua)) return true;
  return false;
}

function getClientIp(request) {
  // 本番の Cloudflare では CF-Connecting-IP が必ず付与される（クライアント偽装はエッジで遮断）。
  // X-Forwarded-For は wrangler dev などローカル実行時のフォールバック。
  const cfIp = request.headers.get("CF-Connecting-IP");
  if (cfIp) return cfIp.trim();
  const xff = request.headers.get("X-Forwarded-For");
  if (xff) return xff.split(",")[0].trim();
  return "127.0.0.1";
}

function buildNetworkPayload(request) {
  const ip = getClientIp(request);
  const cf = request.cf || {};
  return {
    ip,
    ip_version: ip.includes(":") ? "IPv6" : "IPv4",
    asn: cf.asn ?? null,
    as_org: cf.asOrganization ?? null,
    country: cf.country ?? null,
    region: cf.region ?? null,
    city: cf.city ?? null,
    timezone: cf.timezone ?? null,
    colo: cf.colo ?? null,
    tls_version: cf.tlsVersion ?? null,
    http_protocol: cf.httpProtocol ?? null,
    dnt: request.headers.get("DNT") ?? null,
    sec_gpc: request.headers.get("Sec-GPC") ?? null,
    user_agent: request.headers.get("User-Agent") ?? "",
  };
}

function buildTimePayload() {
  const now = new Date();
  const epochMs = now.getTime();
  const jstFormatter = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const jst = jstFormatter.format(now).replace(" ", "T") + "+09:00";
  return {
    utc: now.toISOString(),
    jst,
    epoch_sec: Math.floor(epochMs / 1000),
    epoch_ms: epochMs,
  };
}

function redirect301(targetUrl) {
  return new Response(null, {
    status: 301,
    headers: {
      ...NO_STORE_HEADERS,
      Location: targetUrl,
    },
  });
}

function finalizeResponse(request, body, init) {
  if (request.method === "HEAD") {
    return new Response(null, init);
  }
  return new Response(body, init);
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const host = url.hostname.toLowerCase();
    const local = isLocalHost(host);
    const path = url.pathname;

    // CORS Preflight（公開エンドポイントのみ応答）
    if (request.method === "OPTIONS") {
      if (["/", "/ip", "/ok", "/204", "/time"].includes(path)) {
        return new Response(null, {
          status: 204,
          headers: { ...NO_STORE_HEADERS, ...PUBLIC_CORS_HEADERS },
        });
      }
      return new Response(null, {
        status: 405,
        headers: { ...NO_STORE_HEADERS, Allow: "GET, HEAD, OPTIONS" },
      });
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method Not Allowed\n", {
        status: 405,
        headers: {
          ...NO_STORE_HEADERS,
          Allow: "GET, HEAD, OPTIONS",
          "Content-Type": "text/plain; charset=utf-8",
        },
      });
    }

    // 1. www.kyr.jp -> https://kyr.jp 正規化
    if (!local && host === `www.${CANONICAL_HOST}`) {
      return redirect301(`https://${CANONICAL_HOST}${path}${url.search}`);
    }

    const format = (url.searchParams.get("format") || "").toLowerCase();
    const ua = request.headers.get("User-Agent") || "";
    const accept = request.headers.get("Accept") || "";
    const isCli = isCliRequest(ua, accept);

    // 2. HTTP -> HTTPS 分岐（ブラウザは301誘導、CLIの平文疎通はそのまま即答）
    if (!local && url.protocol === "http:") {
      const wantsHtml =
        format === "html" ||
        (HTML_PAGE_PATHS.has(path) && !isCli && format !== "text" && format !== "json");
      const forceHttpsApi =
        REDIRECT_HTTP_JSON_HEADERS &&
        (path === "/json" || path === "/headers" || format === "json");

      if (wantsHtml || forceHttpsApi) {
        return redirect301(`https://${CANONICAL_HOST}${path}${url.search}`);
      }
    }

    // 3. エンドポイント別レスポンス
    if (path === "/") {
      if (format === "json") {
        const payload = JSON.stringify(buildNetworkPayload(request), null, 2) + "\n";
        return finalizeResponse(request, payload, {
          status: 200,
          headers: {
            ...NO_STORE_HEADERS,
            "Content-Type": "application/json; charset=utf-8",
          },
        });
      }

      if (format === "text" || (format !== "html" && isCli)) {
        const ip = getClientIp(request);
        return finalizeResponse(request, `${ip}\n`, {
          status: 200,
          headers: {
            ...NO_STORE_HEADERS,
            ...PUBLIC_CORS_HEADERS,
            "Content-Type": "text/plain; charset=utf-8",
          },
        });
      }

      return finalizeResponse(request, indexHtml, {
        status: 200,
        headers: HTML_SECURITY_HEADERS,
      });
    }

    if (path === "/privacy") {
      return finalizeResponse(request, privacyHtml, {
        status: 200,
        headers: HTML_SECURITY_HEADERS,
      });
    }

    if (path === "/about") {
      return finalizeResponse(request, aboutHtml, {
        status: 200,
        headers: HTML_SECURITY_HEADERS,
      });
    }

    if (path === "/sitemap.xml") {
      return finalizeResponse(request, sitemapXml, {
        status: 200,
        headers: XML_HEADERS,
      });
    }

    if (path === "/robots.txt") {
      return finalizeResponse(request, robotsTxt, {
        status: 200,
        headers: TXT_HEADERS,
      });
    }

    if (path === "/llms.txt") {
      return finalizeResponse(request, llmsTxt, {
        status: 200,
        headers: TXT_HEADERS,
      });
    }

    if (Object.prototype.hasOwnProperty.call(FONT_ROUTES, path)) {
      return finalizeResponse(request, FONT_ROUTES[path], {
        status: 200,
        headers: FONT_HEADERS,
      });
    }

    if (path === "/favicon-32.png") {
      return finalizeResponse(request, faviconPng, {
        status: 200,
        headers: IMAGE_HEADERS,
      });
    }

    if (path === "/apple-touch-icon.png") {
      return finalizeResponse(request, appleTouchIconPng, {
        status: 200,
        headers: IMAGE_HEADERS,
      });
    }

    if (path === "/og-image.png") {
      return finalizeResponse(request, ogImagePng, {
        status: 200,
        headers: IMAGE_HEADERS,
      });
    }

    if (path === "/ip") {
      const ip = getClientIp(request);
      return finalizeResponse(request, `${ip}\n`, {
        status: 200,
        headers: {
          ...NO_STORE_HEADERS,
          ...PUBLIC_CORS_HEADERS,
          "Content-Type": "text/plain; charset=utf-8",
        },
      });
    }

    if (path === "/json") {
      // 外部サイトからのタダ乗り防止のため CORS ヘッダーは付与しない（同一オリジン限定）
      const payload = JSON.stringify(buildNetworkPayload(request), null, 2) + "\n";
      return finalizeResponse(request, payload, {
        status: 200,
        headers: {
          ...NO_STORE_HEADERS,
          "Content-Type": "application/json; charset=utf-8",
        },
      });
    }

    if (path === "/ok") {
      return finalizeResponse(request, "ok\n", {
        status: 200,
        headers: {
          ...NO_STORE_HEADERS,
          ...PUBLIC_CORS_HEADERS,
          "Content-Type": "text/plain; charset=utf-8",
        },
      });
    }

    if (path === "/204" || path === "/favicon.ico") {
      return new Response(null, {
        status: 204,
        headers: {
          ...NO_STORE_HEADERS,
          ...PUBLIC_CORS_HEADERS,
        },
      });
    }

    if (path === "/time") {
      const payload = JSON.stringify(buildTimePayload(), null, 2) + "\n";
      return finalizeResponse(request, payload, {
        status: 200,
        headers: {
          ...NO_STORE_HEADERS,
          ...PUBLIC_CORS_HEADERS,
          "Content-Type": "application/json; charset=utf-8",
        },
      });
    }

    if (path === "/headers") {
      // 同一オリジン限定: クロスオリジンの Origin ヘッダーが付いていればサーバー側でも拒否する
      // （CLI は通常 Origin を送らないため影響しない）
      const origin = request.headers.get("Origin");
      if (origin && origin !== url.origin) {
        return finalizeResponse(request, "Forbidden\n", {
          status: 403,
          headers: {
            ...NO_STORE_HEADERS,
            "Content-Type": "text/plain; charset=utf-8",
          },
        });
      }
      const headersObj = {};
      for (const [key, value] of request.headers.entries()) {
        headersObj[key] = REDACTED_REQUEST_HEADERS.has(key) ? "[redacted]" : value;
      }
      const payload = JSON.stringify(headersObj, null, 2) + "\n";
      return finalizeResponse(request, payload, {
        status: 200,
        headers: {
          ...NO_STORE_HEADERS,
          "Content-Type": "application/json; charset=utf-8",
        },
      });
    }

    return finalizeResponse(request, "Not Found\n", {
      status: 404,
      headers: {
        ...NO_STORE_HEADERS,
        "Content-Type": "text/plain; charset=utf-8",
      },
    });
  },
};
