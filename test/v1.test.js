import test from 'node:test';
import assert from 'node:assert/strict';
import { lireEcran, conseillerEcran, detecterBlindes } from '../src/analyse/ecran.js';
import { calculerEquite } from '../src/moteur/equite.js';
import { lireCartes } from '../src/moteur/cartes.js';
import { analyserTapis } from '../src/strategie/decision.js';
import { chronometre } from '../src/analyse/tendances.js';

const s = lireEcran({etat:'decision',main:['Tc','Qh'],tableau:[],pot:90,aSuivre:50,adversaires:2,unite:'jetons',actions:['fold','call']});
const sieges = [{actif:true,action:'?',engage:20},{actif:false,action:'fold'},{actif:true,action:'raise',engage:60}];

test('petite blinde face à une relance avec la grosse blinde encore à parler',()=>{
  const blindes = detecterBlindes(s,sieges);
  assert.deepEqual(blindes,{petite:10,grosse:20,relance:60,complement:40});
  const d = conseillerEcran({...s,blindes},'25%');
  assert.equal(d.equiteRequise,50/140);
  assert.equal(d.suite.seuil,50/180);
  assert.ok(Math.abs(d.ev-(d.equite*140-50))<1e-8);
  assert.ok(Math.abs(d.suite.ev-(d.suite.equite*180-50))<1e-8);
  assert.ok(d.equite>d.suite.equite);
});
test('aucune reconstruction si une mise, une position ou le pot manque',()=>{
  assert.equal(detecterBlindes({...s,pot:91},sieges),null);
  assert.equal(detecterBlindes(s,[{...sieges[0],engage:null},...sieges.slice(1)]),null);
  assert.equal(detecterBlindes(s,sieges.slice().reverse()),null);
});
test('un partage certain ne crée aucune variance de Monte-Carlo',()=>{
  const joueurs = [[lireCartes('2h 3s')],[lireCartes('4s 5h')]];
  const r = calculerEquite({joueurs,tableau:lireCartes('Ac Kc Qc Jc Tc'),iterations:100,methode:'monte-carlo'});
  assert.equal(r.joueurs[0].equite,0.5);
  assert.equal(r.joueurs[0].erreurType,0);
  assert.throws(()=>calculerEquite({joueurs,iterations:0,methode:'monte-carlo'}));
});
test('deux adversaires ne peuvent pas suivre avec le même combo unique',()=>{
  const r = analyserTapis({main:lireCartes('As Qs'),rangeAppel:[lireCartes('Kh Kc')],nbAdversaires:2,
    pot:3,tapisHero:12,tapisAdverse:12,iterations:500,graine:1});
  assert.equal(r.doubleAppel,0);
  assert.equal(r.probaTousSeCouchent,1-2/1225);
});
test('temps encadré par les images et refus des horodatages inversés',()=>{
  const chrono=chronometre();
  const voir=(t,tour)=>chrono('A',[{actif:true,action:tour?'?':'raise',tour}],t);
  voir(0,false);voir(200,true);voir(600,true);voir(1000,true);
  const x=voir(1200,false);
  assert.deepEqual(x.bornes[0],{min:800,max:1200});
  assert.equal(x.temps[0],1000);
  voir(1400,true);voir(1700,true);voir(1400,true);
  assert.equal(voir(1950,false).temps.length,0);
});
import { conseilTwister, situationTwister } from '../src/analyse/twister.js';
import { consigneAction } from '../src/analyse/ecran.js';
const tw={main:lireCartes('As Ah'),bb:20,pb:10,stack:500,position:'BTN',ligne:'ouvrir',duel:false};
test('Twister à trois puis duel, les blindes ne sont payées qu’une fois',()=>{
  const {s,d}=conseilTwister(tw);
  assert.equal(s.pot,30);
  assert.equal(s.aSuivre,20);
  assert.equal(d.action,'relance');
  const duel = {...tw,duel:true,position:'BB',ligne:'jamSB'};
  const x = conseilTwister(duel);
  assert.equal(x.s.pot,520);
  assert.equal(x.s.aSuivre,480);
  assert.equal(x.d.action,'suit');
  assert.equal(x.d.montant,480);
  assert.equal(conseilTwister({...duel,main:lireCartes('7h 2s')}).d.action,'couche');
  assert.equal(conseilTwister({...duel,main:lireCartes('7h 2s'),ligne:'limpSB'}).d.action,'parole');
});
test('Twister vérifie le siège, les mises, la rue et les cartes',()=>{
  assert.throws(()=>situationTwister({...tw,duel:true}));
  assert.throws(()=>situationTwister({...tw,position:'BB',ligne:'raiseBTN',total:25}));
  assert.throws(()=>situationTwister({...tw,tableau:lireCartes('As 2h 4c'),pot:50,prix:10,n:1}));
  const r=situationTwister({...tw,position:'SB',ligne:'raiseBTN',total:60});
  assert.equal(r.pot,90);
  assert.equal(r.aSuivre,50);
  assert.equal(r.relanceMin,100);
});
test('une décision serrée donne une action explicite et une option gratuite reste disponible',()=>{
  const limite = {action:'LIMITE',ev:3,equite:.38,equiteRequise:50/140};
  assert.equal(consigneAction(s,limite,{ev:-2}).titre,'Se coucher');
  assert.equal(consigneAction(s,limite,{ev:2}).titre,'Suivre 50');
  assert.equal(consigneAction({...s,aSuivre:0,actions:['check']},limite).titre,'Parole');
});
import { lireTwister } from '../web/twister-direct.js';
import { scoreObservations } from '../web/journal.js';

const zone={main:['Ah','As'],tableau:[],heroY:500,echelle:100};
const mots=(texte,boutons='Fold Call 20 Raise 40')=>[
  {t:texte,x:5,y:50,h:20},{t:boutons,x:20,y:650,h:20}
];
test('OCR Twister valide le prix, les positions et les blindes avant de conseiller',()=>{
  const s=lireTwister(zone,mots('Twister Blindes 10/20 Joueurs 3 Effectif 500 Pot 30 Hero BTN'));
  assert.equal(s.decisionTwister.action,'relance');
  assert.equal(s.contexteTwister.bb,20);
  assert.equal(s.aSuivre,20);
});
test('OCR suspendu sur doublons, mise tronquée, attente ou fin de main',()=>{
  for(const [t,b] of [['Pot 30 Pot 50'],['Pot 30',''],['Pot 30','Check Call 20'],['Pot 30','Fold Call 2.5'],
    ['Pot 30','Fold Call 1 200'],['Pot 10'],['Pot 30 flop'],['Pot 30 Main suivante'],['Pot 30 Joueurs 4']]){
    assert.throws(()=>lireTwister(zone,mots('Twister '+t,b)));
  }
  assert.throws(()=>lireTwister({...zone,main:['Ah','Ah']},mots('Twister Pot 30')));
});
test('statistiques de profil avec intervalle et médiane',()=>{
  const stats=scoreObservations([{action:'raise',ms:1000},{action:'fold',ms:2000}]);
  assert.equal(stats.score,50);
  assert.equal(stats.mediane,1500);
  assert.ok(stats.intervalle[0]<50 && stats.intervalle[1]>50);
  assert.equal(scoreObservations([]).score,null);
});
import { lireSieges } from '../web/twister-direct.js';
test('une action sans pseudo unique ne crée pas de faux profil',()=>{
  const geometry={centre:500,echelle:100,heroY:600};
  const action={x:150,y:240,w:60,h:20,t:'Relance'};
  const pseudo={x:150,y:170,w:52,h:20,t:'Alice'};
  assert.deepEqual(lireSieges(geometry,[pseudo,action]),[{pseudo:'Alice',action:'raise',actif:true}]);
  assert.deepEqual(lireSieges(geometry,[pseudo,action,{...pseudo,t:'Autre'}]),[]);
  assert.deepEqual(lireSieges(geometry,[action]),[]);
});
