import test from 'node:test';
import assert from 'node:assert/strict';
import { lireEcran, conseillerEcran } from '../src/analyse/ecran.js';
import { analyserImage, installerModele } from '../web/ecran.js';
import { readFileSync } from 'node:fs';

test('installation ciblée si seule la variante standard est présente, puis aucune réinstallation', async t => {
  const modele = 'qwen3-vl:2b-instruct';
  const script = readFileSync(new URL('../windows/Installer.ps1', import.meta.url), 'utf8');
  assert.ok(script.includes("$modele = '" + modele + "'"));
  const models = [{ name: 'qwen3-vl:2b' }];
  const appels = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const route = new URL(url).pathname;
    appels.push(route);
    if (route === '/api/tags') return Response.json({ models });
    const body = JSON.parse(opts.body);
    assert.equal(body.model, modele);
    if (route === '/api/pull') {
      assert.equal(body.stream, false);
      models.push({ name: modele });
      return Response.json({ status: 'success' });
    }
    return Response.json({ capabilities: ['vision'] });
  });
  await installerModele(() => {});
  await installerModele(() => assert.fail('Téléchargement en double'));
  assert.deepEqual(appels, ['/api/tags', '/api/pull', '/api/tags', '/api/show', '/api/tags', '/api/show']);
});

test('refuse de déclarer prêt un modèle sans vision', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    models: [{ name: 'qwen3-vl:2b-instruct' }], capabilities: ['completion'],
  }));
  await assert.rejects(installerModele(() => {}), /Vision indisponible/);
});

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

test('Poker Master · le montant du bouton de mise ne devient pas un call', () => {
  const s = lireEcran({
    etat: 'decision', main: ['3d','9c'], tableau: ['7d','Qh','3s'], pot: 60,
    aSuivre: 0, miseProposee: 36, adversaires: 2, unite: 'jetons', actions: ['check','bet'],
  });
  const d = conseillerEcran(s, '25%');
  assert.equal(d.action, 'CHECKER');
  assert.ok(d.equite > .28 && d.equite < .35);
  assert.deepEqual(d.variantes.map(v => v.action), ['CHECKER', 'CHECKER']);
  assert.match(d.raisons.join(' '), /Petite paire.*10,6 %.*37,5 %/);
});

test('la lecture rapide ignore les images vides ou sans table', async () => {
  const { lirePokerMaster } = await import('../web/poker-master.js');
  const data = new Uint8ClampedArray(1280*720*4);
  for (const valeur of [0,255]) {
    data.fill(valeur);
    assert.equal(lirePokerMaster({width:1280,height:720,data}), null);
  }
});

test('rivière · suivi de 31 dans 91 contre un seul adversaire', () => {
  const s = lireEcran({
    etat: 'decision', main:['3d','9c'], tableau:['7d','Qh','3s','5h','2c'],
    pot:91, aSuivre:31, adversaires:1, unite:'jetons', actions:['fold','call'],
  });
  const d = conseillerEcran(s, '25%');
  assert.equal(d.equiteRequise, 31/122);
  assert.match(d.raisons.join(' '), /bluffs/);
});

test('la vérification Python exige plusieurs lectures du même montant', async () => {
  const { verifierChiffres } = await import('../web/poker-master.js');
  const controle = [{ champ:'pot', masques:[], debut:0 }];
  await assert.rejects(verifierChiffres(controle, {pot:91}, async () => ({count:2,cuts:[]})), /non confirmé/);
});
