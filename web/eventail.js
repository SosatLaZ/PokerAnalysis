import { forme, reconnaitre } from './poker-master.js';

export function repererEventails(im, rects) {
  function blanc(x, y) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= im.width || y >= im.height) return false;
    const i = 4 * (y * im.width + x);
    return Math.min(im.data[i], im.data[i + 1], im.data[i + 2]) > 192;
  }
  return rects.filter(({ type, w, h, x, y }) => {
    if (type !== 1 || w < 105 || w / h < 1.6 || w / h > 2.25) return false;
    const sommet = y - h / 2,
      z = w / 204;
    // Le bord supérieur des deux faces descend de chaque côté.
    for (const sens of [-1, 1]) {
      const bord = (dx) => {
        for (let dy = -6; dy <= 18; dy++) if (blanc(x + sens * dx * z, sommet + dy * z)) return dy;
        return Infinity;
      };
      const a = bord(12),
        b = bord(87);
      if (!Number.isFinite(b) || a > 6 || b - a < 4 || b - a > 14) return false;
    }
    return true;
  });
}

// Le grand symbole décoratif peut déborder sur le bas du petit. Ne garder
// que la composante qui traverse le centre du symbole du coin.
function isoler(a, w, h, x = Math.floor(w / 2), y = Math.floor(h / 2)) {
  const b = new Uint8Array(a.length),
    pile = [y * w + x];
  while (pile.length) {
    const i = pile.pop();
    if (!a[i] || b[i]) continue;
    b[i] = 1;
    if (i % w) pile.push(i - 1);
    if (i % w < w - 1) pile.push(i + 1);
    pile.push(i - w, i + w);
  }
  return b;
}

function accord(votes, preuve) {
  if (new Set(votes).size > 1) {
    // Une seule extraction parasitée sur quatre. Exiger aussi la teinte
    // du rang et du coin, puis une confirmation indépendante en Python.
    const majoritaire = votes.find((c) => votes.filter((v) => v === c).length === 3);
    if (!majoritaire || preuve?.couleur !== majoritaire[1] || new Set(preuve.rangs).size !== 1) return null;
    preuve.indice = majoritaire[1];
    preuve.confirmer = true;
    return majoritaire[0] + '?';
  }
  if (votes.length >= 3) return votes[0];
  // Un rang sûr peut passer au second lecteur. Un éventuel vote faible
  // du premier lecteur doit être compatible avec le contrôle Python.
  if (!preuve || preuve.rangs.length < 3 || new Set(preuve.rangs).size !== 1) return null;
  preuve.indice = votes[0]?.[1];
  return preuve.rangs[0] + '?';
}

// Échantillonner séparément le rang et le petit symbole. Un fond de table,
// un reflet ou le badge de pourcentage ne doit jamais déterminer la famille.
export function teinte(r, g, b) {
  if (g > 85 && g > r * 1.5 && g > b * 1.4) return 'c';
  if (b > 130 && b > r * 1.7 && b > g * 1.45) return 'd';
  if (r > 140 && r > g * 1.65 && r > b * 1.45) return 'h';
  if (Math.max(r, g, b) < 112 && Math.max(r, g, b) - Math.min(r, g, b) < 55) return 's';
  return '';
}

function couleur(im, x, y, w, h) {
  const votes = { c: 0, d: 0, h: 0, s: 0 };
  let total = 0;
  for (let j = Math.round(y - h / 2); j < y + h / 2; j++)
    for (let i = Math.round(x - w / 2); i < x + w / 2; i++) {
      const p = (j * im.width + i) * 4;
      const t = teinte(im.data[p], im.data[p + 1], im.data[p + 2]);
      if (t) {
        votes[t]++;
        total++;
      }
    }
  return Object.keys(votes).find((t) => votes[t] >= Math.max(12, w * h * 0.1, total * 0.88));
}

function couleurCoin(im, preuve, x, y, sx, sy, k) {
  if (!preuve) return;
  const rang = couleur(im, x, y, 40 * k, 40 * k);
  if (rang && rang === couleur(im, sx, sy, 24 * k, 23 * k)) preuve.couleur = rang;
}

// Certaines faces portent deux symboles de même famille décalés en
// diagonale. Leurs lignes se chevauchent mais leurs contours sont séparés.
export function lireFaceDouble(im, c, preuve, petitSeul = false) {
  const w = 96,
    h = 140,
    intensite = new Uint8Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = Math.round(c.x + c.w * ((i + 0.5) / w - 0.5));
      const y = Math.round(c.y + c.h * ((j + 0.5) / h - 0.5));
      const q = 4 * (y * im.width + x);
      intensite[j * w + i] = Math.min(im.data[q], im.data[q + 1], im.data[q + 2]);
    }
  const votes = [];
  couleurCoin(im, preuve, c.x - c.w * 0.23, c.y - c.h * 0.31, c.x - c.w * 0.23, c.y, c.h / 140);
  for (const seuil of [110, 135, 160, 185]) {
    const a = intensite.map((v) => (v < seuil ? 1 : 0));
    const rang = forme({ a, w, h }, 3, 58, 3, 53);
    const coin = forme({ a: isoler(a, w, h, 26, 69), w, h });
    const centre = !petitSeul && forme({ a: isoler(a, w, h, 58, 101), w, h });
    if (
      !rang ||
      rang.h < 26 ||
      !coin ||
      coin.h < 14 ||
      coin.h > 32 ||
      (!petitSeul && (!centre || centre.h < 34 || centre.h > 67))
    )
      continue;
    try {
      const r = reconnaitre(
        rang,
        ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'],
        rang.ratio > 1.17 ? 0.34 : 0.26,
      );
      if (rang.ratio > 1.17 && r !== '10') continue;
      preuve?.rangs.push(r === '10' ? 'T' : r);
      if (centre) preuve?.masques.push(centre.pixels.join(''));
      preuve?.masques.push(coin.pixels.join(''));
      const s = famille(coin);
      if (centre && famille(centre) !== s) continue;
      votes.push((r === '10' ? 'T' : r) + { '♦': 'd', '♥': 'h', '♣': 'c', '♠': 's' }[s]);
    } catch {
      /* Ne pas compter les contours incomplets. */
    }
  }
  return accord(votes, preuve);
}

function famille(f) {
  const largeur = (y) => f.pixels.slice(y * 20, y * 20 + 20).reduce((a, b) => a + b, 0);
  // Trèfle à trois lobes ronds : largeur quasi constante du lobe du
  // haut, puis un étranglement avant les deux lobes latéraux.
  if (
    largeur(4) >= 7 &&
    largeur(4) <= 13 &&
    largeur(7) <= largeur(4) + 2 &&
    largeur(9) <= 12 &&
    largeur(14) >= 16 &&
    largeur(17) >= 16 &&
    largeur(17) - largeur(9) >= 6 &&
    largeur(23) < 14
  )
    return '♣';
  // Pour distinguer un pique d’un trèfle, contrôler la pointe, l’expansion
  // des deux bords puis le pied. Le carreau se rétrécit progressivement,
  // alors que le pique passe brutalement des lobes à la tige.
  if (
    largeur(1) <= 6 &&
    largeur(7) >= 12 &&
    largeur(14) >= 16 &&
    largeur(17) - largeur(19) >= 8 &&
    largeur(19) <= 7 &&
    largeur(7) - largeur(2) >= 6 &&
    largeur(10) >= largeur(7) - 1
  )
    return '♠';
  return reconnaitre(f, ['♠', '♥', '♦', '♣']);
}

// La distance entre les rangs se contracte pendant le tour adverse. Mesurer
// leurs limites dans le haut de chaque face avant de redresser le coin.
export function profilCompact(image, repere) {
  const k = repere.w / 204,
    top = repere.y - repere.h / 2;
  let l = Infinity,
    r = -Infinity;
  for (let j = Math.round(top + 8 * k); j <= top + 54 * k; j++)
    for (let i = Math.round(repere.x - 9 * k); i <= repere.x + 50 * k; i++) {
      const q = (j * image.width + i) * 4;
      if (Math.min(image.data[q], image.data[q + 1], image.data[q + 2]) >= 130) continue;
      l = Math.min(l, i);
      r = Math.max(r, i);
    }
  return (l + r) / 2 - repere.x < 17.5 * k;
}
function ajusterCoin(repere, sens, compact) {
  const k = repere.w / (compact ? 191 : 204),
    top = repere.y - repere.h / 2;
  const dx = compact ? (sens < 0 ? -64 : 13) : sens < 0 ? -70 : 22;
  return { x: repere.x + dx * k, y: top + (sens < 0 ? 38 : 32) * k, k, angle: (sens * Math.PI) / 30 };
}
function lireCoin(image, repere, seuil, preuve) {
  // Position et orientation des deux coins dans le repère du contour.
  const { x, y, k, angle } = repere;
  function glyphe(w, h, haut) {
    const a = new Uint8Array(w * h);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const dx = i - w / 2,
          dy = j + haut;
        const u = Math.round(x + k * (dx * Math.cos(angle) - dy * Math.sin(angle)));
        const v = Math.round(y + k * (dy * Math.cos(angle) + dx * Math.sin(angle)));
        const l = 4 * (v * image.width + u);
        a[j * w + i] = Math.min(image.data[l], image.data[l + 1], image.data[l + 2]) < seuil;
      }
    return forme({ a: haut > 0 ? isoler(a, w, h) : a, w, h });
  }
  const rang = glyphe(54, 56, -27);
  const signe = glyphe(38, 36, 29);
  if (!rang || !signe || rang.h < 30 || signe.h < 17) throw Error('Coin incomplet');
  const r = reconnaitre(rang, ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']);
  preuve?.rangs.push(r === '10' ? 'T' : r);
  preuve?.masques.push(signe.pixels.join(''));
  const s = famille(signe);
  return (r === '10' ? 'T' : r) + { '♦': 'd', '♥': 'h', '♣': 'c', '♠': 's' }[s];
}

export function lireEventail(im, repere, preuves) {
  const compact = profilCompact(im, repere);
  const main = [-1, 1].map((sens, i) => {
    const preuve = preuves && (preuves[i] = { rangs: [], masques: [] });
    const coin = ajusterCoin(repere, sens, compact);
    const { x, y, k, angle } = coin;
    couleurCoin(im, preuve, x, y, x - 46 * k * Math.sin(angle), y + 46 * k * Math.cos(angle), k);
    const resultats = [];
    for (const seuil of [110, 135, 160, 185]) {
      try {
        resultats.push(lireCoin(im, coin, seuil, preuve));
      } catch {
        /* Pas de vote si le glyphe est ambigu. */
      }
    }
    return accord(resultats, preuve);
  });
  if (main.includes(null) || (main[0] === main[1] && !main[0].endsWith('?')))
    throw Error('Cartes inclinées détectées · Rang ou symbole incertain');
  return main;
}
