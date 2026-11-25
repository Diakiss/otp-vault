/**
 * Textes de l'interface (ADR-0011). Un catalogue TypeScript plutôt que des fichiers `_locales` : chaque texte est
 * vérifié à la compilation, et les messages paramétrés sont de simples fonctions, testées sous Node.
 */
import {
  MAX_INACTIVITY_MINUTES,
  MAX_PASSPHRASE_LENGTH,
  MIN_INACTIVITY_MINUTES,
  MIN_PASSPHRASE_LENGTH,
} from '../../messaging/page-rules.ts';

/** Comptes à ne jamais importer (plan initial, § 0) : rappelés à l'accueil et dans l'assistant d'import. */
const KEEP_ON_PHONE =
  'Gardez sur votre téléphone vos comptes les plus importants : messagerie principale, compte Google, gestionnaire de mots de passe, banque.';

/** Mot à taper pour confirmer l'effacement du coffre (ADR-0010 : aucune phrase de passe n'est demandée). */
export const ERASE_WORD = 'EFFACER';

/** « 1 caractère », « 3 caractères » : accord simple, suffisant pour les textes de l'interface. */
export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count > 1 ? pluralForm : singular}`;
}

export const TEXT = {
  product: 'OTP Vault',
  common: {
    loading: 'Chargement…',
    show: 'Afficher',
    hide: 'Masquer',
    cancel: 'Annuler',
  },
  errors: {
    unknown: 'Erreur inattendue. Fermez puis rouvrez la page.',
  },
  passphrase: {
    label: 'Phrase de passe',
    newLabel: 'Nouvelle phrase de passe',
    currentLabel: 'Phrase de passe actuelle',
    confirmationLabel: 'Confirmation de la phrase de passe',
    missing: (count: number) => `Encore ${plural(count, 'caractère')} au minimum.`,
    tooLong: `${MAX_PASSPHRASE_LENGTH} caractères au plus.`,
    invalid: 'Cette phrase contient un caractère invalide.',
    mismatch: 'Les deux saisies ne correspondent pas.',
    ready: 'Phrase de passe valable.',
  },
  onboarding: {
    title: 'Créer le coffre',
    intro:
      'OTP Vault calcule sur cet ordinateur, sans connexion, les codes des comptes importés depuis Google Authenticator. Ils sont gardés dans un coffre chiffré par votre phrase de passe.',
    riskTitle: 'Avant de commencer',
    risk: 'Vos codes de double authentification seront sur le même ordinateur que vos mots de passe : un logiciel malveillant actif sur cet ordinateur pourrait obtenir les deux.',
    keepOnPhone: KEEP_ON_PHONE,
    adviceTitle: 'Votre phrase de passe',
    advice: [
      `Au moins ${MIN_PASSPHRASE_LENGTH} caractères : une phrase de cinq mots est idéale.`,
      'Propre à ce coffre : ne la réutilisez nulle part ailleurs.',
      'Ne l\'enregistrez pas dans le navigateur : les logiciels voleurs de données savent l\'en extraire.',
      'Si vous l\'oubliez, le coffre est perdu. Vos comptes restent sur votre téléphone, d\'où vous pourrez les réimporter.',
    ],
    submit: 'Créer le coffre',
    creating: 'Création du coffre…',
    createdTitle: 'Coffre créé',
    created: 'Votre coffre est créé et déverrouillé. Vous pouvez maintenant importer vos comptes.',
    importAction: 'Importer des comptes',
    existsTitle: 'Un coffre existe déjà',
    exists:
      'Ce navigateur a déjà un coffre : ouvrez-le depuis l\'icône de l\'extension. Pour en créer un autre, effacez d\'abord celui-ci dans les options.',
    optionsAction: 'Ouvrir les options',
  },
  popup: {
    absent: 'Aucun coffre pour l\'instant.',
    createAction: 'Créer le coffre',
    lockedTitle: 'Coffre verrouillé',
    unlock: 'Déverrouiller',
    unlocking: 'Déverrouillage…',
    retryIn: (seconds: number) => `Trop de tentatives : nouvel essai possible dans ${plural(seconds, 'seconde')}.`,
    searchLabel: 'Rechercher un compte',
    searchHint: '↑ et ↓ pour choisir, Entrée pour copier.',
    noAccounts: 'Aucun compte dans le coffre.',
    noMatch: 'Aucun compte ne correspond à la recherche.',
    importAction: 'Importer',
    optionsAction: 'Options',
    lockAction: 'Verrouiller',
    copyLabel: (label: string) => `Copier le code de ${label}`,
    copied: (label: string) => `Code de ${label} copié.`,
    copyFailed: 'Copie impossible : le presse-papiers est indisponible.',
    reveal: 'Afficher',
    revealLabel: (label: string) => `Afficher le code de ${label}`,
    deleteAction: 'Supprimer',
    deleteQuestion: (label: string) => `Supprimer ${label} ? Le compte reste sur votre téléphone.`,
    deleteConfirm: 'Oui, supprimer',
    deleted: (label: string) => `${label} supprimé.`,
    remaining: (seconds: number) => `Expire dans ${plural(seconds, 'seconde')}`,
    unnamed: 'Compte sans nom',
  },
  options: {
    title: 'Options',
    absent: 'Aucun coffre dans ce navigateur.',
    createAction: 'Créer le coffre',
    lockTitle: 'Verrouillage automatique',
    lockLabel: 'Minutes d\'inactivité avant le verrouillage',
    lockHint: `De ${MIN_INACTIVITY_MINUTES} à ${MAX_INACTIVITY_MINUTES} minutes. Le coffre se verrouille aussi avec la session de l'ordinateur et à la fermeture du navigateur.`,
    save: 'Enregistrer',
    saved: 'Réglage enregistré.',
    displayTitle: 'Affichage',
    hideCodesLabel: 'Masquer les codes dans la popup',
    hideCodesHint: 'Utile en public ou en partage d\'écran : un clic copie toujours le code, sans l\'afficher.',
    clipboardTitle: 'Presse-papiers',
    clearClipboardLabel: 'Effacer le presse-papiers 30 secondes après une copie',
    clearClipboardHint:
      'Les autres extensions qui lisent le presse-papiers n\'y trouvent plus le code. Ce que vous copiez entre-temps est effacé aussi.',
    lockNow: 'Verrouiller maintenant',
    locked: 'Coffre verrouillé.',
    passphraseTitle: 'Changer la phrase de passe',
    passphraseSubmit: 'Changer la phrase de passe',
    passphraseChanging: 'Changement en cours…',
    passphraseChanged: 'Phrase de passe changée : tout le coffre a été rechiffré.',
    eraseTitle: 'Effacer toutes les données',
    eraseWarning:
      'Le coffre et tous ses comptes seront supprimés de ce navigateur, sans retour possible. Vos comptes restent sur votre téléphone.',
    eraseLabel: `Pour confirmer, tapez ${ERASE_WORD}`,
    eraseSubmit: 'Effacer définitivement',
    erased: 'Coffre effacé.',
  },
  import: {
    title: 'Importer des comptes',
    intro:
      'Dans Google Authenticator : menu, Transférer des comptes, puis Exporter des comptes. Le téléphone affiche alors un ou plusieurs QR codes, à lire ici.',
    privacyTitle: 'À l\'abri des regards',
    privacy:
      'Ces QR codes contiennent vos secrets en clair. Faites l\'export seul, loin des caméras et de tout partage d\'écran, et n\'en gardez aucune photo.',
    keepOnPhone: KEEP_ON_PHONE,
    start: 'Commencer',
    absent: 'Aucun coffre : créez-le avant d\'importer des comptes.',
    createAction: 'Créer le coffre',
    lockedNow: 'Le coffre est verrouillé : vous pouvez lire les QR codes, puis déverrouillez-le depuis l\'icône de l\'extension avant d\'importer.',
    methodsLabel: 'Comment lire les QR codes',
    camera: 'Caméra',
    image: 'Image',
    paste: 'Lien',
    cameraStart: 'Allumer la caméra',
    cameraStop: 'Éteindre la caméra',
    cameraHint: 'Présentez le QR code du téléphone face à la caméra, à 15 à 25 cm : il doit remplir le cadre.',
    cameraStopped: 'Caméra éteinte.',
    imageLabel: 'Images des QR codes',
    imageWarning:
      'Une capture d\'écran du QR contient vos secrets : transférez-la sans passer par le cloud, puis supprimez-la, corbeille comprise.',
    noQrInImage: (name: string) => `Aucun QR code lisible dans ${name}.`,
    unreadableImage: (name: string) => `Image illisible : ${name}.`,
    decoderFailed: 'Le lecteur de QR codes n\'a pas pu démarrer. Collez plutôt le lien.',
    selectLabel: (label: string) => `Importer ${label}`,
    pasteLabel: 'Liens otpauth-migration:// ou otpauth://, un par ligne',
    pasteHint: 'Le champ est vidé après la lecture.',
    pasteSubmit: 'Lire les liens',
    progress: (label: string) => `QR codes de l'export lus : ${label}.`,
    accountRead: 'Compte lu.',
    alreadyRead: 'Déjà lu.',
    previewAction: 'Voir les comptes lus',
    restart: 'Recommencer',
    previewTitle: 'Comptes à importer',
    previewReminder: 'Décochez les comptes à garder sur votre téléphone : messagerie principale, compte Google, gestionnaire de mots de passe, banque.',
    columnImport: 'Importer',
    columnIssuer: 'Émetteur',
    columnAccount: 'Compte',
    columnAlgorithm: 'Algorithme',
    columnDigits: 'Chiffres',
    columnPeriod: 'Période',
    columnReason: 'Motif',
    period: (seconds: number) => `${seconds} s`,
    refusedTitle: 'Comptes non importables',
    submit: (count: number) => `Importer ${plural(count, 'compte')}`,
    submitting: 'Import en cours…',
    locked: 'Le coffre est verrouillé : déverrouillez-le depuis l\'icône de l\'extension, puis réessayez. Les comptes lus sont gardés.',
    retry: 'Réessayer',
    doneTitle: 'Import terminé',
    added: (count: number) => `${plural(count, 'compte ajouté', 'comptes ajoutés')}.`,
    duplicates: (count: number) => `${plural(count, 'compte déjà présent, ignoré', 'comptes déjà présents, ignorés')}.`,
    again: 'Importer d\'autres comptes',
    close: 'Fermer l\'onglet',
  },
} as const;
