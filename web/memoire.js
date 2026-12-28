import { $, el } from './ui.js';
import { observer, ajusterRange } from '../src/analyse/memoire.js';

const cle = 'poker-profils-v1';

export function memoireLocale() {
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
      oublier.onclick = () => { base.delete(p.nom); enregistrer(); afficher(); };
      return el('div', { class: 'profil' },
        el('div', {}, el('strong', {}, (actifs.includes(p.nom) ? '● ' : '') + p.nom),
          el('p', { class: 'aide' }, p.mains + (p.mains === 1 ? ' main vue' : ' mains vues') + ' · Folds ' + fold + ' · Calls ' + call +
            ' · Checks ' + check + ' · Mises ' + bet + ' · Relances ' + raise + ' · Tapis ' + allin)), oublier);
    }));
  }
  recherche.oninput = afficher;
  $('oublier-tout').onclick = () => {
    if (confirm('Effacer tous les profils observés à l’écran ?')) {
      base.clear();
      enregistrer();
      afficher();
    }
  };
  afficher();
  return {
    actualiser(x) {
      actifs = x ? observer(base, x) : [];
      if (x && x.joueurs?.length) enregistrer();
      afficher();
    },
    ranges(s, range) {
      if (!$('adapter').checked || actifs.length !== s.adversaires) return [];
      return actifs.map(nom => [nom, ajusterRange(range, base.get(nom))]);
    },
  };
}
