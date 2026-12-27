import { describe, expect, it } from 'vitest';
import { checkRuntime } from '../src/lib/runtime-guard';
import { loadConfig } from '../src/config';

describe('runtime guard', () => {
  it('accepts patched runtimes', () => {
    expect(checkRuntime('22.24.0', '5.12.10')).toEqual([]);
    expect(checkRuntime('v24.24.0', '5.12.10')).toEqual([]);
    expect(checkRuntime('26.15.1', '6.0.0')).toEqual([]);
  });
  it('flags each Node line before its December 2026 patched release', () => {
    expect(checkRuntime('26.15.0', '5.12.10').map((p) => p.component)).toEqual(['node']);
    expect(checkRuntime('26.0.0', '5.12.10')).toHaveLength(1);
    expect(checkRuntime('24.23.9', '5.12.10')).toHaveLength(1);
    expect(checkRuntime('22.23.0', '5.12.10')).toHaveLength(1);
    expect(checkRuntime('22.25.1', '5.12.10')).toEqual([]);
  });
  it('flags Node lines that no longer get security fixes', () => {
    expect(checkRuntime('20.19.0', '5.12.10')).toHaveLength(1);
    expect(checkRuntime('25.1.0', '5.12.10')).toHaveLength(1);
  });
  it('flags Fastify before 5.12.10 and unreadable versions', () => {
    expect(checkRuntime('22.24.0', '5.12.9').map((p) => p.component)).toEqual(['fastify']);
    expect(checkRuntime('22.24.0', '5.12.8').map((p) => p.component)).toEqual(['fastify']);
    expect(checkRuntime('22.24.0', '4.29.0')).toHaveLength(1);
    expect(checkRuntime('weird', 'also-weird')).toHaveLength(2);
  });
  it('has a request timeout by default and rejects a negative one', () => {
    expect(loadConfig().REQUEST_TIMEOUT_MS).toBe(300_000);
    expect(() => loadConfig({ ...process.env, REQUEST_TIMEOUT_MS: '-1' } as never)).toThrow();
  });
});
