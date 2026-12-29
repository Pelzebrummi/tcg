import { scryptSync } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { hashPassword, readablePassword, verifyPassword } from './passwords.ts';

describe('passwords', () => {
  test('a stored password verifies, another one does not, and equal passwords look different', async () => {
    const [a, b] = await Promise.all([hashPassword('Käsekuchen 7'), hashPassword('Käsekuchen 7')]);
    expect(a).not.toBe(b);
    expect(a).not.toContain('Käsekuchen');
    expect(await verifyPassword('Käsekuchen 7', a)).toBe(true);
    expect(await verifyPassword('käsekuchen 7', a)).toBe(false);
  });

  test('an umlaut counts as the same letter however the keyboard composes it', async () => {
    const stored = await hashPassword('Käsekuchen'.normalize('NFD'));
    expect(await verifyPassword('Käsekuchen'.normalize('NFC'), stored)).toBe(true);
  });

  test('passwords stored with other parameters stay valid', async () => {
    const salt = Buffer.from('0123456789abcdef');
    const key = scryptSync('geheim123', salt, 32, { N: 2 ** 10, r: 4, p: 2 });
    const stored = `$scrypt$ln=10,r=4,p=2$${salt.toString('base64')}$${key.toString('base64')}`;
    expect(await verifyPassword('geheim123', stored)).toBe(true);
    expect(await verifyPassword('geheim124', stored)).toBe(false);
  });

  test('an unreadable stored value lets nobody in', async () => {
    for (const stored of ['', 'unusable', '$scrypt$ln=15,r=8,p=1$$', '$scrypt$ln=15,r=8,p=1$AAAA$'])
      expect(await verifyPassword('', stored)).toBe(false);
  });

  test('the event loop keeps running while hashing', async () => {
    let turns = 0;
    const timer = setInterval(() => turns++, 1);
    await Promise.all([hashPassword('geheim123'), hashPassword('geheim123')]);
    clearInterval(timer);
    expect(turns).toBeGreaterThan(3);
  });

  test('generated passwords are long, different and free of look-alikes', () => {
    const all = Array.from({ length: 200 }, readablePassword);
    expect(new Set(all).size).toBe(200);
    for (const one of all) expect(one).toMatch(/^([a-hjkmnp-z2-9]{4}-){3}[a-hjkmnp-z2-9]{4}$/);
  });
});
