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
function isoler(a, w, h) {
  const b = new Uint8Array(a.length),
    pile = [Math.floor(h / 2) * w + Math.floor(w / 2)];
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

function famille(f) {
  const largeur = (y) => f.pixels.slice(y * 20, y * 20 + 20).reduce((a, b) => a + b, 0);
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

function lireCoin(image, repere, sens, seuil) {
  // Position et orientation des deux coins dans le repère du contour.
  const k = repere.w / 204,
    angle = (sens * Math.PI) / 30;
  const x = repere.x + (sens < 0 ? -70 : 22) * k;
  const y = repere.y - repere.h / 2 + (sens < 0 ? 38 : 32) * k;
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
  const s = famille(signe);
  return (r === '10' ? 'T' : r) + { '♦': 'd', '♥': 'h', '♣': 'c', '♠': 's' }[s];
}

export function lireEventail(im, repere) {
  const main = [-1, 1].map((sens) => {
    const resultats = [];
    for (const seuil of [110, 135, 160, 185]) {
      try {
        resultats.push(lireCoin(im, repere, sens, seuil));
      } catch {
        /* Pas de vote si le glyphe est ambigu. */
      }
    }
    return resultats.length >= 3 && new Set(resultats).size === 1 ? resultats[0] : null;
  });
  if (main.includes(null) || main[0] === main[1])
    throw Error('Cartes inclinées détectées · Rang ou symbole incertain');
  return main;
}
