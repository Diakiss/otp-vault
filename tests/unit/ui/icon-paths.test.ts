import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { circlePath, ICON_PATHS, ICON_VIEWBOX, roundedRectPath } from '../../../src/ui/components/icon-paths.ts';

/** Commandes de tracé admises : lignes, arcs et courbes, sans rien qui puisse porter du texte ou un lien. */
const PATH_SYNTAX = /^M[MmLlHhVvAaCcSsZz0-9 .-]+$/;
/** Premier point d'un tracé, en coordonnées absolues. */
const FIRST_POINT = /^M(-?[0-9.]+) (-?[0-9.]+)/;

describe('icônes de l\'interface', () => {
  it('dessine sur une grille de 24 unités le jeu d\'icônes prévu', () => {
    assert.equal(ICON_VIEWBOX, '0 0 24 24');
    assert.deepEqual(Object.keys(ICON_PATHS).sort(), [
      'alert',
      'camera',
      'check',
      'download',
      'error',
      'eye',
      'eyeOff',
      'fingerprint',
      'image',
      'info',
      'link',
      'lock',
      'plus',
      'search',
      'settings',
      'trash',
      'upload',
    ]);
  });

  it('donne à chaque icône des tracés valides, distincts, qui partent de la grille', () => {
    for (const [name, paths] of Object.entries(ICON_PATHS)) {
      assert.ok(paths.length > 0, name);
      assert.equal(new Set(paths).size, paths.length, `${name} : un tracé sert de clé, il doit être unique`);
      for (const path of paths) {
        assert.match(path, PATH_SYNTAX, `${name} : ${path}`);
        const start = FIRST_POINT.exec(path);
        assert.ok(start !== null, `${name} : ${path}`);
        for (const coordinate of [Number(start[1]), Number(start[2])]) {
          assert.ok(coordinate >= 0 && coordinate <= 24, `${name} : ${path}`);
        }
      }
    }
  });

  it('trace un cercle en deux demi-arcs', () => {
    assert.equal(circlePath(12, 12, 3), 'M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0');
    assert.equal(circlePath(9, 10, 1.5), 'M7.5 10a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0');
  });

  it('trace un rectangle aux coins arrondis, refermé sur son point de départ', () => {
    assert.equal(roundedRectPath(5, 11, 14, 10, 2), 'M7 11h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-6a2 2 0 0 1 2 -2z');
  });
});
