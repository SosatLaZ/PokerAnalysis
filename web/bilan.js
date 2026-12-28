import { $, el } from './ui.js';
import { journal } from './journal.js';

const cle = 'poker-bilans-v1';
export function resume(session) {
  const decisions = session.evenements.filter(e=>e.type === 'conseil');
  const mesures = session.evenements.filter(e=>e.type === 'adversaire' && e.ms);
  const delais = mesures.map(e=>e.ms).sort((a,b)=>a-b);
  const parRue = {}, adversaires = {};
  for (const e of session.evenements.filter(e=>e.type === 'adversaire' && e.joueur)) {
    const stats = adversaires[e.joueur] ??= { actions:{}, observations:0, agressions:0, tempsMs:[] };
    stats.observations++;
    stats.actions[e.action] = (stats.actions[e.action] || 0) + 1;
    if (e.classe === 2) stats.agressions++;
    if (e.ms) stats.tempsMs.push(e.ms);
  }
  for (const e of decisions) parRue[e.rue] = (parRue[e.rue] || 0) + 1;
  return { decisions:decisions.length, parRue, adversaires,
    sensibles:decisions.filter(e=>e.variantes.some(v=>v.action !== e.conseil)).length,
    finales:session.evenements.filter(e=>e.type === 'fin').length,
    tempsMesures:delais.length, medianeMs:delais.length ? delais[Math.floor(delais.length/2)] : null };
}

export function bilans() {
  let liste = [], actuel, precedent, noms, erreur = '';
  const menu = $('sessions-vision'), zone = $('bilan-vision');
  const exporter = $('export-vision'), supprimer = $('effacer-vision');
  const archive = journal(cle);
  const selection = () => liste.find(s=>s.debut === menu.value);
  function afficher() {
    const s = selection();
    exporter.disabled = supprimer.disabled = !s;
    zone.replaceChildren();
    if (!s) { zone.textContent = 'Le bilan commence au premier événement reconnu.'; return; }
    if (!s.evenements) {zone.textContent='Chargement…';return;}
    if (s.apercu) zone.append(el('p',{class:'aide'},'Aperçu récent. L’export contient toute la session.'));
    const r = resume(s);
    zone.append(el('p', {}, r.decisions+' décisions · '+r.finales+' fins de main · '+r.sensibles+' choix sensibles à la range'),
      el('p',{class:'aide'}, Object.entries(r.parRue).map(([k,v])=>k+' '+v).join(' · ')),
      el('p',{class:'aide'}, erreur || (r.tempsMesures ? r.tempsMesures+' délais mesurés · Médiane '+(r.medianeMs/1000).toFixed(1)+' s' : 'Pas encore de tour adverse chronométré en entier.')));
    for (const [joueur,v] of Object.entries(r.adversaires))
      zone.append(el('p',{class:'aide'},joueur+' · '+v.agressions+' mises ou relances sur '+v.observations+' actions observées · '+v.tempsMs.length+' délais'));
    for (const e of s.evenements.filter(e=>e.type==='conseil').slice(-12).reverse())
      zone.append(el('details',{},el('summary',{},e.rue+' · '+e.main.join(' ')+' · '+e.titre+' · Équité '+(100*e.equite).toFixed(1)+' %'),
        el('p',{class:'aide'},e.format+' · '+(e.tableau.join(' ') || 'Préflop')+' · Pot '+e.pot+' · À suivre '+e.aSuivre+' · '+(e.adversaires??'1 ou 2')+' adv.'),
        el('ul',{class:'raisons'},e.raisons.map(t=>el('li',{},t)))));
  }
  function menus() {
    menu.replaceChildren(...liste.map(s=>el('option',{value:s.debut},new Date(s.debut).toLocaleString('fr-FR'))));
    afficher();
  }
  menu.onchange = async () => {
    const s = selection();
    afficher();
    if (!s || s===actuel || s.evenements && !s.apercu) return;
    try {
      const historique=await archive.charger(s.debut);
      if(s!==selection())return;
      s.evenements=historique;s.apercu=false;afficher();
      for (const autre of liste) if(autre!==s && autre!==actuel) delete autre.evenements;
    } catch {archive.erreur();}
  };
  supprimer.onclick = async () => {
    const s = selection();
    if (!s || !confirm('Supprimer ce bilan local ?')) return;
    if (s === actuel) actuel = null;
    liste = liste.filter(x=>x!==s);
    try {await archive.retirer(s.debut);} catch {archive.erreur();}
    menus(); menu.onchange();
  };
  exporter.onclick = async () => {
    const choix = selection();
    if (!choix) return;
    const s={...choix};
    if (!s.evenements || s.apercu) {
      try {s.evenements=await archive.charger(s.debut);} catch {archive.erreur();return;}
    }
    delete s.apercu;
    const rapport = { version:1, description:'Hold’em NL. Cartes cdhs = trèfle carreau cœur pique. Équité et seuil en fractions, EV relative au fold. Actions adverses partielles. Aucun gain personnel déduit.', ...s, resume:resume(s) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(rapport,null,2)],{type:'application/json'}));
    el('a',{href:url,download:'poker-'+s.debut.replace(/:/g,'-')+'.json'}).click();
    setTimeout(()=>URL.revokeObjectURL(url),5000);
  };
  menus();
  archive.liste().then(anciennes=>{
    liste.push(...anciennes.reverse().filter(x=>!liste.some(a=>a.debut===x.debut)));
    menus(); menu.onchange();
  }).catch(archive.erreur);
  return {
    archive,
    commencer(){ actuel = null; precedent = null; noms = new Map(); },
    noter(e, nom, identite) {
      if (!noms) return;
      if (nom) {
        if (!noms.has(nom)) noms.set(nom,'J'+(noms.size+1));
        e.joueur = noms.get(nom);
      }
      const signature = JSON.stringify([e.type,e.main,e.tableau,e.pot,e.aSuivre,e.format,e.adversaires,e.ranges,e.rake,e.tapisBB]);
      if (e.type !== 'adversaire') {
        if (signature === precedent) return;
        precedent = signature;
      }
      if (!actuel) {
        actuel = {debut:new Date().toISOString(), evenements:[], anciensRetires:0};
        liste.unshift(actuel);
        menus();
      }
      const evenement={date:new Date().toISOString(),...e};
      actuel.evenements.push(evenement);
      archive.ajouter(actuel.debut,evenement,identite).catch(archive.erreur);
      if (actuel.evenements.length>500) { actuel.evenements.shift(); actuel.apercu=true; }
      if (selection() === actuel) afficher();
    },
  };
}
