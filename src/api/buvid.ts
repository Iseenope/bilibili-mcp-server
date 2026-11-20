// ─── buvid3 / buvid4 风控指纹 ─────────────────────────────
//
// B 站对没有 buvid 的请求会直接 -352（风控校验失败）或 -412（请求被拦截）。
// 即使没有登录态，也必须带上这两个值；它们由 finger/spi 接口下发。
//
// 策略：
// - 内存缓存 1 小时
// - ensureBuvid() 惰性获取，失败不抛错（不影响主流程，只是可能被风控）
// - clearBuvid() 在 -352 重试时强制换新

import { noProxyFetch } from './http.js';

const SPI_URL = 'https://api.bilibili.com/x/frontend/finger/spi';
const TTL_MS = 3_600_000;

let cached: { b3: string; b4: string; expiresAt: number } | null = null;
let inflight: Promise<void> | null = null;

/** 取 buvid（有缓存直接返回），失败返回 null */
export async function getBuvid(): Promise<{ b3: string; b4: string } | null> {
  if (cached && Date.now() < cached.expiresAt) return cached;
  if (inflight) {
    await inflight;
    return cached && Date.now() < cached.expiresAt ? cached : null;
  }

  inflight = (async () => {
    try {
      const res = await noProxyFetch(SPI_URL, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Referer: 'https://www.bilibili.com/',
        },
        signal: AbortSignal.timeout(10_000),
      });
      const json = (await res.json()) as { code: number; data?: { b_3?: string; b_4?: string } };
      const b3 = json.data?.b_3;
      const b4 = json.data?.b_4;
      if (json.code === 0 && b3 && b4) {
        cached = { b3, b4, expiresAt: Date.now() + TTL_MS };
      } else {
        console.error(`[buvid] 获取失败: code=${json.code}`);
      }
    } catch (err) {
      console.error(`[buvid] 获取异常: ${(err as Error).message}`);
    } finally {
      inflight = null;
    }
  })();

  await inflight;
  return cached;
}

/** 确保已拿到 buvid（首次调用会多一次请求） */
export async function ensureBuvid(): Promise<void> {
  await getBuvid();
}

/** 同步取 Cookie 片段，没拿到就返回空串 */
export function buvidCookiePart(): string {
  if (!cached || Date.now() >= cached.expiresAt) return '';
  return `buvid3=${cached.b3}; buvid4=${cached.b4}`;
}

/** 丢弃缓存，下次重新获取（-352 重试时用） */
export function clearBuvid(): void {
  cached = null;
}
