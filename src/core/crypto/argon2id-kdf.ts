/**
 * Argon2id par hash-wasm (ADR-0002) : WebAssembly, permis par 'wasm-unsafe-eval', sans aucun eval JavaScript.
 * La mémoire WebAssembly n'est rendue qu'à l'arrêt du service worker : la phrase de passe y laisse une trace que
 * le code ne peut pas effacer (menace T2, ADR-0001).
 */
import { argon2id } from 'hash-wasm';
import { KEY_BYTES, type KeyDerivation } from './kdf.ts';

export const argon2idKdf: KeyDerivation = {
  async derive(passphrase, salt, parameters) {
    const hash = await argon2id({
      password: passphrase,
      salt,
      iterations: parameters.iterations,
      parallelism: parameters.parallelism,
      memorySize: parameters.memoryKiB,
      hashLength: KEY_BYTES,
      outputType: 'binary',
    });
    // Copie sur un ArrayBuffer propre, comme l'attend WebCrypto ; l'original est aussitôt effacé.
    const key = Uint8Array.from(hash);
    hash.fill(0);
    return key;
  },
};
