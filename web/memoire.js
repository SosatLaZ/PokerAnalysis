import { $, el } from './ui.js';
import { observer, ajusterRange } from '../src/analyse/memoire.js';

const stockage = 'poker-profils-v1';

export function memoireLocale(bilan) {
  let cle = stockage, format = 'inconnu', id = 0, travail;
  const sortie = $('tendances');
  try {
    travail = new Worker(new URL('./apprentissage.js',import.meta.url), {type:'module'});
    travail.onmessage = ({data}) => {
      if (data.id !== id) return;
      sortie.replaceChildren(...data.resultats.map(r => el('p',{class:'aide'},r.nom+' · '+
        (r.n < 12 ? 'Apprentissage sur cette rue · '+r.n+'/12' :
          r.tendance+' '+Math.round(r.p*100)+' % · '+r.n+' observations'+
          (r.rythme ? ' de durée comparable' : '')+
          (r.essais ? ' · '+r.corrects+'/'+r.essais+' prévisions justes sur les actions passées' : '')))));
    };
  } catch { travail = null; }
  let base = new Map(), actifs = [];
  const liste = $('profils'), recherche = $('pseudo'), info = $('memoire-info');
  try {
    base = new Map(JSON.parse(localStorage.getItem(cle) || '[]'));
  } catch { info.textContent = 'Mémoire locale indisponible.'; }

  function enregistrer() {
    try { localStorage.setItem(cle, JSON.stringify([...base])); }
    catch { info.textContent = 'Enregistrement impossible. Mémoire temporaire uniquement.'; }
  }

  function afficher() {
    $('nb-profils').textContent = base.size;
    const filtre = recherche.value.toLowerCase();
    const joueurs = [...base.values()].filter(p => p.nom.toLowerCase().includes(filtre))
      .sort((a, b) => Number(actifs.includes(b.nom)) - Number(actifs.includes(a.nom)) || b.mains - a.mains);
    liste.replaceChildren(...joueurs.slice(0, 50).map(p => {
      const { fold = 0, call = 0, raise = 0, bet = 0, check = 0, allin = 0 } = p.gestes;
      const oublier = el('button', { class: 'bouton-secondaire' }, 'Oublier');
      oublier.onclick = () => { bilan.archive.oublier(format,p.nom); base.delete(p.nom); id++; sortie.replaceChildren(); enregistrer(); afficher(); };
      const historique=el('button',{class:'bouton-secondaire'},'Historique et scores');
      historique.onclick=()=>bilan.archive.consulter(format,p.nom);
      const temps = (p.historique || []).filter(h=>h.ms).map(h=>h.ms).sort((a,b)=>a-b);
      return el('div', { class: 'profil' },
        el('div', {}, el('strong', {}, (actifs.includes(p.nom) ? '● ' : '') + p.nom),
          el('p', { class: 'aide' }, p.mains + (p.mains === 1 ? ' main vue' : ' mains vues') + ' · Folds ' + fold + ' · Calls ' + call +
            ' · Checks ' + check + ' · Mises ' + bet + ' · Relances ' + raise + ' · Tapis ' + allin),
          temps.length ? el('p',{class:'aide'},temps.length+' tours chronométrés · Médiane '+(temps[Math.floor(temps.length/2)]/1000).toFixed(1)+' s') : null), historique, oublier);
    }));
  }
  recherche.oninput = afficher;
  $('oublier-tout').onclick = () => {
    if (confirm('Effacer tous les profils du format affiché ?')) {
      id++; sortie.replaceChildren();
      bilan.archive.oublier(format);
      base.clear();
      enregistrer();
      afficher();
    }
  };
  afficher();
  return {
    choisir(v) {
      if (format === v) return;
      format = v;
      cle = stockage + (v === 'inconnu' ? '' : '-' + v);
      base = new Map();
      try { base = new Map(JSON.parse(localStorage.getItem(cle) || '[]')); } catch {}
      actifs = []; id++; sortie.replaceChildren(); afficher();
    },
    actualiser(x, sieges, identifies = true) {
      const noter = (nom,geste,identite=nom)=>bilan.noter({type:'adversaire',format,...geste,
        main:x.main,tableau:x.tableau,pot:x.pot,origine:x.origine||'IA'},nom,identite);
      // Une identification tardive enrichit le profil sans doubler les
      // événements du rapport. Les sièges anonymes restent en mémoire vive.
      if (sieges) x.joueurs.forEach((j,i)=>{
        const cle='Siège '+(i+1);
        const main=x.numero+'-'+x.main.join('');
        const p=sieges.get(cle);
        const rue=x.tableau.length;
        if (j.action==='?' || (p?.main===main && (p.action==='fold' || (p.rue===rue && p.action===j.action)))) return;
        sieges.set(cle,{main,rue,action:j.action});
        noter(cle,{rue,action:j.action,ms:j.ms??null,bornes:j.bornes,
          classe:j.action==='fold'?0:['check','call'].includes(j.action)?1:2},
          identifies?j.pseudo.trim().normalize():null);
      });
      actifs = x && identifies ? observer(base, x, sieges ? undefined : noter) : [];
      id++;
      if (actifs.length && travail) {
        const joueurs = actifs.map(nom=>({nom,historique:base.get(nom).historique || [],
          delai:x.joueurs.find(j=>j.pseudo===nom)?.delai || 0}));
        travail.postMessage({id,joueurs,rue:x.tableau.length});
      } else sortie.replaceChildren();
      if (identifies && x && x.joueurs?.length) enregistrer();
      afficher();
    },
    ranges(s, range) {
      if (!$('adapter').checked || actifs.length !== s.adversaires) return [];
      return actifs.map(nom => [nom, ajusterRange(range, base.get(nom))]);
    },
  };
}
