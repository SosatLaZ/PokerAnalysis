import { deciderBot } from '../strategie/bot.js';
import { profil } from '../strategie/profils.js';
import { verifierSansDoublon } from '../moteur/cartes.js';
import { pct } from '../moteur/format.js';
import { calculerEquite } from '../moteur/equite.js';
import { rangePreflop } from '../strategie/ranges-adverses.js';

// Montants en jetons, sans ante. Un tapis effectif commun limite le modèle
// aux pots sans mise annexe. Un seul agresseur avant notre première action.
export function situationTwister({main,tableau=[],duel,position,bb,pb,stack,ligne,total,pot,prix,n,style='solide'}) {
  if (main.length !== 2 || ![0,3,4,5].includes(tableau.length)) throw Error('Complète les cartes de cette rue.');
  verifierSansDoublon([...main,...tableau]);
  if (![bb,pb,stack].every(x=>Number.isSafeInteger(x)&&x>0) || pb>=bb)
    throw Error('Vérifie les deux blindes et le tapis effectif.');
  if (!['BTN','SB','BB'].includes(position) || (duel && position==='BTN')) throw Error('En duel, le bouton est la petite blinde.');
  const joueur = (pos,mise,actionPreflop)=>({nom:pos,position:pos,mise,tapis:stack-mise,profil:style,actionPreflop});
  const base = {main,tableau,position,grosseBlinde:bb};
  if (tableau.length) {
    if (!Number.isSafeInteger(pot)||!Number.isSafeInteger(prix)||pot<=prix||prix<0||prix>stack||![1,2].includes(n)||(duel&&n!==1))
      throw Error('Vérifie le pot, la mise à suivre et le nombre d’adversaires.');
    const adversaires = (duel?['SB','BB']:['SB','BB','BTN']).filter(p=>p!==position).slice(0,n).map((pos,i)=>{
      const mise = i===0 ? prix : 0;
      const j = joueur(pos,mise,'suivi');
      if (mise) j.actionsPostflop=[{rue:({3:'flop',4:'turn',5:'river'})[tableau.length],type:mise===stack?'tapis':'mise'}];
      return j;
    });
    return {...base,pot,aSuivre:prix,dejaMise:0,miseActuelle:prix,tapis:stack,relanceMin:Math.max(bb,prix*2),
      peutRelancer:prix<stack,adversaires};
  }
  if (stack<=bb) throw Error('Le tapis effectif doit dépasser la grosse blinde.');
  const dejaMise = {BTN:0,SB:pb,BB:bb}[position];
  const ouverture = ligne==='ouvrir';
  if (ouverture && position==='BB') throw Error('Précise qui a complété ou relancé.');
  if (!ouverture && position==='BTN') throw Error('Le bouton parle en premier à trois.');
  const adversaires = [];
  let milieu = bb+pb, plusHaute = bb, agresseur = null;
  if (ouverture) {
    if (position==='BTN') adversaires.push(joueur('SB',pb));
    adversaires.push(joueur('BB',bb));
  } else {
    const source = ligne.endsWith('BTN')?'BTN':'SB';
    if ((duel && source==='BTN') || position===source || !/^(limp|raise|jam)(BTN|SB)$/.test(ligne))
      throw Error('Position incompatible avec cette action.');
    const limp = ligne.startsWith('limp');
    plusHaute = limp?bb:ligne.startsWith('jam')?stack:total;
    if (!Number.isSafeInteger(plusHaute) || plusHaute>stack || (!limp && plusHaute<2*bb && plusHaute!==stack))
      throw Error('Indique le total de la relance entre deux blindes et le tapis effectif, ou choisis tapis.');
    if (!limp) agresseur = source;
    milieu += plusHaute-(source==='SB'?pb:0);
    adversaires.push(joueur(source,plusHaute,limp?'limp':plusHaute===stack?'tapis':'ouverture'));
    if (position==='SB') adversaires.push(joueur('BB',bb));
  }
  return {...base,adversaires,pot:milieu,tapis:stack-dejaMise,dejaMise,miseActuelle:plusHaute,
    aSuivre:plusHaute-dejaMise,relanceMin:plusHaute+Math.max(bb,plusHaute-bb),peutRelancer:plusHaute<stack,
    nbRelancesPreflop:agresseur?1:0,agresseurPreflop:agresseur,
    joueursDerriere:position==='BTN'?2:position==='SB'?1:0};
}

export function conseilTwister(params) {
  const s = situationTwister(params);
  const solide = {...profil('solide'),troisMiseBluff:0,frequenceCbet:0,frequenceBluff:0,frequenceSemiBluff:0};
  if (params.duel) solide.ouverture = {...solide.ouverture,SB:60};
  let d = deciderBot(s,solide,{iterations:15000});
  if (!s.tableau.length && s.position==='SB' && s.nbRelancesPreflop && s.adversaires.length===2 && d.action!=='relance') {
    const [bouton,bb] = s.adversaires;
    const r = rangePreflop(bouton.actionPreflop,{position:'BTN',profil:bouton.profil,bbEffectives:params.stack/params.bb},s.main);
    const defense = rangePreflop(bouton.tapis===0?'appel-tapis':'suivi',{position:'BB',profil:bb.profil,bbEffectives:params.stack/params.bb},s.main);
    const cas = [false,true].map(suit=>{
      const eq = calculerEquite({joueurs:[[s.main],r,...(suit?[defense]:[])],iterations:18000,graine:79,limiteExacte:20000}).joueurs[0];
      const final = s.pot+s.aSuivre+(suit?bouton.mise-bb.mise:0);
      return {eq:eq.equite,seuil:s.aSuivre/final,marge:1.96*eq.erreurType};
    });
    const payer = cas.every(c=>c.eq-c.marge>c.seuil);
    d = {action:payer?'suit':'couche',titre:payer?'Suivre '+s.aSuivre:'Se coucher',montant:payer?s.aSuivre:0,
      raisons:[...cas.map((c,i)=>(i?'Si la grosse blinde suit':'Si la grosse blinde passe')+', équité '+pct(c.eq)+' pour un seuil de '+pct(c.seuil)+'.'),
        'Choix prudent entre suivre et passer. Le call doit rester rentable dans les deux cas, marge de simulation comprise.']};
  }
  return {s,d};
}
