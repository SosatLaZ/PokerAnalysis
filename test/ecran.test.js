import test from 'node:test';
import assert from 'node:assert/strict';
import { lireEcran, conseillerEcran } from '../src/analyse/ecran.js';
import { analyserImage } from '../web/ecran.js';

const table = {
  etat: 'decision', main: ['Ah', 'Kh'], tableau: ['Qh', 'Jh', 'Th', '3s', '2s'],
  pot: 20, aSuivre: 5, unite: 'BB', adversaires: 1, actions: ['call', 'fold', 'raise'],
};

test('lecture indépendante de chaque rue, y compris retour au préflop', () => {
  for (const [n, rue] of [[3, 'Flop'], [4, 'Tournant'], [5, 'Rivière'], [0, 'Préflop']]) {
    assert.equal(lireEcran({ ...table, tableau: table.tableau.slice(0, n) }).rue, rue);
  }
});

test('pas de verdict sur une lecture ambiguë, hors tour ou incohérente', () => {
  for (const erreur of [
    { etat: 'attente' }, { etat: 'absent' }, { etat: 'ambigu' },
    { main: ['Th', 'Ac'] }, { tableau: ['2c'] }, { main: ['??', '3d'] },
    { adversaires: 0 }, { adversaires: 9 }, { pot: null }, { aSuivre: -1 },
    { unite: '?' }, { aSuivre: 0 }, { actions: ['check'] }, { actions: [] },
  ]) assert.throws(() => lireEcran({ ...table, ...erreur }));
});

test('conseil, seuil et EV sur une quinte flush royale', () => {
  const d = conseillerEcran(lireEcran(table), '25%');
  assert.equal(d.action, 'SUIVRE');
  assert.equal(d.equiteRequise, 0.2);
  assert.equal(d.ev, 20);
});

test('abandon face à une main gagnante et contrôle des options gratuites', () => {
  const s = lireEcran({ ...table, main: ['4d', '5c'] });
  assert.equal(conseillerEcran(s, 'AhKh').action, 'SE_COUCHER');
  for (const option of ['bet', 'raise']) {
    const gratuit = lireEcran({ ...table, aSuivre: 0, actions: ['check', option] });
    assert.equal(conseillerEcran(gratuit, '25%').action, option === 'bet' ? 'MISER' : 'CHECKER');
  }
});

test('une image envoyée uniquement au modèle local, sans redirection', async t => {
  const signal = new AbortController().signal;
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(url, 'http://127.0.0.1:11434/api/chat');
    assert.equal(opts.redirect, 'error');
    assert.equal(opts.signal, signal);
    const corps = JSON.parse(opts.body);
    assert.deepEqual(corps.messages[0].images, ['image']);
    assert.equal(corps.model, 'qwen3-vl:2b-instruct');
    assert.equal(corps.format.type, 'object');
    return Response.json({ message: { content: JSON.stringify(table) } });
  });
  assert.deepEqual(await analyserImage('image', signal), lireEcran(table));
});

import { observer, ajusterRange } from '../src/analyse/memoire.js';

test('les captures répétées et les actions inconnues ne gonflent pas les comptes', () => {
  const base = new Map();
  const voir = (action, tableau = [], main = table.main) => observer(base, {
    etat: 'attente', main, tableau, joueurs: [{ pseudo: 'Alice', action, actif: true }],
  });
  voir('?');
  voir('call');
  voir('call', [], ['Kh', 'Ah']);
  voir('raise');
  voir('bet', ['Qc', '3d', '5c']);
  voir('fold', [], ['Ac', 'Kc']);
  voir('raise', [], ['Ac', 'Ac']);
  const p = new Map(JSON.parse(JSON.stringify([...base]))).get('Alice');
  assert.equal(p.mains, 2);
  assert.deepEqual(p.gestes, { call: 1, bet: 1, fold: 1 });
  assert.deepEqual(p.preflop, { call: 1, fold: 1 });
});

test('la personnalisation est progressive, bornée et respecte les ranges explicites', () => {
  const profil = { preflop: { raise: 19 } };
  assert.equal(ajusterRange('25%', profil), '25%');
  profil.preflop.raise++;
  assert.equal(ajusterRange('25%', profil), '35%');
  assert.equal(ajusterRange('AK,QQ+', profil), 'AK,QQ+');
  assert.equal(ajusterRange('25%', { preflop: { fold: 100 } }), '15%');
});
