import { lireCarte, verifierSansDoublon } from '../moteur/cartes.js';

export const gestes = ['fold', 'call', 'check', 'bet', 'raise', 'allin', '?'];

// Une seule observation par rue. On ne déduit jamais un fold d’une disparition.
export function observer(base, x, enregistrer) {
  if (!['attente', 'decision'].includes(x.etat) || !Array.isArray(x.joueurs) ||
      x.joueurs.length > 8 || !Array.isArray(x.main) || x.main.length !== 2 ||
      !Array.isArray(x.tableau) || ![0, 3, 4, 5].includes(x.tableau.length)) return [];
  let cartes;
  try {
    cartes = [...x.main, ...x.tableau].map(lireCarte);
    verifierSansDoublon(cartes);
  } catch { return []; }
  const main = (x.numero || '') + ':' + cartes.slice(0, 2).sort((a, b) => a - b).join('-');
  const rue = x.tableau.length;
  const actifs = [];
  for (const j of x.joueurs) {
    const nom = typeof j?.pseudo === 'string' ? j.pseudo.trim().normalize() : '';
    if (!nom || nom.length > 40 || /[\x00-\x1F]/.test(nom) || /^(\?|hero|you|moi|unknown|inconnu)$/i.test(nom) ||
        !gestes.includes(j.action)) continue;
    if (j.actif === true && j.action !== 'fold' && !actifs.includes(nom)) actifs.push(nom);
    let p = base.get(nom);
    if (!p) {
      p = { nom, mains: 0, gestes: {}, preflop: {}, rues: [] };
      base.set(nom, p);
    }
    if (p.main !== main) {
      p.main = main;
      p.mains++;
      p.rues = [];
      p.couche = false;
    }
    if (j.action === '?' || p.rues.includes(rue) || p.couche) continue;
    p.couche = j.action === 'fold';
    p.rues.push(rue);
    p.historique ??= [];
    p.historique.push({ rue, action:j.action,
      bornes:j.bornes,
      classe:j.action === 'fold' ? 0 : ['call','check'].includes(j.action) ? 1 : 2,
      ms:Number.isFinite(j.ms) && j.ms >= 350 && j.ms <= 90000 ? j.ms : null });
    if (p.historique.length > 300) p.historique.shift();
    enregistrer?.(nom, p.historique.at(-1));
    p.gestes[j.action] = (p.gestes[j.action] || 0) + 1;
    if (!rue) p.preflop[j.action] = (p.preflop[j.action] || 0) + 1;
  }
  return actifs;
}

// Les actions affichées ne constituent pas un historique complet.
// Ajustement prudent de la range de départ, limité à dix points.
export function ajusterRange(range, profil) {
  if (!profil || !/^\d{1,2}%$/.test(range)) return range;
  const { raise = 0, call = 0, fold = 0 } = profil.preflop;
  const n = raise + call + fold;
  if (n < 20) return range;
  const initial = parseInt(range, 10);
  if (!initial) return range;
  const observe = 100 * (raise + call) / n;
  const delta = Math.round((observe - initial) * n / (n + 60));
  return Math.max(1, Math.min(100, initial + Math.max(-10, Math.min(10, delta)))) + '%';
}
