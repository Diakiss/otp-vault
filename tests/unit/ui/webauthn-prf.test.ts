import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { encodeBase64 } from '../../../src/shared/base64.ts';
import {
  browserWebAuthn,
  enrolFingerprint,
  hasPlatformAuthenticator,
  platformProbe,
  readPrfSecret,
  type CredentialsLike,
  type WebAuthnDependencies,
} from '../../../src/ui/components/webauthn-prf.ts';
import { expectOk } from '../support/result.ts';

/** Valeurs synthétiques : identifiant d'utilisateur (un identifiant de coffre fictif), clé d'accès, secret PRF. */
const USER_ID = new TextEncoder().encode('0f8fad5b-d9cb-469f-a165-70867728950e');
const RAW_ID = Uint8Array.from({ length: 16 }, (_, index) => index + 1);
const SECRET = Uint8Array.from({ length: 32 }, (_, index) => 0xc0 ^ index);

type Outputs = AuthenticationExtensionsClientOutputs;

/** Clé d'accès factice : identifiant brut et résultats d'extension choisis par le test. */
function credential(outputs: Outputs): Credential & { readonly rawId: ArrayBuffer; getClientExtensionResults(): Outputs } {
  return { id: 'cle', type: 'public-key', rawId: RAW_ID.slice().buffer, getClientExtensionResults: () => outputs };
}

/** navigator.credentials factice, qui garde les options reçues. */
class FakeCredentials implements CredentialsLike {
  readonly created: CredentialCreationOptions[] = [];
  readonly requested: CredentialRequestOptions[] = [];
  createReply: () => Promise<Credential | null> = () => Promise.resolve(credential({ prf: { enabled: true, results: { first: SECRET.slice() } } }));
  getReply: () => Promise<Credential | null> = () => Promise.resolve(credential({ prf: { results: { first: SECRET.slice() } } }));

  create(options: CredentialCreationOptions): Promise<Credential | null> {
    this.created.push(options);
    return this.createReply();
  }

  get(options: CredentialRequestOptions): Promise<Credential | null> {
    this.requested.push(options);
    return this.getReply();
  }
}

function dependencies(credentials: CredentialsLike): WebAuthnDependencies {
  let counter = 0;
  return {
    credentials,
    randomBytes: (length) => {
      counter += 1;
      return new Uint8Array(length).fill(counter);
    },
  };
}

function bytesOf(source: BufferSource | undefined): number[] {
  assert.ok(source !== undefined);
  return [...(ArrayBuffer.isView(source) ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength) : new Uint8Array(source))];
}

const STATUS = { credentialId: encodeBase64(RAW_ID), prfSalt: encodeBase64(new Uint8Array(32).fill(5)) };

describe('enrolFingerprint (ADR-0015)', () => {
  it('crée une clé d\'accès de la plateforme, vérification de l\'utilisateur exigée, avec PRF', async () => {
    const credentials = new FakeCredentials();
    const enrolment = expectOk(await enrolFingerprint(dependencies(credentials), encodeBase64(USER_ID)));
    assert.equal(credentials.created.length, 1);
    const options = credentials.created[0]?.publicKey;
    assert.ok(options !== undefined);
    assert.deepEqual(options.rp, { name: 'OTP Vault' }, 'RP ID par défaut : l\'identifiant de l\'extension');
    assert.deepEqual(bytesOf(options.user.id), [...USER_ID]);
    assert.deepEqual(options.authenticatorSelection, { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' });
    assert.deepEqual(options.pubKeyCredParams.map(({ alg }) => alg), [-7, -257]);
    assert.equal(options.attestation, 'none');
    assert.equal(bytesOf(options.challenge).length, 32);
    const salt = bytesOf(options.extensions?.prf?.eval?.first);
    assert.equal(salt.length, 32);
    assert.notDeepEqual(salt, bytesOf(options.challenge), 'sel et défi tirés séparément');
    assert.deepEqual(enrolment, { credentialId: encodeBase64(RAW_ID), prfSalt: encodeBase64(Uint8Array.from(salt)), prfSecret: encodeBase64(SECRET) });
    assert.equal(credentials.requested.length, 0, 'une seule empreinte quand la création donne le secret');
  });

  it('demande une seconde empreinte quand la création ne donne pas le secret', async () => {
    const credentials = new FakeCredentials();
    credentials.createReply = () => Promise.resolve(credential({ prf: { enabled: true } }));
    const enrolment = expectOk(await enrolFingerprint(dependencies(credentials), encodeBase64(USER_ID)));
    assert.equal(credentials.requested.length, 1);
    const request = credentials.requested[0]?.publicKey;
    assert.deepEqual(bytesOf(request?.allowCredentials?.[0]?.id), [...RAW_ID]);
    assert.deepEqual(bytesOf(request?.extensions?.prf?.eval?.first), bytesOf(credentials.created[0]?.publicKey?.extensions?.prf?.eval?.first));
    assert.equal(enrolment.prfSecret, encodeBase64(SECRET));
  });

  it('refuse un authentificateur sans PRF, ou dont le secret n\'a pas la bonne taille', async () => {
    for (const outputs of [{}, { prf: { enabled: false } }, { prf: { enabled: true, results: { first: new Uint8Array(16) } } }] satisfies Outputs[]) {
      const credentials = new FakeCredentials();
      credentials.createReply = () => Promise.resolve(credential(outputs));
      assert.deepEqual(await enrolFingerprint(dependencies(credentials), encodeBase64(USER_ID)), { ok: false, error: 'empreinte-non-prise-en-charge' });
      assert.equal(credentials.requested.length, 0);
    }
  });

  it('traduit les erreurs de WebAuthn', async () => {
    const cases: readonly [string, () => Promise<Credential | null>, string][] = [
      ['annulation ou délai dépassé', () => Promise.reject(new DOMException('annulé', 'NotAllowedError')), 'empreinte-annulee'],
      ['abandon', () => Promise.reject(new DOMException('abandon', 'AbortError')), 'empreinte-annulee'],
      ['non pris en charge', () => Promise.reject(new DOMException('non', 'NotSupportedError')), 'empreinte-non-prise-en-charge'],
      ['état invalide', () => Promise.reject(new DOMException('état', 'InvalidStateError')), 'empreinte-indisponible'],
      ['erreur quelconque', () => Promise.reject(new TypeError('type')), 'empreinte-indisponible'],
      ['erreur sans nom particulier', () => Promise.reject(new Error('x', { cause: 1 })), 'empreinte-indisponible'],
      // Un objet qui imite une annulation sans être une erreur ne passe pas pour une annulation.
      ['rejet par autre chose qu\'une erreur', () => Promise.reject(JSON.parse('{"name":"NotAllowedError"}') as Error), 'empreinte-indisponible'],
      ['aucune clé d\'accès', () => Promise.resolve(null), 'empreinte-indisponible'],
      ['autre sorte d\'identifiant', () => Promise.resolve({ id: 'mot-de-passe', type: 'password' }), 'empreinte-indisponible'],
    ];
    for (const [label, reply, error] of cases) {
      const credentials = new FakeCredentials();
      credentials.createReply = reply;
      assert.deepEqual(await enrolFingerprint(dependencies(credentials), encodeBase64(USER_ID)), { ok: false, error }, label);
    }
  });

  it('refuse un identifiant d\'utilisateur illisible, sans rien demander', async () => {
    const credentials = new FakeCredentials();
    assert.deepEqual(await enrolFingerprint(dependencies(credentials), 'pas du base64 !'), { ok: false, error: 'empreinte-indisponible' });
    assert.equal(credentials.created.length, 0);
  });
});

describe('readPrfSecret (ADR-0015)', () => {
  it('sollicite la clé d\'accès enregistrée avec son sel, et rend le secret en base64', async () => {
    const credentials = new FakeCredentials();
    assert.equal(expectOk(await readPrfSecret(dependencies(credentials), STATUS)), encodeBase64(SECRET));
    const request = credentials.requested[0]?.publicKey;
    assert.ok(request !== undefined);
    assert.equal(request.userVerification, 'required');
    assert.deepEqual(request.allowCredentials?.map(({ type }) => type), ['public-key']);
    assert.deepEqual(bytesOf(request.allowCredentials[0]?.id), [...RAW_ID]);
    assert.deepEqual(bytesOf(request.extensions?.prf?.eval?.first), new Array<number>(32).fill(5));
    assert.equal(bytesOf(request.challenge).length, 32);
  });

  it('lit un secret rendu comme vue sur un tampon plus grand, puis l\'efface', async () => {
    const credentials = new FakeCredentials();
    const buffer = new Uint8Array(48);
    buffer.set(SECRET, 8);
    const view = buffer.subarray(8, 40);
    credentials.getReply = () => Promise.resolve(credential({ prf: { results: { first: view } } }));
    assert.equal(expectOk(await readPrfSecret(dependencies(credentials), STATUS)), encodeBase64(SECRET));
    assert.deepEqual([...view], new Array<number>(32).fill(0));
  });

  it('lit un secret rendu comme ArrayBuffer, puis l\'efface', async () => {
    const credentials = new FakeCredentials();
    const buffer = SECRET.slice().buffer;
    credentials.getReply = () => Promise.resolve(credential({ prf: { results: { first: buffer } } }));
    assert.deepEqual(await readPrfSecret(dependencies(credentials), STATUS), { ok: true, value: encodeBase64(SECRET) });
    assert.deepEqual([...new Uint8Array(buffer)], new Array<number>(32).fill(0));
  });

  it('refuse un secret absent ou de mauvaise taille', async () => {
    for (const outputs of [{}, { prf: {} }, { prf: { results: { first: new Uint8Array(16) } } }] satisfies Outputs[]) {
      const credentials = new FakeCredentials();
      credentials.getReply = () => Promise.resolve(credential(outputs));
      assert.deepEqual(await readPrfSecret(dependencies(credentials), STATUS), { ok: false, error: 'empreinte-non-prise-en-charge' });
    }
  });

  it('traduit l\'annulation, et refuse un état illisible sans rien demander', async () => {
    const credentials = new FakeCredentials();
    credentials.getReply = () => Promise.reject(new DOMException('annulé', 'NotAllowedError'));
    assert.deepEqual(await readPrfSecret(dependencies(credentials), STATUS), { ok: false, error: 'empreinte-annulee' });
    const untouched = new FakeCredentials();
    assert.deepEqual(await readPrfSecret(dependencies(untouched), { ...STATUS, prfSalt: '***' }), { ok: false, error: 'empreinte-indisponible' });
    assert.deepEqual(await readPrfSecret(dependencies(untouched), { ...STATUS, credentialId: '***' }), { ok: false, error: 'empreinte-indisponible' });
    assert.equal(untouched.requested.length, 0);
  });
});

describe('accès au navigateur (ADR-0015)', () => {
  it('tire l\'aléa de crypto.getRandomValues, et ne trouve pas WebAuthn hors du navigateur', () => {
    const { randomBytes } = browserWebAuthn();
    const first = randomBytes(32);
    assert.equal(first.length, 32);
    assert.notDeepEqual(first, randomBytes(32));
    assert.equal(platformProbe(), undefined);
  });
});

describe('hasPlatformAuthenticator (ADR-0015)', () => {
  it('dit si un authentificateur de la plateforme vérifie l\'utilisateur', async () => {
    assert.equal(await hasPlatformAuthenticator(undefined), false);
    assert.equal(await hasPlatformAuthenticator({ isUserVerifyingPlatformAuthenticatorAvailable: () => Promise.resolve(true) }), true);
    assert.equal(await hasPlatformAuthenticator({ isUserVerifyingPlatformAuthenticatorAvailable: () => Promise.resolve(false) }), false);
    assert.equal(await hasPlatformAuthenticator({ isUserVerifyingPlatformAuthenticatorAvailable: () => Promise.reject(new Error('panne')) }), false);
  });
});
