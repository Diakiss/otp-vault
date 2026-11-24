import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BUNDLE_RULES, scanSource, type AllowedMatch, type BundleRule } from '../../scripts/lib/bundle-rules.ts';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

describe('scanSource', () => {
  it('signale eval(), new Function() et les URL distantes, avec leur ligne', () => {
    const source = [
      'const a = 1;',
      'eval("2");',
      'const f = new Function("return 3");',
      'fetch("https://exemple.invalid/x");',
    ].join('\n');
    const findings = scanSource('popup.js', source);
    assert.deepEqual(
      findings.map(({ line, ruleId, value }) => ({ line, ruleId, value })),
      [
        { line: 2, ruleId: 'eval', value: 'eval(' },
        { line: 3, ruleId: 'new-function', value: 'new Function(' },
        { line: 4, ruleId: 'url-distante', value: 'https://exemple.invalid/x' },
      ],
    );
  });

  it('ignore les identifiants qui contiennent seulement « eval »', () => {
    assert.deepEqual(scanSource('a.js', 'retrieval(1); evaluate(2); const evaluation = 3;'), []);
  });

  it('n\'accepte une exception que pour la valeur exacte', () => {
    const allowed: readonly AllowedMatch[] = [{ ruleId: 'url-distante', value: SVG_NAMESPACE, reason: 'espace de noms XML' }];
    const source = `ns("${SVG_NAMESPACE}"); ns("${SVG_NAMESPACE}/piege");`;
    assert.deepEqual(scanSource('a.js', source, BUNDLE_RULES, allowed).map((finding) => finding.value), [`${SVG_NAMESPACE}/piege`]);
  });

  it('n\'applique une exception qu\'à la règle qu\'elle vise', () => {
    const allowed: readonly AllowedMatch[] = [{ ruleId: 'eval', value: SVG_NAMESPACE, reason: 'mauvaise règle' }];
    assert.equal(scanSource('a.js', `"${SVG_NAMESPACE}"`, BUNDLE_RULES, allowed).length, 1);
  });

  it('refuse une règle dont le motif n\'a pas le drapeau g', () => {
    const rules: readonly BundleRule[] = [{ id: 'sans-g', description: 'motif mal formé', pattern: /eval/ }];
    assert.throws(() => scanSource('a.js', 'eval', rules), TypeError);
  });

  it('ne signale rien dans un code sain', () => {
    assert.deepEqual(scanSource('a.js', 'export const total = 1 + 2;\n'), []);
  });
});
