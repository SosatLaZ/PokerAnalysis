// Préférences de risque en points d'équité. Ne jamais modifier les cartes,
// le prix, les probabilités simulées ou l'espérance en fonction du style.
export const styles = {
  prudent: { nom: 'Très prudent', payer: 0.06, miser: 0.1 },
  calme: { nom: 'Tranquille', payer: 0.035, miser: 0.05 },
  neutre: { nom: 'Équilibré', payer: 0.015, miser: 0 },
  offensif: { nom: 'Agressif', payer: 0.005, miser: -0.035 },
  intense: { nom: 'Très agressif', payer: 0, miser: -0.07 },
};

export function styleDe(id) {
  return Object.hasOwn(styles, id) ? styles[id] : styles.neutre;
}

export function seuilValeur(adversaires, style) {
  const part = 1 / (adversaires + 1);
  return Math.max(part, Math.min(0.6, part * 1.25) + styleDe(style).miser);
}
