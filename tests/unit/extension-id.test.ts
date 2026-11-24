import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { extensionIdFromDigest, extensionIdFromPublicKey } from '../../scripts/lib/extension-id.ts';

describe('extensionIdFromDigest', () => {
  it('transpose chaque chiffre hexadécimal de 0–f vers a–p', () => {
    const digest = Uint8Array.from([
      0x01, 0x23, 0x45, 0x67, 0x89, 0xab, 0xcd, 0xef,
      0x01, 0x23, 0x45, 0x67, 0x89, 0xab, 0xcd, 0xef,
    ]);
    assert.equal(extensionIdFromDigest(digest), 'abcdefghijklmnopabcdefghijklmnop');
  });

  it('ne retient que les 16 premiers octets', () => {
    assert.equal(extensionIdFromDigest(new Uint8Array(32).fill(0xff)), 'p'.repeat(32));
  });

  it('refuse une empreinte de moins de 16 octets', () => {
    assert.throws(() => extensionIdFromDigest(new Uint8Array(15)), RangeError);
  });
});

describe('extensionIdFromPublicKey', () => {
  it('suit l\'algorithme de Chromium (vecteur NIST : SHA-256 de « abc »)', () => {
    // SHA-256("abc") = ba7816bf 8f01cfea 414140de 5dae2223… → transposé : lkhibglpipabmpokebebeanofnkocccd
    assert.equal(extensionIdFromPublicKey('YWJj'), 'lkhibglpipabmpokebebeanofnkocccd');
  });

  it('refuse ce qui n\'est pas du base64 standard', () => {
    for (const invalid of ['', 'abc', 'ab$=', 'YW-j', 'YWJj\n']) {
      assert.throws(() => extensionIdFromPublicKey(invalid), TypeError, `entrée acceptée à tort : ${JSON.stringify(invalid)}`);
    }
  });
});
