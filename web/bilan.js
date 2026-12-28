import { $, el } from './ui.js';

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
  try { liste = JSON.parse(localStorage.getItem(cle) || '[]'); }
  catch { erreur = 'Stockage indisponible.'; }
  const selection = () => liste.find(s=>s.debut === menu.value);
  function afficher() {
    const s = selection();
    exporter.disabled = supprimer.disabled = !s;
    zone.replaceChildren();
    if (!s) { zone.textContent = 'Le bilan commence au premier événement reconnu.'; return; }
    const r = resume(s);
    zone.append(el('p', {}, r.decisions+' décisions · '+r.finales+' fins de main · '+r.sensibles+' choix sensibles à la range'),
      el('p',{class:'aide'}, Object.entries(r.parRue).map(([k,v])=>k+' '+v).join(' · ')),
      el('p',{class:'aide'}, erreur || (r.tempsMesures ? r.tempsMesures+' délais mesurés · Médiane '+(r.medianeMs/1000).toFixed(1)+' s' : 'Pas encore de tour adverse chronométré en entier.')));
    for (const [joueur,v] of Object.entries(r.adversaires))
      zone.append(el('p',{class:'aide'},joueur+' · '+v.agressions+' mises ou relances sur '+v.observations+' actions observées · '+v.tempsMs.length+' délais'));
    for (const e of s.evenements.filter(e=>e.type==='conseil').slice(-12).reverse())
      zone.append(el('details',{},el('summary',{},e.rue+' · '+e.main.join(' ')+' · '+e.titre+' · Équité '+(100*e.equite).toFixed(1)+' %'),
        el('p',{class:'aide'},e.format+' · '+(e.tableau.join(' ') || 'Préflop')+' · Pot '+e.pot+' · À suivre '+e.aSuivre+' · '+e.adversaires+' adv.'),
        el('ul',{class:'raisons'},e.raisons.map(t=>el('li',{},t)))));
  }
  function sauver() {
    try { localStorage.setItem(cle, JSON.stringify(liste)); }
    catch { erreur = 'Stockage plein ou indisponible. Exporte la session avant de fermer.'; }
  }
  function menus() {
    menu.replaceChildren(...liste.map(s=>el('option',{value:s.debut},new Date(s.debut).toLocaleString('fr-FR'))));
    afficher();
  }
  menu.onchange = afficher;
  supprimer.onclick = () => {
    const s = selection();
    if (!s || !confirm('Supprimer ce bilan local ?')) return;
    if (s === actuel) actuel = null;
    liste = liste.filter(x=>x!==s);
    sauver(); menus();
  };
  exporter.onclick = () => {
    const s = selection();
    if (!s) return;
    const rapport = { version:1, description:'Hold’em NL. Cartes cdhs = trèfle carreau cœur pique. Équité et seuil en fractions, EV relative au fold. Actions adverses partielles. Aucun gain personnel déduit.', ...s, resume:resume(s) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(rapport,null,2)],{type:'application/json'}));
    el('a',{href:url,download:'poker-'+s.debut.replace(/:/g,'-')+'.json'}).click();
    setTimeout(()=>URL.revokeObjectURL(url),5000);
  };
  menus();
  return {
    commencer(){ actuel = null; precedent = null; noms = new Map(); },
    noter(e, nom) {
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
        liste.unshift(actuel); liste.length = Math.min(30,liste.length);
        menus();
      }
      actuel.evenements.push({date:new Date().toISOString(),...e});
      if (actuel.evenements.length>500) { actuel.evenements.shift(); actuel.anciensRetires++; }
      sauver();
      if (selection() === actuel) afficher();
    },
  };
}
