import test from 'node:test';
import assert from 'node:assert/strict';
import { repererEventails } from '../web/eventail.js';
import { apprendreDisposition, consensus, creerCalibrage, zonesDeReprise } from '../web/calibrage.js';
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

// Coordonnées OCR reproduites sans pseudo ni capture. Le premier libellé
// est centré sur toute la hauteur du bouton, les autres sur deux lignes.
const cadre = { ...zone, heroY: 892, echelle: 198, centre: 892 };
const texte = (t, x, y, w, h) => ({ t, x, y, w, h });
const mesures = [
  mot('Spin', 834, 52),
  texte('Pot', 774, 393, 42, 22),
  texte('total', 822, 391, 58, 24),
  texte('50', 838, 429, 43, 26),
  texte('x2.5', 1135, 910, 60, 24),
  texte('Pot', 1477, 910, 47, 24),
  texte('All-in', 1628, 909, 76, 25),
  texte('40', 1623, 966, 35, 24),
  texte('Fold', 1151, 1039, 80, 32),
  texte('Call', 1384, 1024, 64, 28),
  texte('Raise', 1584, 1016, 114, 32),
  texte('40', 1620, 1065, 40, 26),
];
const prixSousCall = texte('10', 1400, 1067, 33, 23);

test('le calibrage apprend uniquement la géométrie des lectures concordantes', () => {
  const profil = creerCalibrage();
  const reperes = {};
  lireTwister(cadre, [...mesures, prixSousCall], reperes);
  apprendreDisposition(profil, cadre, reperes);
  assert.deepEqual(profil.profils, {});
  apprendreDisposition(profil, cadre, reperes);
  const profils = Object.values(profil.profils);
  assert.equal(profils.length, 2);
  for (const p of profils) assert.deepEqual(Object.keys(p), ['dx', 'dy']);
  const manquants = {};
  assert.throws(() => lireTwister(cadre, mesures, manquants));
  const [zone] = zonesDeReprise(profil, cadre, manquants);
  assert.equal(zone.x, prixSousCall.x + prixSousCall.w / 2);
  assert.equal(zone.y, prixSousCall.y + prixSousCall.h / 2);
  const transformation = { ...cadre, centre: cadre.centre + 300, heroY: cadre.heroY + 150 };
  const autre = {
    Prix: {
      mot: { ...manquants.Prix.mot, x: manquants.Prix.mot.x + 300, y: manquants.Prix.mot.y + 150 },
      candidats: [],
    },
  };
  const [deplacee] = zonesDeReprise(profil, transformation, autre);
  assert.equal(deplacee.x, zone.x + 300);
  assert.equal(deplacee.y, zone.y + 150);
  autre.Prix.candidats = [{ t: '2,5' }];
  assert.deepEqual(zonesDeReprise(profil, transformation, autre), []);
});

test('le second passage refuse les montants divergents, absents ou isolés', () => {
  const votes = [mot('10', 214, 45), mot('10', 214, 151)];
  assert.equal(consensus(votes, 0), '10');
  assert.equal(consensus(votes, 1), null);
  assert.equal(consensus(votes.slice(0, 1), 0), null);
  assert.equal(consensus([...votes, mot('40', 214, 260)], 0), null);
  assert.equal(consensus([...votes, mot('5', 217, 151)], 0), null);
});

test('associe deux lignes au même bouton sans confondre Pot, prix et relance', () => {
  for (const facteur of [0.65, 1, 1.25]) {
    const zoom = (obj) =>
      Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, typeof v === 'number' ? v * facteur : v]));
    const s = lireTwister(zoom(cadre), [...mesures, prixSousCall].reverse().map(zoom));
    assert.equal(s.aSuivre, 10);
    assert.equal(s.pot, 50);
    assert.equal(s.contexteTwister.bb, null);
  }
});

test('ne reprend ni le montant de la relance ni le curseur si le prix manque', () => {
  assert.throws(() => lireTwister(cadre, mesures), /Prix/);
  assert.throws(() => lireTwister(cadre, [...mesures, prixSousCall, { ...prixSousCall, t: '40' }]), /Prix/);
  assert.throws(() => lireTwister(cadre, [...mesures.filter((m) => m.t !== '50'), prixSousCall]), /Pot/);
  const decalage = mesures.map((m) => (m.t === 'Fold' ? { ...m, y: 977 } : m));
  assert.throws(() => lireTwister(cadre, [...decalage, prixSousCall]), /boutons/i);
});

test('des montants dans deux colonnes éloignées ne constituent pas un millier', () => {
  const troisChiffres = mesures.map((m) => (m.t === '40' ? { ...m, t: '120' } : m));
  assert.equal(lireTwister(cadre, [...troisChiffres, prixSousCall]).aSuivre, 10);
  assert.throws(() => lireTwister(cadre, [...mesures, prixSousCall, texte('200', 1436, 1066, 44, 22)]), /entiers/);
});

test('parole gratuite et mise sur deux lignes en français', () => {
  const mots = [
    ...mesures.filter((m) => !['Call', 'Fold', 'Raise', '40'].includes(m.t)),
    texte('Parole', 1140, 1039, 92, 32),
    texte('Miser', 1380, 1024, 73, 28),
    prixSousCall,
  ];
  const s = lireTwister(cadre, mots);
  assert.equal(s.aSuivre, 0);
  assert.deepEqual(s.actions, ['check', 'bet']);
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
