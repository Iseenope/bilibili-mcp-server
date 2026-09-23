import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clearConfigCache, getRefreshToken } from '../src/config.js';
import { pollQrCode } from '../src/api/login.js';

describe('扫码登录响应兼容', () => {
  let tempDir: string;
  let cookieFile: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'bilibili-login-test-'));
    cookieFile = join(tempDir, 'cookie.json');
    process.env.BILIBILI_COOKIE_FILE = cookieFile;
    delete process.env.BILIBILI_SESSDATA;
    delete process.env.BILIBILI_BILI_JCT;
    delete process.env.BILIBILI_DEDE_USER_ID;
    delete process.env.BILIBILI_REFRESH_TOKEN;
    clearConfigCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearConfigCache();
    delete process.env.BILIBILI_COOKIE_FILE;
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('从当前成功 URL 保存 Cookie 和 refresh_token', async () => {
    const url = new URL('https://passport.biligame.com/crossDomain');
    url.searchParams.set('SESSDATA', 'sess-from-url');
    url.searchParams.set('bili_jct', 'jct-from-url');
    url.searchParams.set('DedeUserID', '12345');

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      code: 0,
      data: {
        code: 0,
        message: '',
        url: url.toString(),
        refresh_token: 'refresh-from-response',
      },
    }))));

    const result = await pollQrCode('key', 1);
    expect(result.status).toBe('confirmed');

    const saved = JSON.parse(readFileSync(cookieFile, 'utf-8'));
    expect(saved).toMatchObject({
      sessdata: 'sess-from-url',
      bili_jct: 'jct-from-url',
      dede_user_id: '12345',
      refresh_token: 'refresh-from-response',
    });

    clearConfigCache();
    expect(getRefreshToken()).toBe('refresh-from-response');
  });

  it('从 Set-Cookie 响应头保存凭证', async () => {
    const headers = new Headers();
    headers.append('set-cookie', 'SESSDATA=sess-from-header; Path=/; HttpOnly');
    headers.append('set-cookie', 'bili_jct=jct-from-header; Path=/');
    headers.append('set-cookie', 'DedeUserID=67890; Path=/');

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      code: 0,
      data: { code: 0, message: '' },
    }), { headers })));

    const result = await pollQrCode('key', 1);
    expect(result.status).toBe('confirmed');
    expect(JSON.parse(readFileSync(cookieFile, 'utf-8'))).toMatchObject({
      sessdata: 'sess-from-header',
      bili_jct: 'jct-from-header',
      dede_user_id: '67890',
    });
  });
});
