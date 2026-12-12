/**
 * Icônes de l'interface (ADR-0017), dessinées pour le projet sur une grille de 24 unités : des tracés au trait, sans
 * remplissage, que la feuille de style colore avec la couleur du texte. Aucune police ni bibliothèque d'icônes : la
 * politique de sécurité des pages n'admet ni style en ligne ni image `data:`, et les tracés passent par le DOM.
 */

/** Grille commune à toutes les icônes. */
export const ICON_VIEWBOX = '0 0 24 24';

/** Cercle de centre (cx, cy) et de rayon r, en deux demi-arcs. */
export function circlePath(cx: number, cy: number, r: number): string {
  return `M${String(cx - r)} ${String(cy)}a${String(r)} ${String(r)} 0 1 0 ${String(2 * r)} 0a${String(r)} ${String(r)} 0 1 0 ${String(-2 * r)} 0`;
}

/** Rectangle de coin haut gauche (x, y), aux coins arrondis de rayon r. */
export function roundedRectPath(x: number, y: number, width: number, height: number, r: number): string {
  const across = String(width - 2 * r);
  const down = String(height - 2 * r);
  const radius = String(r);
  return (
    `M${String(x + r)} ${String(y)}h${across}a${radius} ${radius} 0 0 1 ${radius} ${radius}v${down}` +
    `a${radius} ${radius} 0 0 1 -${radius} ${radius}h-${across}a${radius} ${radius} 0 0 1 -${radius} -${radius}v-${down}` +
    `a${radius} ${radius} 0 0 1 ${radius} -${radius}z`
  );
}

const EYE = 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z';

/** Tracés de chaque icône, dans l'ordre du dessin. */
export const ICON_PATHS = {
  alert: ['M12 4 2.5 20h19z', 'M12 10v4', 'M12 17h.01'],
  camera: ['M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z', circlePath(12, 13.5, 3.5)],
  check: ['M5 12.5l4.5 4.5L19 7'],
  download: ['M12 4v11', 'M7 10l5 5 5-5', 'M5 20h14'],
  error: [circlePath(12, 12, 9), 'M9 9l6 6', 'M15 9l-6 6'],
  eye: [EYE, circlePath(12, 12, 3)],
  eyeOff: [EYE, circlePath(12, 12, 3), 'M4 4l16 16'],
  fingerprint: [
    'M5.5 9.5A7 7 0 0 1 19 12v1.5',
    'M5 13v1.5c0 2 .5 3.8 1.4 5.3',
    'M9 12a3 3 0 0 1 6 0v2c0 2.4.4 4.5 1.2 6.4',
    'M12 12v2.5c0 2.6.6 4.9 1.7 6.9',
    'M8.8 20.5c-.5-1.8-.8-3.8-.8-6',
  ],
  image: [roundedRectPath(3, 5, 18, 14, 2), circlePath(9, 10, 1.5), 'M21 16l-5-5-9 8'],
  info: [circlePath(12, 12, 9), 'M12 11v5', 'M12 8h.01'],
  link: ['M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1', 'M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1'],
  lock: [roundedRectPath(5, 11, 14, 10, 2), 'M8 11V7a4 4 0 0 1 8 0v4'],
  plus: ['M12 5v14', 'M5 12h14'],
  search: [circlePath(11, 11, 6), 'M20 20l-4.5-4.5'],
  settings: ['M4 7h9', 'M17 7h3', circlePath(15, 7, 2), 'M4 17h3', 'M11 17h9', circlePath(9, 17, 2)],
  trash: ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13', 'M10 11v5', 'M14 11v5'],
  upload: ['M12 15V4', 'M7 9l5-5 5 5', 'M5 20h14'],
} as const satisfies Readonly<Record<string, readonly string[]>>;

export type IconName = keyof typeof ICON_PATHS;
