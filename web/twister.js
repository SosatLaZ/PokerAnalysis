import { $, el, cartesEnLigne } from './ui.js';
import { RANGS, SYMBOLES, lireCartes, nomCarte } from '../src/moteur/cartes.js';
import { conseilTwister } from '../src/analyse/twister.js';
import { pct } from '../src/moteur/format.js';

export function brancherTwister(){
  const vue=$('vue-twister'), menu=$('tw-ligne'), position=$('tw-pos'), format=$('tw-type');
  const sortie=$('tw-sortie'), main=$('tw-main'), table=$('tw-table'), paquet=$('tw-cartes');
  const nombre = id=>$(id).valueAsNumber;
  const duel = ()=>format.value==='2';
  let attente;
  function propositions(){
    position.options[0].disabled=duel();
    if(duel() && position.value==='BTN') position.value='SB';
    const options=[];
    if(position.value!=='BB') options.push(['ouvrir',position.value==='BTN'?'Je parle en premier':'Personne n’a ouvert']);
    const sources = position.value==='BTN'?[]:position.value==='SB'?(duel()?[]:['BTN']):duel()?['SB']:['SB','BTN'];
    for(const source of sources) {
      const t=source==='BTN'?'Bouton':'Petite blinde';
      options.push(['limp'+source,t+' complète'],['raise'+source,t+' relance'],['jam'+source,t+' fait tapis']);
    }
    menu.replaceChildren(...options.map(([value,t])=>el('option',{value},t)));
    if(duel()) $('tw-n').value='1';
  }
  function montrer(){
    const apres=table.value.trim()!=='';
    $('tw-avant').hidden=apres;
    $('tw-apres').hidden=!apres;
    $('tw-total').parentElement.hidden=!menu.value.startsWith('raise');
    $('tw-n').parentElement.hidden=duel();
    $('tw-profondeur').textContent=apres?'Tapis effectif en début de rue':'Tapis effectif avant blindes';
    $('tw-ordre').textContent=!apres && position.value==='BB'&&!duel()?'À trois, le joueur non indiqué a passé.':'Première décision de la rue, sans ante ni pot annexe.';
    const a=main.value.trim(), b=table.value.trim();
    let cartes=[],board=[];
    try {
      cartes=lireCartes(a); board=lireCartes(b);
      if(cartes.length!==2) throw Error('Choisis tes deux cartes.');
      const {s,d}=conseilTwister({main:cartes,tableau:board,duel:duel(),position:position.value,
        pb:nombre('tw-pb'),bb:nombre('tw-bb'),stack:nombre('tw-stack'),ligne:menu.value,
        total:nombre('tw-total'),prix:nombre('tw-prix'),pot:nombre('tw-pot'),n:+$('tw-n').value,style:$('tw-style').value});
      const ton=d.action==='couche'?'mauvais':d.action==='tapis'?'limite':'bon';
      sortie.replaceChildren(
        el('span',{class:'v-label'},(duel()?'Duel':'Trois joueurs')+' · '+s.position+' · '+(nombre('tw-stack')/s.grosseBlinde).toFixed(1)+' BB'),
        el('h2',{class:'mot '+ton},d.action==='parole'?'Parole':d.titre),
        el('div',{class:'v-cartes'},cartesEnLigne(cartes),board.length?cartesEnLigne(board):null),
        el('div',{class:'v-enligne'},...['Pot '+s.pot,'À suivre '+s.aSuivre,'Derrière '+s.tapis].map(t=>el('span',{},t))),
        el('p',{class:'aide'},d.action==='tapis'?'Tapis effectif, total engagé sur cette rue.':d.action==='relance'?'Montant total à atteindre, mise déjà posée comprise.':d.action==='suit'?'Montant à ajouter au pot.':''),
        el('ul',{class:'raisons'},d.raisons.map(t=>el('li',{},t))),
        d.equiteRequise!=null?el('span',{class:'aide'},'Équité nécessaire '+pct(d.equiteRequise)):'');
    } catch(e) {sortie.replaceChildren(el('strong',{},e.message));}
    for(const b of paquet.children) b.setAttribute('aria-pressed',String([...cartes,...board].includes(+b.value)));
  }
  for(const famille of [3,2,1,0]) for(let rang=12;rang>=0;rang--){
    const c=rang*4+famille;
    const bouton=el('button',{type:'button',value:c,class:'tw-c'+famille},(rang===8?'10':RANGS[rang])+SYMBOLES[famille]);
    bouton.onclick=()=>{
      try {
        const a=lireCartes(main.value), b=lireCartes(table.value);
        if(a.includes(c)) a.splice(a.indexOf(c),1);
        else if(b.includes(c)) b.splice(b.indexOf(c),1);
        else if(a.length<2) a.push(c);
        else if(b.length<5) b.push(c);
        main.value=a.map(nomCarte).join(' ');
        table.value=b.map(nomCarte).join(' ');
        montrer();
      } catch(e){sortie.textContent=e.message;}
    };
    paquet.append(bouton);
  }
  vue.oninput=e=>{
    if([format,position].includes(e.target))propositions();
    sortie.textContent='Calcul…';
    clearTimeout(attente);
    attente=setTimeout(montrer,70);
  };
  $('tw-reset').onclick=()=>{
    main.value=table.value='';
    menu.selectedIndex=0;
    $('tw-prix').value='0';
    $('tw-pot').value='';
    montrer();
  };
  propositions();montrer();
}
