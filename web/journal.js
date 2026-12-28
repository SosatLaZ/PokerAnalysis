import { $, el } from './ui.js';

const finir = tx=>new Promise((resolve,reject)=>{
  tx.oncomplete=resolve;
  tx.onabort=()=>reject(tx.error);
});
const lire = requete=>new Promise((resolve,reject)=>{
  requete.onsuccess=()=>resolve(requete.result);
  requete.onerror=()=>reject(requete.error);
});

async function ouvrir(ancienneCle) {
  const r=indexedDB.open('poker-journal',1);
  r.onupgradeneeded=()=>{
    r.result.createObjectStore('sessions',{keyPath:'debut'});
    const ev=r.result.createObjectStore('events',{autoIncrement:true});
    ev.createIndex('session','session');
    ev.createIndex('joueur',['format','nom']);
    ev.createIndex('format','format');
  };
  const db=await lire(r);
  const anciennes=JSON.parse(localStorage.getItem(ancienneCle)||'[]');
  if(anciennes.length){
    const tx=db.transaction(['sessions','events'],'readwrite');
    const sessions=tx.objectStore('sessions'), events=tx.objectStore('events');
    for(const s of anciennes){
      const req=sessions.get(s.debut);
      req.onsuccess=()=>{
        if(req.result)return;
        sessions.put({debut:s.debut,anciensRetires:s.anciensRetires||0});
        for(const e of s.evenements) events.add({session:s.debut,format:e.format,e});
      };
    }
    await finir(tx);
    localStorage.removeItem(ancienneCle);
  }
  return db;
}

export function scoreObservations(lignes) {
  const n=lignes.length;
  const agressions=lignes.filter(x=>['raise','bet','allin'].includes(x.action)).length;
  const temps=lignes.filter(x=>x.ms>0).map(x=>x.ms).sort((a,b)=>a-b);
  const p=n?agressions/n:0, z=1.96;
  const centre=(p+z*z/(2*n))/(1+z*z/n);
  const marge=z*Math.sqrt((p*(1-p)+z*z/(4*n))/n)/(1+z*z/n);
  return {n,agressions,score:n?Math.round(p*100):null,
    intervalle:n?[Math.round(100*(centre-marge)),Math.round(100*(centre+marge))]:null,
    mesures:temps.length,mediane:temps.length?(temps[Math.floor((temps.length-1)/2)]+temps[Math.floor(temps.length/2)])/2:null};
}

export function journal(cle) {
  const message=$('archive-info'), panneau=$('archive-joueur');
  const erreur=()=>{message.textContent='Écriture ou lecture impossible. Vérifie le stockage et exporte les données disponibles.';};
  const base=ouvrir(cle);
  base.catch(erreur);
  async function modifier(index,valeur,retirer=false){
    const db=await base, tx=db.transaction(['sessions','events'],'readwrite');
    const cur=tx.objectStore('events').index(index).openCursor(IDBKeyRange.only(valeur));
    cur.onsuccess=()=>{
      const c=cur.result;
      if(!c)return;
      if(retirer)c.delete();
      else if(c.value.nom){const v=c.value;delete v.nom;c.update(v);}
      c.continue();
    };
    if(retirer)tx.objectStore('sessions').delete(valeur);
    await finir(tx);
  }
  let requete=0;
  return {
    erreur,
    async liste(){
      const db=await base;
      return lire(db.transaction('sessions').objectStore('sessions').getAll());
    },
    async enregistrer(entete,evenement) {
      const db=await base, tx=db.transaction(['sessions','events'],'readwrite');
      const sessions=tx.objectStore('sessions');
      const req=sessions.get(entete.debut);
      req.onsuccess=()=>{
        sessions.put({...req.result,...entete});
        if(evenement) tx.objectStore('events').add({session:entete.debut,format:entete.format,e:evenement});
      };
      await finir(tx);
    },
    async ajouter(debut,e,nom){
      const db=await base, tx=db.transaction(['sessions','events'],'readwrite');
      tx.objectStore('sessions').put({debut,anciensRetires:0});
      tx.objectStore('events').add({session:debut,nom,format:e.format,e});
      await finir(tx);
    },
    async charger(debut){
      const db=await base;
      const valeurs=await lire(db.transaction('events').objectStore('events').index('session').getAll(debut));
      return valeurs.map(v=>v.e);
    },
    retirer:debut=>modifier('session',debut,true),
    oublier(format,nom){
      requete++;panneau.replaceChildren();
      modifier(nom?'joueur':'format',nom?[format,nom]:format).catch(erreur);
    },
    async consulter(format,nom){
      const id=++requete;
      try{
        const db=await base;
        const lignes=await lire(db.transaction('events').objectStore('events').index('joueur').getAll([format,nom]));
        if(id!==requete)return;
        const fermer=el('button',{class:'bouton-secondaire'},'Fermer');
        fermer.onclick=()=>panneau.replaceChildren();
        const actions={bet:'Mise',raise:'Relance',call:'Suit',check:'Parole',fold:'Se couche',allin:'Tapis'};
        const rues={0:'Préflop',3:'Flop',4:'Tournant',5:'Rivière'};
        const filtre=el('select',{'aria-label':'Rue du joueur'},el('option',{value:'toutes'},'Toutes les rues'),
          ...Object.entries(rues).map(([v,t])=>el('option',{value:v},t)));
        const zone=el('div',{});
        panneau.replaceChildren(el('div',{class:'v-enligne'},el('strong',{},nom+' · '+format),fermer),filtre,zone);
        function dessiner(page=0){
          const retenues=lignes.filter(v=>filtre.value==='toutes'||v.e.rue===+filtre.value).reverse();
          const r=scoreObservations(retenues.map(v=>v.e));
          if(!r.n){zone.textContent='Aucune action archivée avec ce pseudo sur cette rue.';return;}
          const prev=el('button',{class:'bouton-secondaire',disabled:page===0},'Plus récentes');
          const next=el('button',{class:'bouton-secondaire',disabled:(page+1)*20>=r.n},'Plus anciennes');
          prev.onclick=()=>dessiner(page-1);next.onclick=()=>dessiner(page+1);
          const sessions=new Set(retenues.map(x=>x.session)).size;
          zone.replaceChildren(el('p',{},r.n+' actions · '+sessions+(sessions===1?' session':' sessions')+' · '+r.mesures+' délais mesurés'),
            el('p',{},'Agression '+r.score+'/100 · '+r.agressions+' mises, relances ou tapis · Intervalle indicatif '+r.intervalle.join('–')+' %'),
            el('p',{class:'aide'},(r.n<20?'Peu de données. ':'')+'Actions visibles uniquement. Ce score ne mesure ni les bluffs ni le niveau du joueur.'+(r.mediane?' Délai médian '+(r.mediane/1000).toFixed(2)+' s.':'')),
            ...retenues.slice(page*20,page*20+20).map(({e})=>el('p',{class:'aide'},
              new Date(e.date).toLocaleString('fr-FR')+' · '+rues[e.rue]+' · '+actions[e.action]+
              (e.bornes?' · '+e.bornes.min+'–'+e.bornes.max+' ms':'')+(e.tableau?.length?' · '+e.tableau.join(' '):'')+
              (e.pot?' · Pot '+e.pot:'')+(e.origine?' · '+e.origine:''))),
            el('div',{class:'v-enligne'},prev,'Page '+(page+1),next));
        }
        filtre.onchange=()=>dessiner();dessiner();
      }catch{erreur();}
    },
  };
}
