import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createVaultClient, type SendMessage } from '../../../src/messaging/client.ts';
import type { VaultRequest } from '../../../src/messaging/protocol.ts';

/** Envoi factice qui retient les messages et renvoie la réponse donnée. */
function replying(reply: unknown): { readonly send: SendMessage; readonly sent: unknown[] } {
  const sent: unknown[] = [];
  return {
    send: (message) => {
      sent.push(message);
      return Promise.resolve(reply);
    },
    sent,
  };
}

describe('createVaultClient', () => {
  it('envoie la demande telle quelle et rend la réponse du service worker', async () => {
    const { send, sent } = replying({ ok: true, value: { state: 'absent' } });
    const client = createVaultClient(send);
    const request: VaultRequest = { kind: 'vault/status' };
    assert.deepEqual(await client(request), { ok: true, value: { state: 'absent' } });
    assert.deepEqual(sent, [request]);
  });

  it('rend une valeur nulle et une erreur du service worker sans les modifier', async () => {
    assert.deepEqual(await createVaultClient(replying({ ok: true, value: null }).send)({ kind: 'vault/lock' }), { ok: true, value: null });
    assert.deepEqual(await createVaultClient(replying({ ok: false, error: 'phrase-incorrecte' }).send)({ kind: 'vault/unlock', passphrase: 'x' }), {
      ok: false,
      error: 'phrase-incorrecte',
    });
  });

  it('change une réponse absente ou mal formée en `reponse-invalide`', async () => {
    const malformed: readonly unknown[] = [
      undefined,
      null,
      'ok',
      [],
      {},
      { ok: true },
      { ok: 'true', value: 1 },
      { ok: 1, value: 1 },
      { ok: true, value: 1, extra: 1 },
      { ok: false },
      { ok: false, error: 42 },
      { ok: false, error: null },
      { ok: false, error: 'x', value: 1 },
      { ok: true, error: 'x' },
    ];
    for (const reply of malformed) {
      assert.deepEqual(await createVaultClient(replying(reply).send)({ kind: 'vault/status' }), { ok: false, error: 'reponse-invalide' }, JSON.stringify(reply));
    }
  });

  it('change un échec d\'envoi en `service-injoignable`, que l\'envoi rejette ou lève', async () => {
    const rejecting: SendMessage = () => Promise.reject(new Error('Could not establish connection. Receiving end does not exist.'));
    const throwing: SendMessage = () => {
      throw new Error('Extension context invalidated.');
    };
    assert.deepEqual(await createVaultClient(rejecting)({ kind: 'vault/status' }), { ok: false, error: 'service-injoignable' });
    assert.deepEqual(await createVaultClient(throwing)({ kind: 'vault/status' }), { ok: false, error: 'service-injoignable' });
  });
});
