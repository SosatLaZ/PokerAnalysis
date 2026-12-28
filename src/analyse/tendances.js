 // Chronométrage conservateur. Un tour déjà en cours à la première
 // image, une coupure ou un changement de rue invalident la mesure.
export function chronometre() {
  let precedent, debut;
  return (cle, sieges, t) => {
    const tours = sieges.flatMap((s, i) => s.tour && s.actif ? [i] : []);
    const tour = tours.length === 1 ? tours[0] : -1;
    const temps = [];
    if (!precedent || precedent.cle !== cle || t - precedent.t > 850 || tours.length > 1) {
      debut = null;
    } else if (tour !== precedent.tour) {
      const i = precedent.tour;
      if (debut !== null && i >= 0 && t - debut >= 350 && t - debut <= 90000 &&
          sieges[i].action !== '?' && sieges[i].action !== precedent.actions[i])
        temps[i] = Math.round(t - debut);
      debut = tour < 0 ? null : t;
    }
    precedent = tours.length > 1 ? null : { cle, t, tour, actions:sieges.map(s=>s.action) };
    return {temps, tour, delai:debut == null ? 0 : t - debut};
  };
}

// Fréquences conditionnelles régularisées. Le score est calculé avant
// d'intégrer chaque action afin de ne pas apprendre la cible à l'avance.
const classes = ['retrait', 'parole ou suivi', 'mise ou relance'];
function distribution(lignes, rue, delai) {
  const contexte = lignes.filter(x => x.rue === rue);
  const groupe = delai ? contexte.filter(x => x.ms >= delai) : contexte;
  const retenus = groupe.length >= 12 ? groupe : contexte;
  const scores = [1,1,1];
  for (const x of retenus) scores[x.classe]++;
  return { n:retenus.length, rythme:delai > 0 && groupe.length >= 12,
    proba:scores.map(x=>x/(retenus.length+3)) };
}

export function entrainer(lignes, rue, delai = 0) {
  const passe = [];
  let essais = 0, corrects = 0;
  for (const x of lignes) {
    if (x.rue === rue) {
      const { n, proba } = distribution(passe, rue, delai);
      if (n >= 12 && (!delai || x.ms >= delai)) {
        essais++;
        if (proba.indexOf(Math.max(...proba)) === x.classe) corrects++;
      }
    }
    passe.push(x);
  }
  const d = distribution(passe, rue, delai);
  const p = Math.max(...d.proba);
  return {...d, p, tendance:classes[d.proba.indexOf(p)], essais, corrects};
}
