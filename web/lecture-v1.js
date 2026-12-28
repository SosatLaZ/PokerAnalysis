import { el, cartesEnLigne } from './ui.js';
import { pct, signe } from '../src/moteur/format.js';
import { nomCarte } from '../src/moteur/cartes.js';

const bloc = (classe,...enfants) => el('div',{class:classe},...enfants);
const texte = (classe,t) => el('span',{class:classe},t);
const jetons = x => signe(Math.round(x*10)/10);
const info = (nom,valeur) => bloc('v-stat',texte('v-label',nom),el('strong',{},valeur));
function piste(v,seuil) {
  return bloc('v-piste',el('i',{style:'width:'+Math.min(100,v*100)+'%'}),
    seuil ? el('b',{style:'left:'+Math.min(100,seuil*100)+'%'}) : null);
}
function ligne(nom,v,seuil,ev) {
  return bloc('v-ligne',texte('',nom),piste(v,seuil),texte('v-mono',pct(v)),
    ev == null ? null : texte(ev<0?'v-perte':'v-gain',jetons(ev)));
}
function variantes(s,d,libelle) {
  const lignes = [d.variantes[0],{...d,range:libelle},d.variantes[1]];
  return bloc('v-box',bloc('v-enligne',texte('v-label','Sensibilité aux mains adverses'),texte('aide',s.aSuivre?'Équité  /  EV':'Équité')),
    ...lignes.map(v=>ligne(v.range,v.equite,d.equiteRequise,s.aSuivre?v.ev:null)));
}
function tester(s,d) {
  const suite = d.suite;
  const racine = el('details',{},el('summary',{},'Simuler les réponses de la grosse blinde'));
  const resultat = el('p',{class:'v-simulation'});
  function curseur(titre) {
    const c = el('input',{type:'range',min:0,max:100,value:0,step:5});
    const v = el('output',{});
    racine.append(el('label',{class:'champ'},bloc('v-enligne',titre,v),c));
    c.oninput = () => { v.textContent = c.value+' %'; calcul(); };
    return c;
  }
  const relance = curseur('Elle surrelance et je passe');
  const suit = curseur('Sinon, elle suit');
  function calcul() {
    const r = +relance.value/100, q = +suit.value/100;
    const ev = (1-r)*((1-q)*d.ev+q*suite.ev)-r*s.aSuivre;
    resultat.textContent = (ev>0?'Suivre '+s.aSuivre:'Se coucher')+' dans cette simulation · EV du call '+jetons(ev)+' '+s.unite;
  }
  relance.oninput(); suit.oninput();
  racine.append(resultat,texte('aide','Hypothèses manuelles. Aucun autre pari après le flop dans ce calcul.'));
  return racine;
}

export function tableauDecision(s,d,libelle,date,bouton,demanderIA) {
  const suite = d.suite;
  const {titre,raison:conseil,action,fragile} = d.consigne;
  const ton = action==='SE_COUCHER' ? 'mauvais' : 'bon';
  const rue = ['Préflop','Flop','Tournant','Rivière'];
  const etapes = bloc('v-etapes',...rue.map((t,i)=>texte(i===rue.indexOf(s.rue)?'ici':i<rue.indexOf(s.rue)?'passe':'',t)));
  const jeu = bloc('v-cartes',cartesEnLigne(s.main),bloc('v-board',cartesEnLigne(s.tableau),
    ...Array.from({length:5-s.tableau.length},()=>el('i',{}))));
  const cadran = el('div',{class:'v-cadran',style:'--part:'+d.equite*360+'deg'},
    bloc('v-centre',el('strong',{},pct(d.equite)),texte('v-label',suite?'Si GB passe':'Équité')));
  const hero = bloc('v-hero',bloc('v-gauche',texte('v-label',(date?'Action conseillée':'Exemple simulé')+(fragile?' · Décision serrée':'')),
    el('h2',{class:'mot '+ton},titre),texte('v-explication',conseil),jeu),cadran);
  const stats = bloc('v-stats',info('Pot',s.pot+' '+s.unite),info('À suivre',s.aSuivre+' '+s.unite),
    info('En lice',s.nombreIncertain?'1 ou 2 adv.':s.adversaires+' adv.'),info(suite?'EV si GB passe':s.aSuivre?'Seuil':'Victoire',suite?jetons(d.ev):pct(s.aSuivre?d.equiteRequise:d.victoire)),
    info(suite?'EV si GB suit':s.aSuivre?'EV du call':'Partage',suite?jetons(suite.ev):s.aSuivre?jetons(d.ev):pct(d.egalite)));
  const branches = suite ? bloc('v-box',
    texte('v-label','Petite blinde '+suite.petite+'  /  Grosse blinde '+suite.grosse+'  /  Relance à '+suite.relance),
    ...[[d,0,'Elle passe'],[suite,suite.complement,'Elle suit']].map(([v,plus,lib])=>
      bloc('v-branche',el('b',{},lib),texte('','Pot '+(s.pot+s.aSuivre+plus)),
        texte('','Équité '+pct(v.equite)),texte('','Seuil '+pct(v.seuil??v.equiteRequise)),
        texte(v.ev<0?'v-perte':'v-gain','EV '+jetons(v.ev)))),
    tester(s,d)) : null;
  const analyse = el('details',{},el('summary',{},'Pourquoi ce choix ?'),
    el('ul',{class:'raisons'},d.raisons.map(t=>el('li',{},t))),
    texte('aide',d.erreur ? d.tirages.toLocaleString('fr-FR')+' tirages · ±'+pct(d.erreur)+' hors erreur de lecture et hypothèses de jeu.' :
      d.methode==='exacte'?'Énumération exacte pour ces ranges.':'Simulation sans variation mesurée.'),bouton);
  const chances = el('details',{},el('summary',{},'Combinaisons à l’abattage'),
    ...d.repartition.filter(x=>x.frequence>0).reverse().map(x=>ligne(x.categorie,x.frequence,0,null)),
    texte('aide','Fréquence de ta main finale, même si elle perd.'));
  const demander = el('button',{class:'bouton-secondaire'},'Demander un second avis');
  const reponse = el('p',{class:'aide'},'Ollama choisit les points à vérifier. Le moteur local fournit les chiffres. Aucune image ni pseudo envoyé.');
  demander.onclick = async () => {
    demander.disabled = true;
    reponse.textContent = 'Contre-analyse en cours…';
    try {
      reponse.textContent = await demanderIA({main:s.main.map(nomCarte),tableau:s.tableau.map(nomCarte),
        pot:s.pot,prix:s.aSuivre,adversaires:s.adversaires,equite:d.equite,seuil:d.equiteRequise,
        scenario:suite?'si la grosse blinde passe':'pot constant',siElleSuit:suite,variantes:d.variantes});
    } catch { reponse.textContent = 'Avis indisponible. Vérifie Ollama dans les réglages.'; }
    finally { demander.disabled=false; }
  };
  return [etapes,hero,stats,branches,variantes(s,d,libelle),analyse,chances,
    bloc('v-ia',bloc('v-enligne',texte('v-label','Avis IA · expérimental'),demander),reponse)].filter(Boolean);
}
