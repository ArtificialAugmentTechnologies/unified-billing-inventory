import { describe, expect, it } from 'vitest';
import en from '../src/locales/en.json';
import ta from '../src/locales/ta.json';

function flattenKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...flattenKeys(v as Record<string, unknown>, full));
    } else {
      keys.push(full);
    }
  }
  return keys;
}

function getByPath(obj: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((acc, part) => (acc && typeof acc === 'object' ? (acc as Record<string, unknown>)[part] : undefined), obj);
}

describe('i18n translation parity', () => {
  it('every key in en.json exists and is non-empty in ta.json', () => {
    const enKeys = flattenKeys(en as Record<string, unknown>);
    expect(enKeys.length).toBeGreaterThan(20);
    for (const key of enKeys) {
      const val = getByPath(ta as Record<string, unknown>, key);
      expect(typeof val, `Missing or non-string Tamil translation for key: ${key}`).toBe('string');
      expect((val as string).trim().length, `Empty Tamil translation for key: ${key}`).toBeGreaterThan(0);
    }
  });
});
