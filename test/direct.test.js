import test from 'node:test';
import assert from 'node:assert/strict';
import { repererEventails } from '../web/eventail.js';
import { avancerMain, blindesCourantes, horloges, localiserTwister, lireTwister } from '../web/twister-direct.js';

const zone = { main: ['Kc', 'Qd'], tableau: [], heroY: 500, echelle: 100, centre: 550 };
const mot = (t, x, y, w = 54) => ({ t, x, y, w, h: 20 });
test('seul le compte à rebours en haut peut être écarté du contrôle de mouvement', () => {
  const mots = [mot('00:34', 940, 32), mot('20/40', 930, 80), mot('45', 460, 280), mot('00:12', 800, 510)];
  assert.deepEqual(horloges(mots, 1100, 700), [{ x: 938, y: 30, w: 58, h: 24 }]);
});
const table = [
  mot('Twister', 20, 30),
  mot('Pot total', 470, 190, 90),
  mot('45', 490, 222, 28),
  mot('Fold', 730, 620),
  mot('Call', 860, 620),
  mot('Raise', 990, 620),
];

test('pot et prix sur deux lignes exigent un montant sous le bon bouton', () => {
  const s = lireTwister(zone, [...table, mot('15', 870, 652, 30), mot('60', 1000, 652, 30)]);
  assert.equal(s.pot, 45);
  assert.equal(s.aSuivre, 15);
  assert.deepEqual(s.main, [44, 41]);
  assert.throws(() => lireTwister(zone, table), /boutons/);
  assert.throws(() => lireTwister(zone, [...table, mot('60', 1000, 652)]), /boutons/);
  assert.throws(() => lireTwister(zone, [...table, mot('1', 860, 652), mot('5', 880, 652)]), /boutons/);
  assert.throws(() => lireTwister(zone, [...table, mot('15', 870, 799)]), /boutons/);
  assert.throws(() => lireTwister(zone, [...table.slice(0, -1), mot('20', 1000, 620)]), /éloigné/);
});
test('un compte à rebours ou deux niveaux concurrents ne donnent aucune blinde courante', () => {
  const lire = (...textes) => blindesCourantes(textes.map((t) => ({ t })));
  assert.deepEqual(lire('dans 00:34', '20 - 40'), {});
  assert.deepEqual(lire('dans 00:34', 'blindes 20 - 40'), {});
  assert.deepEqual(lire('prochain niveau 20/40'), {});
  assert.deepEqual(lire('next blinds 20/40'), {});
  assert.deepEqual(lire('blindes 15/30', 'niveau 20/40'), {});
  assert.deepEqual(lire('blindes 15/30', 'dans 00:34', 'niveau 20/40'), { pb: 15, bb: 30 });
  assert.deepEqual(lire('blindes 10/20 players in hand 3'), { pb: 10, bb: 20 });
});

// Silhouette synthétique. Aucune capture réelle n'est intégrée aux tests.
function image(nombre, pente) {
  const width = 250 * nombre,
    height = 150;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let x = 0; x < width; x++) {
    const ecart = Math.abs((x % 250) - 125);
    if (ecart >= 102) continue;
    for (let y = 16 + Math.round(pente * ecart); y < 122; y++) {
      const i = 4 * (y * width + x);
      data.fill(255, i, i + 4);
    }
  }
  return { data, width, height };
}
test('la forme seule permet le diagnostic, sans inventer les cartes', () => {
  const photo = image(1, 0.11);
  assert.throws(() => localiserTwister(photo), /symbole incertain/);

  assert.throws(() => localiserTwister(image(2, 0.11)), /Plusieurs mains/);
  assert.throws(() => localiserTwister(image(1, 0)), /Recherche/);
  assert.deepEqual(repererEventails(photo, []), []);
});
test('le suivi garde les rues confirmées, rejette les retours incohérents et accepte la main suivante', () => {
  const depart = { main: [44, 41], tableau: [], rue: 'Préflop', pot: 45 };
  const flop = { ...depart, tableau: [1, 15, 34], rue: 'Flop', pot: 60 };
  const a = avancerMain(null, depart);
  const b = avancerMain(a, flop);
  const c = avancerMain(b, { ...flop, main: [41, 44], pot: 90 });
  assert.deepEqual(
    c.etapes.map((e) => e.pot),
    [45, 90],
  );
  assert.throws(() => avancerMain(c, depart), /incohérent/);
  assert.throws(() => avancerMain(c, flop), /incohérent/);
  assert.throws(() => avancerMain(c, { ...flop, pot: 100, tableau: [1, 14, 34] }), /incohérent/);
  assert.equal(avancerMain(c, { ...depart, main: [2, 3] }).etapes.length, 1);
});
