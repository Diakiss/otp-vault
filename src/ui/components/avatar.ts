/**
 * Pastille d'un compte dans la popup (ADR-0017) : l'initiale de son libellé, sur l'une de huit teintes. La teinte se
 * déduit du libellé seul : un même service garde sa couleur d'une ouverture à l'autre, sans rien stocker.
 */

export const AVATAR_TONE_COUNT = 8;

/** Indice de la teinte, qui donne la classe `avatar--N` de la feuille de style. */
export type AvatarTone = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface Avatar {
  readonly initial: string;
  readonly tone: AvatarTone;
}

/** Pastille sans lettre ni chiffre à montrer, par exemple pour un libellé fait de symboles. */
const NO_INITIAL = '?';
const FIRST_LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
/** Paramètres de FNV-1a sur 32 bits : un hachage court et stable, sans rôle de sécurité ici. */
const FNV_OFFSET = 0x81_1c_9d_c5;
const FNV_PRIME = 0x01_00_01_93;
/** Multiplicateurs du finaliseur de MurmurHash3. */
const MIX_FIRST = 0x85_eb_ca_6b;
const MIX_SECOND = 0xc2_b2_ae_35;

export function avatarOf(label: string): Avatar {
  const initial = FIRST_LETTER_OR_DIGIT.exec(label)?.[0].toLocaleUpperCase('fr-FR') ?? NO_INITIAL;
  return { initial, tone: avatarTone(label) };
}

/** Teinte d'un libellé, sans tenir compte de la casse ni des espaces autour. */
export function avatarTone(label: string): AvatarTone {
  const key = label.trim().toLocaleLowerCase('fr-FR');
  let hash = FNV_OFFSET;
  for (let index = 0; index < key.length; index += 1) {
    hash = Math.imul(hash ^ key.charCodeAt(index), FNV_PRIME) >>> 0;
  }
  // Reste d'une division par 8 : un entier de 0 à 7, ce que dit le type.
  return (mix(hash) % AVATAR_TONE_COUNT) as AvatarTone;
}

/**
 * Finaliseur de MurmurHash3 : chaque bit du résultat dépend de tous ceux de l'entrée. FNV-1a seul répartit mal sur huit
 * teintes : ses bits de poids faible ne dépendent que de ceux de chaque caractère, et « a », « i », « q » et « y »
 * auraient toujours la même teinte ; sa dernière multiplication touche peu ses bits de poids fort.
 */
function mix(hash: number): number {
  let mixed = Math.imul(hash ^ (hash >>> 16), MIX_FIRST);
  mixed = Math.imul(mixed ^ (mixed >>> 13), MIX_SECOND);
  return (mixed ^ (mixed >>> 16)) >>> 0;
}
