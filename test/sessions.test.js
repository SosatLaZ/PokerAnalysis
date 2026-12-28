import test from 'node:test';
import assert from 'node:assert/strict';
import { centimes, totaux } from '../web/sessions.js';
import { teinte } from '../web/eventail.js';
import { deuxSiegesActifs } from '../web/indices.js';
import { distribution, verifierSymboles, lireTwister } from '../web/twister-direct.js';
import { styles, seuilValeur } from '../src/analyse/styles.js';
import { consigneAction } from '../src/analyse/ecran.js';

test('euros en centimes, jamais de conversion implicite des pots', () => {
  assert.equal(centimes(' 0,20 '), 20);
  assert.equal(centimes('3.6'), 360);
  assert.equal(centimes('0'), 0);
  for (const invalide of ['', '-1', '1,223', '1.001', '1e3', '1€', '1,2.3']) assert.throws(() => centimes(invalide));
  const bilan = totaux([
    { resultat: { entrees: 20, frais: 0, gains: 80 } },
    { resultat: { entrees: 40, frais: 5, gains: 0 } },
    { pot: 1040 },
    { resultat: { entrees: 10, gains: null, frais: 0 } },
  ]);
  assert.equal(bilan.net, 15);
  assert.equal(bilan.perte, 45);
  assert.equal(bilan.positif, 60);
  assert.equal(bilan.roi, 15 / 65);
  assert.equal(bilan.attente, 2);
  assert.equal(bilan.completes, 2);
  assert.equal(totaux([]).roi, null);
});

test('cinq styles ordonnés, aucune incitation à payer une espérance négative', () => {
  assert.equal(Object.keys(styles).length, 5);
  for (const adversaires of [1, 2]) {
    const seuils = Object.keys(styles).map((k) => seuilValeur(adversaires, k));
    assert.ok(seuils.every((s, i) => s >= 1 / (1 + adversaires) && (!i || s < seuils[i - 1])));
  }
  const main = { aSuivre: 10, unite: 'jetons' },
    d = { equite: 0.23, equiteRequise: 0.2, ev: 1.5 };
  for (const style of Object.keys(styles)) {
    assert.equal(consigneAction({ ...main, style }, { ...d, ev: -1 }).action, 'SE_COUCHER');
    assert.equal(
      consigneAction({ style, aSuivre: 0, actions: ['check', 'bet'], tapisSelectionne: true }, { action: 'MISER' })
        .action,
      'CHECKER',
    );
  }
  assert.equal(consigneAction({ ...main, style: 'calme' }, d).action, 'SE_COUCHER');
  assert.equal(consigneAction({ ...main, style: 'offensif' }, d).action, 'SUIVRE');
});

test('triangle de distribution, aucune paire privée reconstituée', () => {
  const a = { x: 270, y: 420, h: 100 },
    b = { x: 1020, y: 421, h: 100 },
    c = { x: 640, y: 719, h: 106 };
  assert.equal(distribution([[a], [b], [c]]), c);
  assert.equal(distribution([[a], [b]]), undefined);
  assert.equal(distribution([[a], [b], [{ ...c, x: 920 }]]), undefined);
});

test('les couleurs doivent être corroborées sans écraser un thème inversé', async () => {
  for (const [rgb, t] of [
    [[42, 137, 19], 'c'],
    [[25, 92, 219], 'd'],
    [[226, 34, 72], 'h'],
    [[43, 56, 70], 's'],
    [[230, 230, 230], ''],
  ])
    assert.equal(teinte(...rgb), t);
  const scene = (main, couleurs) => ({
    main,
    tableau: [],
    preuves: couleurs.map((couleur) => ({ couleur, masques: [] })),
  });
  const verifier = async () => ({ symboles: ['c', null] });
  const a = scene(['Ac', 'T?'], ['c', 'd']);
  await verifierSymboles(a, { verifier });
  assert.deepEqual(a.main, ['Ac', 'Td']);
  await assert.rejects(verifierSymboles(scene(['Ac', 'T?'], ['d', 'c']), { verifier }), /incomplet/);
  const b = scene(['Ac', 'Td'], ['d', 'c']);
  await verifierSymboles(b, { verifier });
  assert.deepEqual(b.main, ['Ac', 'Td']);
  const c = scene(['Ac', 'T?'], ['c', 'd']);
  c.preuves[1].confirmer = true;
  await assert.rejects(verifierSymboles(c, { verifier }), /incomplet/);
});

test('les deux sièges nécessitent chacun deux dos distincts', () => {
  const zone = { incline: true, centre: 600, heroY: 500, echelle: 100 };
  let masque = false;
  const ctx = {
    canvas: { width: 1200, height: 800 },
    getImageData(x, y, w, h) {
      const data = new Uint8ClampedArray(w * h * 4);
      if (!masque || x < 600)
        for (let j = 0; j < h; j++)
          for (let i = 30; i < 80; i++)
            data.set(i === 54 ? [250, 250, 250, 255] : [245, 80, 110, 255], 4 * (j * w + i));
      return { data };
    },
  };
  assert.equal(deuxSiegesActifs(ctx, zone), true);
  masque = true;
  assert.equal(deuxSiegesActifs(ctx, zone), false);
  const mots = [
    ['Spin', 25, 20],
    ['Pot', 410, 280],
    ['50', 455, 280],
    ['Check/Fold', 510, 700],
    ['Check', 800, 700],
  ];
  assert.throws(
    () =>
      lireTwister(
        { ...zone, main: ['3s', '3c'], tableau: [] },
        mots.map(([t, x, y]) => ({ t, x, y, w: 40, h: 20 })),
      ),
    /Présélection/,
  );
});
