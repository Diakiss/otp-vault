/**
 * Empreinte côté page (ADR-0015) : WebAuthn n'existe pas dans le service worker. La page crée la clé d'accès de la
 * plateforme ou la sollicite, puis n'en garde que le secret PRF, en base64, le temps de le transmettre au service
 * worker ; ses octets sont effacés aussitôt encodés. Les erreurs de WebAuthn restent dans la page.
 */
import type { FingerprintStatus, RequestOf } from '../../messaging/protocol.ts';
import { decodeBase64, encodeBase64 } from '../../shared/base64.ts';
import { wipe } from '../../shared/bytes.ts';
import { err, ok, type Result } from '../../shared/result.ts';

/** Échecs de WebAuthn, propres à la page : jamais envoyés au service worker. */
export type WebAuthnError = 'empreinte-annulee' | 'empreinte-non-prise-en-charge' | 'empreinte-indisponible';

/** Ce que la page envoie pour activer l'empreinte, hors phrase de passe. */
export type FingerprintEnrolment = Omit<RequestOf<'fingerprint/enable'>, 'kind' | 'passphrase'>;

/** Clé d'accès active, telle que la popup la sollicite. */
export type ActiveFingerprint = Pick<Extract<FingerprintStatus, { readonly state: 'active' }>, 'credentialId' | 'prfSalt'>;

/** Ce que la page utilise de navigator.credentials : de quoi le remplacer dans les tests. */
export interface CredentialsLike {
  create(options: CredentialCreationOptions): Promise<Credential | null>;
  get(options: CredentialRequestOptions): Promise<Credential | null>;
}

/** Ce que la page utilise de PublicKeyCredential pour savoir si l'appareil a un lecteur. */
export interface PlatformProbe {
  isUserVerifyingPlatformAuthenticatorAvailable(): Promise<boolean>;
}

export interface WebAuthnDependencies {
  readonly credentials: CredentialsLike;
  /** Aléa cryptographique : défi et sel PRF. */
  readonly randomBytes: (length: number) => Uint8Array<ArrayBuffer>;
}

/** Clé d'accès rendue par WebAuthn : identifiant brut et résultats des extensions. */
interface PrfCredential {
  readonly rawId: ArrayBuffer;
  getClientExtensionResults(): AuthenticationExtensionsClientOutputs;
}

const RELYING_PARTY = 'OTP Vault';
const CHALLENGE_BYTES = 32;
const PRF_SALT_BYTES = 32;
const PRF_SECRET_BYTES = 32;
const TIMEOUT_MS = 120_000;
/** ES256, puis RS256 : les deux algorithmes que tout authentificateur de plateforme accepte. */
const ALGORITHMS = [-7, -257];

export function browserWebAuthn(): WebAuthnDependencies {
  return { credentials: navigator.credentials, randomBytes: (length) => crypto.getRandomValues(new Uint8Array(length)) };
}

/** PublicKeyCredential, absent d'un navigateur sans WebAuthn. */
export function platformProbe(): PlatformProbe | undefined {
  return 'PublicKeyCredential' in globalThis ? PublicKeyCredential : undefined;
}

/** Vrai si l'appareil a un authentificateur de plateforme qui vérifie l'utilisateur (Touch ID, Windows Hello). */
export async function hasPlatformAuthenticator(probe: PlatformProbe | undefined): Promise<boolean> {
  if (probe === undefined) {
    return false;
  }
  try {
    return await probe.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

/**
 * Crée la clé d'accès de ce coffre (RP ID par défaut : l'identifiant de l'extension) et lit son secret PRF. Une seule
 * empreinte si la création donne déjà le secret, une seconde sinon. Recréer la clé d'un même coffre la remplace.
 */
export async function enrolFingerprint(deps: WebAuthnDependencies, userHandle: string): Promise<Result<FingerprintEnrolment, WebAuthnError>> {
  const userId = decodeBase64(userHandle);
  if (!userId.ok) {
    return err('empreinte-indisponible');
  }
  const prfSalt = deps.randomBytes(PRF_SALT_BYTES);
  const created = await attempt(() =>
    deps.credentials.create({
      publicKey: {
        rp: { name: RELYING_PARTY },
        user: { id: userId.value, name: RELYING_PARTY, displayName: RELYING_PARTY },
        challenge: deps.randomBytes(CHALLENGE_BYTES),
        pubKeyCredParams: ALGORITHMS.map((alg) => ({ type: 'public-key', alg })),
        authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' },
        attestation: 'none',
        timeout: TIMEOUT_MS,
        extensions: { prf: { eval: { first: prfSalt } } },
      },
    }),
  );
  if (!created.ok) {
    return created;
  }
  const prf = created.value.getClientExtensionResults().prf;
  const credentialId = new Uint8Array(created.value.rawId);
  let secret: Result<string, WebAuthnError>;
  if (prf?.results !== undefined) {
    secret = encodeSecret(prf.results.first);
  } else if (prf?.enabled === true) {
    secret = await requestSecret(deps, credentialId, prfSalt);
  } else {
    return err('empreinte-non-prise-en-charge');
  }
  return secret.ok ? ok({ credentialId: encodeBase64(credentialId), prfSalt: encodeBase64(prfSalt), prfSecret: secret.value }) : secret;
}

/** Sollicite la clé d'accès active, avec son sel : le secret PRF, en base64, après l'empreinte. */
export async function readPrfSecret(deps: WebAuthnDependencies, fingerprint: ActiveFingerprint): Promise<Result<string, WebAuthnError>> {
  const credentialId = decodeBase64(fingerprint.credentialId);
  const prfSalt = decodeBase64(fingerprint.prfSalt);
  if (!credentialId.ok || !prfSalt.ok) {
    return err('empreinte-indisponible');
  }
  return requestSecret(deps, credentialId.value, prfSalt.value);
}

async function requestSecret(
  deps: WebAuthnDependencies,
  credentialId: Uint8Array<ArrayBuffer>,
  prfSalt: Uint8Array<ArrayBuffer>,
): Promise<Result<string, WebAuthnError>> {
  const assertion = await attempt(() =>
    deps.credentials.get({
      publicKey: {
        challenge: deps.randomBytes(CHALLENGE_BYTES),
        allowCredentials: [{ type: 'public-key', id: credentialId }],
        userVerification: 'required',
        timeout: TIMEOUT_MS,
        extensions: { prf: { eval: { first: prfSalt } } },
      },
    }),
  );
  if (!assertion.ok) {
    return assertion;
  }
  const first = assertion.value.getClientExtensionResults().prf?.results?.first;
  return first === undefined ? err('empreinte-non-prise-en-charge') : encodeSecret(first);
}

/** Secret PRF en base64 ; ses octets sont effacés, qu'il soit valable ou non. */
function encodeSecret(source: BufferSource): Result<string, WebAuthnError> {
  const bytes = ArrayBuffer.isView(source) ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength) : new Uint8Array(source);
  try {
    return bytes.length === PRF_SECRET_BYTES ? ok(encodeBase64(bytes)) : err('empreinte-non-prise-en-charge');
  } finally {
    wipe(bytes);
  }
}

async function attempt(call: () => Promise<Credential | null>): Promise<Result<PrfCredential, WebAuthnError>> {
  try {
    const credential = await call();
    return isPrfCredential(credential) ? ok(credential) : err('empreinte-indisponible');
  } catch (error) {
    return err(webAuthnError(error));
  }
}

function isPrfCredential(value: Credential | null): value is Credential & PrfCredential {
  return value !== null && 'rawId' in value && value.rawId instanceof ArrayBuffer && 'getClientExtensionResults' in value;
}

/** Annulation ou délai dépassé (NotAllowedError), absence de prise en charge, ou toute autre panne. */
function webAuthnError(error: unknown): WebAuthnError {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'AbortError') {
    return 'empreinte-annulee';
  }
  return name === 'NotSupportedError' ? 'empreinte-non-prise-en-charge' : 'empreinte-indisponible';
}
