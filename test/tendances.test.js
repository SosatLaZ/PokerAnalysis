import test from 'node:test';
import assert from 'node:assert/strict';
import { chronometre, entrainer } from '../src/analyse/tendances.js';
import { observer } from '../src/analyse/memoire.js';
import { resume } from '../web/bilan.js';

test('début observé, tour déjà commencé, coupure, changement de rue', () => {
  const chrono = chronometre();
  const vue = (t,tour,action='?',rue='A') => chrono(rue,[{tour,action,actif:true}],t);
  vue(0,true);
  assert.deepEqual(vue(500,false,'bet').temps,[]);
  vue(700,true);
  assert.equal(vue(1200,true).delai,500);
  assert.equal(vue(1400,false,'raise').temps[0],700);
  vue(1600,true);
  assert.deepEqual(vue(2800,false,'call').temps,[]);
  vue(3000,true);
  assert.deepEqual(vue(3400,false,'check','B').temps,[]);
});

test('apprentissage par rue et durée, validation sur les observations futures', () => {
  const lignes = Array.from({length:18},()=>({rue:3,classe:2,ms:3500}));
  assert.equal(entrainer(lignes,3).corrects,6);
  assert.equal(entrainer(lignes,3).essais,6);
  assert.equal(entrainer(lignes,4).n,0);
  lignes.push(...Array.from({length:25},()=>({rue:3,classe:0,ms:450})));
  assert.equal(entrainer(lignes,3,2000).tendance,'mise ou relance');
  assert.equal(entrainer(lignes,3).tendance,'retrait');
  assert.equal(entrainer(lignes,3,5000).rythme,false);
});

test('un fold visible plusieurs rues ne compte qu’une fois, même main redistribuée', () => {
  const base = new Map();
  const x = {numero:1,etat:'attente',main:['As','Kd'],tableau:[],joueurs:[{pseudo:'Bob',action:'fold',ms:550}]};
  for(let i=0;i<30;i++) observer(base,x);
  observer(base,{...x,tableau:['2c','3c','4c']});
  observer(base,{...x,numero:2});
  assert.equal(base.get('Bob').historique.length,2);
  assert.equal(base.get('Bob').gestes.fold,2);
});

test('bilan sépare conseils, mesures et fin de main',()=>{
  const r = resume({evenements:[{type:'conseil',rue:'Flop',conseil:'CHECKER',variantes:[{action:'MISER'}]},
    {type:'fin'},{type:'adversaire',ms:1200}]});
  assert.equal(r.sensibles,1);
  assert.equal(r.medianeMs,1200);
  assert.equal(r.decisions,1);
});
