import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { RequestKind } from '../../../src/messaging/protocol.ts';
import { isAllowed, isFromExtension, pageOf, PERMISSIONS, type ExtensionPage, type SenderLike } from '../../../src/messaging/sender-policy.ts';

/** Identifiants d'extension fictifs : 32 lettres de « a » à « p », comme ceux de Chrome. */
const EXTENSION_ID = 'abcdefghijklmnopabcdefghijklmnop';
const OTHER_ID = 'ponmlkjihgfedcbaponmlkjihgfedcba';
const ORIGIN = `chrome-extension://${EXTENSION_ID}`;

const ALL_KINDS = [
  'vault/status',
  'vault/lock',
  'vault/erase',
  'settings/get',
  'codes/list',
  'vault/create',
  'vault/unlock',
  'vault/change-passphrase',
  'accounts/import',
  'accounts/delete',
  'settings/update',
  'clipboard/copied',
  'backup/export',
  'backup/import',
  'backup/status',
  'fingerprint/status',
  'fingerprint/enable',
  'fingerprint/disable',
  'vault/unlock-fingerprint',
] as const satisfies readonly RequestKind[];
const ALL_PAGES = ['popup', 'onboarding', 'import', 'options'] as const satisfies readonly ExtensionPage[];
// Contrôles à la compilation : les listes couvrent toutes les sortes de messages et toutes les pages.
const coversAllKinds: [Exclude<RequestKind, (typeof ALL_KINDS)[number]>] extends [never] ? true : never = true;
const coversAllPages: [Exclude<ExtensionPage, (typeof ALL_PAGES)[number]>] extends [never] ? true : never = true;

/** Table des droits de l'ADR-0010, revue par les ADR-0011, 0013, 0014, 0015 et 0016, recopiée exprès : tout changement des droits doit passer par ce test. */
const EXPECTED: Readonly<Record<ExtensionPage, readonly RequestKind[]>> = {
  popup: [
    'vault/status',
    'vault/unlock',
    'vault/lock',
    'codes/list',
    'accounts/delete',
    'settings/get',
    'clipboard/copied',
    'fingerprint/status',
    'vault/unlock-fingerprint',
    'backup/status',
  ],
  onboarding: ['vault/status', 'vault/create', 'backup/import'],
  import: ['vault/status', 'accounts/import'],
  options: [
    'vault/status',
    'vault/lock',
    'vault/change-passphrase',
    'vault/erase',
    'settings/get',
    'settings/update',
    'backup/export',
    'backup/import',
    'backup/status',
    'fingerprint/status',
    'fingerprint/enable',
    'fingerprint/disable',
  ],
};

function fromPage(path: string, overrides: SenderLike = {}): SenderLike {
  return { id: EXTENSION_ID, origin: ORIGIN, url: `${ORIGIN}${path}`, ...overrides };
}

describe('isFromExtension', () => {
  it('reconnaît une page de l\'extension elle-même', () => {
    assert.equal(isFromExtension(fromPage('/popup.html'), EXTENSION_ID), true);
    assert.equal(isFromExtension(fromPage('/une-page-quelconque.html?x=1'), EXTENSION_ID), true);
  });

  it('refuse une autre extension, une page web ou un script de contenu', () => {
    const refused: readonly [string, SenderLike][] = [
      ['autre extension', { id: OTHER_ID, origin: `chrome-extension://${OTHER_ID}`, url: `chrome-extension://${OTHER_ID}/popup.html` }],
      ['autre extension qui reprend notre adresse', { id: OTHER_ID, origin: ORIGIN, url: `${ORIGIN}/popup.html` }],
      ['page web', { origin: 'https://example.com', url: 'https://example.com/' }],
      ['script de contenu (notre identifiant, origine web)', { id: EXTENSION_ID, origin: 'https://example.com', url: 'https://example.com/' }],
      ['origine absente', fromPage('/popup.html', { origin: undefined })],
      ['identifiant absent', fromPage('/popup.html', { id: undefined })],
      ['adresse absente', fromPage('/popup.html', { url: undefined })],
      ['adresse d\'une autre origine', fromPage('/popup.html', { url: `chrome-extension://${OTHER_ID}/popup.html` })],
      ['origine prolongée', fromPage('/popup.html', { url: `${ORIGIN}.example.com/popup.html` })],
      ['origine sans chemin', fromPage('', { url: ORIGIN })],
      ['rien', {}],
    ];
    for (const [label, sender] of refused) {
      assert.equal(isFromExtension(sender, EXTENSION_ID), false, label);
    }
  });
});

describe('pageOf', () => {
  it('reconnaît les quatre pages, en ignorant requête et fragment', () => {
    assert.equal(pageOf(fromPage('/popup.html'), EXTENSION_ID), 'popup');
    assert.equal(pageOf(fromPage('/onboarding.html'), EXTENSION_ID), 'onboarding');
    assert.equal(pageOf(fromPage('/import.html?source=fichier'), EXTENSION_ID), 'import');
    assert.equal(pageOf(fromPage('/options.html#securite'), EXTENSION_ID), 'options');
    assert.equal(pageOf(fromPage('/popup.html?#'), EXTENSION_ID), 'popup');
  });

  it('ne reconnaît aucune autre adresse', () => {
    for (const path of ['/', '/background.html', '/service-worker.js', '/popup.htm', '/POPUP.html', '/popup.html/', '/sous/popup.html', '/./popup.html', '/popup%2Ehtml', '']) {
      assert.equal(pageOf(fromPage(path), EXTENSION_ID), undefined, path);
    }
    assert.equal(pageOf(fromPage('/popup.html', { url: `chrome-extension://${OTHER_ID}/popup.html` }), EXTENSION_ID), undefined);
    assert.equal(pageOf(fromPage('/popup.html', { url: undefined }), EXTENSION_ID), undefined);
  });
});

describe('isAllowed', () => {
  it('suit exactement la table des droits des ADR-0010, 0011, 0013, 0014, 0015 et 0016', () => {
    assert.equal(coversAllKinds, true);
    assert.equal(coversAllPages, true);
    assert.deepEqual(Object.keys(PERMISSIONS).sort(), [...ALL_PAGES].sort());
    for (const page of ALL_PAGES) {
      for (const kind of ALL_KINDS) {
        assert.equal(isAllowed(page, kind), EXPECTED[page].includes(kind), `${page} → ${kind}`);
      }
    }
  });

  it('réserve la création à l\'accueil, l\'import à sa page, et l\'effacement aux options', () => {
    const pagesAllowedTo = (kind: RequestKind): ExtensionPage[] => ALL_PAGES.filter((page) => isAllowed(page, kind)).sort();
    assert.deepEqual(pagesAllowedTo('vault/create'), ['onboarding']);
    assert.deepEqual(pagesAllowedTo('accounts/import'), ['import']);
    assert.deepEqual(pagesAllowedTo('vault/erase'), ['options']);
    assert.deepEqual(pagesAllowedTo('vault/change-passphrase'), ['options']);
    assert.deepEqual(pagesAllowedTo('vault/status'), ['import', 'onboarding', 'options', 'popup']);
  });
});
