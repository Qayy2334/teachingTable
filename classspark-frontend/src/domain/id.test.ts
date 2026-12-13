import { afterEach, describe, expect, it, vi } from 'vitest';
import { uid } from './id';
import { makeMatch } from './engine';
import { createWorkspace } from '../data/seed';
import { DEFAULT_QUOTA } from './types';

const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const browserCrypto = globalThis.crypto;
afterEach(() => vi.unstubAllGlobals());

describe('UUID 浏览器兼容', () => {
  it('支持原生 UUID 时保持原生方法的调用上下文', () => {
    const crypto = { randomUUID() { expect(this).toBe(crypto); return 'native-id'; } };
    vi.stubGlobal('crypto', crypto);
    expect(uid()).toBe('native-id');
  });

  it('HTTP 缺少 randomUUID 时生成符合版本和变体规范的 UUID', () => {
    for (const byte of [0, 255]) {
      const crypto = { getRandomValues(array: Uint8Array) { expect(this).toBe(crypto); return array.fill(byte); } };
      vi.stubGlobal('crypto', crypto);
      expect(uid()).toBe(byte === 0 ? '00000000-0000-4000-8000-000000000000' : 'ffffffff-ffff-4fff-bfff-ffffffffffff');
    }
  });

  it('HTTP 下使用随机值生成不同的 ID，并能创建比赛', () => {
    vi.stubGlobal('crypto', { getRandomValues: browserCrypto.getRandomValues.bind(browserCrypto) });
    const ids = Array.from({ length: 100 }, () => uid());
    expect(ids.every(id => uuidV4.test(id))).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
    const match = makeMatch(createWorkspace(), 'class0', 'chinese', 'idioms', ['class0-s0', 'class0-s1'], 10, 180000, DEFAULT_QUOTA);
    expect(match.id).toMatch(uuidV4);
    expect(match.players.every(player => player.questions.length === 10)).toBe(true);
  });

  it('无安全随机数支持时给出明确错误', () => {
    vi.stubGlobal('crypto', undefined);
    expect(uid).toThrow('浏览器不支持安全随机数');
  });
});
