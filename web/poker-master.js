// Détection locale sur les pixels d’origine. Les positions sont relatives aux
// cartes et au tapis, indépendamment de la fenêtre et du reste du bureau.
export function objets({ data, width: w, height: h }) {
  const pas = 2,
    cols = Math.ceil(w / pas) + 2;
  const pixels = new Uint8Array(cols * (Math.ceil(h / pas) + 2));
  for (let y = 0; y < h; y += pas) {
    let i = (y / pas + 1) * cols + 1;
    for (let x = 0, k = y * w * 4; x < w; x += pas, k += 4 * pas, i++) {
      const r = data[k],
        g = data[k + 1],
        b = data[k + 2];
      // Les faces sont claires. Pour les autres éléments, seule la
      // séparation du fond sombre compte, quelle que soit la teinte.
      if (Math.min(r, g, b) > 198) pixels[i] = 1;
      else if (Math.max(r, g, b) > 68 || r + g + b > 138) pixels[i] = 2;
    }
  }
  const pile = new Int32Array(pixels.length),
    result = [];
  const voisins = [-1, 1, -cols, cols];
  for (let i = cols; i < pixels.length; i++) {
    const type = pixels[i];
    if (!type) continue;
    let n = 1,
      aire = 0,
      l = w,
      r = 0,
      t = h,
      b = 0;
    pile[0] = i;
    pixels[i] = 0;
    while (n) {
      const j = pile[--n],
        x = ((j % cols) - 1) * pas,
        y = (Math.floor(j / cols) - 1) * pas;
      aire += pas * pas;
      l = Math.min(l, x);
      r = Math.max(r, x);
      t = Math.min(t, y);
      b = Math.max(b, y);
      for (let v = 0; v < 4; v++) {
        const a = j + voisins[v];
        if (pixels[a] === type) {
          pixels[a] = 0;
          pile[n++] = a;
        }
      }
    }
    const width = r - l + pas,
      height = b - t + pas;
    if (width >= 14 && height >= 16 && aire > 0.55 * width * height)
      result.push({ type, x: (l + r) / 2, y: (t + b) / 2, w: width, h: height });
  }
  return result;
}

function extraire(im, x, y, w, h, encre) {
  const l = Math.round(x),
    t = Math.round(y);
  w = Math.round(w);
  h = Math.round(h);
  const a = new Uint8Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = ((t + j) * im.width + l + i) * 4;
      if (encre(im.data[k], im.data[k + 1], im.data[k + 2])) a[j * w + i] = 1;
    }
  return { a, w, h };
}

function bandes(m, vertical = false) {
  const { a, w, h } = m,
    liste = [];
  let debut = -1;
  for (let i = 0; i <= (vertical ? h : w); i++) {
    let actif = false;
    if (i < (vertical ? h : w)) {
      for (let j = 0; j < (vertical ? w : h); j++)
        if (a[vertical ? i * w + j : j * w + i]) {
          actif = true;
          break;
        }
    }
    if (actif && debut < 0) debut = i;
    if (!actif && debut >= 0) {
      liste.push([debut, i]);
      debut = -1;
    }
  }
  return liste;
}

export function forme(m, x0 = 0, x1 = m.w, y0 = 0, y1 = m.h) {
  let l = x1,
    r = x0,
    t = y1,
    b = y0;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++)
      if (m.a[y * m.w + x]) {
        l = Math.min(l, x);
        r = Math.max(r, x);
        t = Math.min(t, y);
        b = Math.max(b, y);
      }
  const w = r - l + 1,
    h = b - t + 1;
  if (w < 1 || h < 2) return null;
  const pixels = new Uint8Array(20 * 24);
  for (let j = 0; j < 24; j++)
    for (let i = 0; i < 20; i++)
      pixels[j * 20 + i] = m.a[(t + Math.floor(((j + 0.5) * h) / 24)) * m.w + l + Math.floor(((i + 0.5) * w) / 20)];
  return { pixels, ratio: w / h, w, h };
}

const cache = new Map();
function exemples(lettre, hauteur) {
  const cle = lettre + ':' + hauteur;
  if (cache.has(cle)) return cache.get(cle);
  const c = document.createElement('canvas');
  c.width = 400;
  c.height = 80;
  const ctx = c.getContext('2d', { willReadFrequently: true }),
    liste = [];
  const polices = ['700 Arial', '800 "Segoe UI"', '900 Arial', '700 Verdana', '800 system-ui'];
  if (['Mise','Parole','Suit','Relance','Tapis'].includes(lettre))
    polices.push('400 Arial', '500 "Segoe UI"', '500 system-ui');
  for (const police of polices) {
    ctx.font = police.replace(' ', ' ' + Math.round(hauteur * 1.38) + 'px ');
    ctx.fillStyle = '#fff';
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillText(lettre, 2, 56);
    const largeur = Math.min(c.width, Math.ceil(ctx.measureText(lettre).width) + 6);
    const d = ctx.getImageData(0, 0, largeur, 64);
    const a = new Uint8Array(largeur * 64);
    for (let i = 0; i < a.length; i++) a[i] = Number(d.data[i * 4 + 3] > 105);
    const f = forme({ a, w: largeur, h: 64 });
    if (f) liste.push(f);
  }
  cache.set(cle, liste);
  return liste;
}

// Un 6, un 0 et un 9 ont une ouverture à des hauteurs différentes.
// Vérifier également la position du blanc intérieur pour ces petits chiffres.
function centreVide(f) {
  let total = 0,
    n = 0;
  for (let y = 2; y < 22; y++) {
    const ligne = f.pixels.subarray(y * 20, y * 20 + 20);
    const d = ligne.indexOf(1),
      fin = ligne.lastIndexOf(1);
    if (d < 0 || d > 5 || fin < 14) continue;
    for (let i = 6; i < 14; i++)
      if (!ligne[i]) {
        total += y;
        n++;
      }
  }
  return n > 15 ? total / n : null;
}

export function reconnaitre(f, choix, seuil = 0.26) {
  if (!f) throw Error('Texte absent');
  const scores = [];
  const hauteur = f.h < 16 ? 13 : 24;
  for (const lettre of choix) {
    let score = Infinity;
    for (const e of exemples(lettre, hauteur)) {
      let diff = 0;
      for (let i = 0; i < f.pixels.length; i++) diff += f.pixels[i] ^ e.pixels[i];
      score = Math.min(score, diff / f.pixels.length + 0.16 * Math.abs(Math.log(f.ratio / e.ratio)));
    }
    scores.push([lettre, score]);
  }
  scores.sort((a, b) => a[1] - b[1]);
  if (choix === '0123456789' && '069'.includes(scores[0][0]) && scores[0][1] < seuil) {
    const y = centreVide(f);
    if (y !== null) {
      const ouvert = (debut, fin, x) => {
        for (let j = debut; j <= fin; j++)
          if (!f.pixels.subarray(j * 20 + x, j * 20 + x + 6).includes(1)) return true;
        return false;
      };
      const digit = ouvert(6, 9, 14) ? '6' : ouvert(14, 17, 0) ? '9' : Math.abs(y - 11.5) < 1.1 ? '0' : null;
      if (!digit) throw Error('Chiffre ambigu');
      if (scores.find(([d]) => d === digit)[1] < scores[0][1] + 0.045) return digit;
    }
  }
  const marge = scores[0][1] > 0.31 && choix.includes('Mise') ? 0.065 : 0.018;
  if (scores[0][1] > seuil || scores[1][1] - scores[0][1] < marge) throw Error('Symbole ambigu');
  return scores[0][0];
}

function pixel(im, x, y) {
  const i = (Math.round(y) * im.width + Math.round(x)) * 4;
  return [im.data[i], im.data[i + 1], im.data[i + 2]];
}
function distance([r, g, b], [x, y, z]) {
  return Math.max(Math.abs(r - x), Math.abs(g - y), Math.abs(b - z));
}

// Seuil relatif au fond de la zone. La teinte ne détermine jamais la famille.
function contraste(im, x, y, w, h, fond, seuil = 0.45) {
  const [a, b, c] = fond;
  const ecart = (r, g, z) => Math.max(Math.abs(a - r), Math.abs(b - g), Math.abs(c - z));
  let max = 0;
  extraire(im, x, y, w, h, (r, g, z) => {
    max = Math.max(max, ecart(r, g, z));
    return false;
  });
  return extraire(im, x, y, w, h, (r, g, z) => ecart(r, g, z) > Math.max(28, seuil * max));
}
export function carteSurImage(im, c, coin = false) {
  const m = coin ? contraste(im,c.x-c.w*.46,c.y-c.h*.46,c.w*.42,c.h*.55,
    pixel(im,c.x-c.w*.43,c.y+c.h*.13)) : contraste(
    im,
    c.x - c.w * 0.39,
    c.y - c.h * 0.41,
    c.w * 0.78,
    c.h * 0.8,
    pixel(im, c.x - c.w * 0.34, c.y),
  );
  const lignes = bandes(m, true).filter(([a, b]) => b - a > 2);
  if (lignes.length !== 2) throw Error('Carte masquée');
  const [[t, b], [u, v]] = lignes;
  const lettre = reconnaitre(forme(m, 0, m.w, t, b), [
    '2',
    '3',
    '4',
    '5',
    '6',
    '7',
    '8',
    '9',
    '10',
    'V',
    'D',
    'R',
    'A',
    'J',
    'Q',
    'K',
  ]);
  const symbole = forme(m, 0, m.w, u, v);
  if (!symbole || symbole.h < 0.105 * c.h) throw Error('Signe de la carte illisible');
  const ecarts = ['♦', '♥', '♣', '♠'].map((s) => [
    s,
    Math.min(
      ...exemples(s, 24).map(
        (e) =>
          e.pixels.reduce((n, x, i) => n + (x ^ symbole.pixels[i]), 0) / 480 +
          0.12 * Math.abs(Math.log(e.ratio / symbole.ratio)),
      ),
    ),
  ]);
  ecarts.sort((a, b) => a[1] - b[1]);
  if (ecarts[0][1] > 0.22) throw Error('Signe de la carte incertain');
  let couleur = ecarts[0][0];
  const groupe = (c) => '♦♥'.includes(c);
  if (groupe(couleur) !== groupe(ecarts[1][0]) && ecarts[1][1] - ecarts[0][1] < 0.032) throw Error('Signe ambigu');
  if (!groupe(couleur)) {
    // Au sommet du trèfle la largeur plafonne, celle du pique augmente
    // progressivement. Mesurer la pente avant de normaliser le glyphe.
    const largeur = (fraction) => {
      const ligne = u + Math.floor((v - u) * fraction);
      return m.a.subarray(ligne * m.w, (ligne + 1) * m.w).reduce((a, b) => a + b, 0);
    };
    const pente = (largeur(0.23) - largeur(0.08)) / symbole.w;
    if (pente > 0.17 && pente < 0.235) throw Error('Pique ou trèfle incertain');
    couleur = pente >= 0.235 ? '♠' : '♣';
    if (!exemples(couleur, 24).some((e) => e.pixels.reduce((n, x, i) => n + (x ^ symbole.pixels[i]), 0) < 95))
      throw Error('Symbole mal cadré');
  }
  return (
    ({ V: 'J', D: 'Q', R: 'K', 10: 'T' }[lettre] || lettre) + { '♦': 'd', '♥': 'h', '♣': 'c', '♠': 's' }[couleur]
  );
}

function nombre(m, zone = bandes(m)) {
  if (!zone.length || zone.length > 8) throw Error('Montant illisible');
  const chiffres = zone.map(([g, d]) => forme(m, g, d));
  const taille = Math.max(...chiffres.map((f) => f?.h || 0));
  if (taille < 7 || chiffres.some((f) => !f || f.h < taille * 0.75)) throw Error('Montant incomplet');
  return Number(chiffres.map((f) => reconnaitre(f, '0123456789', 0.28)).join(''));
}

function texteBouton(im, c, seuil = 0.45) {
  return contraste(
    im,
    c.x - c.w * 0.44,
    c.y - c.h * 0.34,
    c.w * 0.88,
    c.h * 0.68,
    pixel(im, c.x - c.w * 0.39, c.y),
    seuil,
  );
}

function montantStable(masques, debut, champ, controles) {
  const votes = new Map();
  for (const m of masques) {
    try {
      const valeur = nombre(
        m,
        bandes(m).filter(([l]) => l >= debut),
      );
      if (valeur > 0) votes.set(valeur, (votes.get(valeur) || 0) + 1);
    } catch {
      /* Un seuil peut rapprocher ou séparer deux caractères. */
    }
  }
  const classement = [...votes].sort((a, b) => b[1] - a[1]);
  if (!classement.length || classement[0][1] === classement[1]?.[1]) throw Error('Montant incertain');
  if (controles) controles.push({ champ, masques, debut });
  return classement[0][0];
}

export async function verifierChiffres(controles, brut, segmenter) {
  for (const { champ, masques, debut } of controles) {
    const masks = masques.map((m) =>
      Array.from({ length: m.h }, (_, j) => m.a.subarray(j * m.w + debut, (j + 1) * m.w).join('')),
    );
    const resultat = await segmenter(masks);
    if (!resultat?.count) throw Error('Contrôle Python indisponible');
    let confirmations = 0;
    for (const [i, zones] of resultat.cuts.entries()) {
      if (zones.length !== resultat.count) continue;
      let n;
      try {
        n = nombre(
          masques[i],
          zones.map(([l, r]) => [l + debut, r + debut]),
        );
      } catch {
        continue;
      }
      if (n === brut[champ]) confirmations++;
    }
    if (confirmations < 2) throw Error('Montant non confirmé · Agrandis la table');
  }
}

function lirePot(im, x, y, k, tapis, controles) {
  const m = contraste(im, x - 80 * k, y - 142 * k, 160 * k, 29 * k, tapis);
  const colonnes = bandes(m);
  // Le mot « Pot » précède les chiffres. Sa couleur peut être identique.
  const coupure = colonnes.findIndex(
    ([l], i) => i > 0 && l - colonnes[i - 1][1] >= 2 * k && l - colonnes[0][0] >= 19 * k,
  );
  if (coupure < 0 || colonnes[coupure][0] - colonnes[0][0] > 32 * k) throw Error('Libellé du pot illisible');
  const limite = colonnes[coupure][0] - 1;
  const masques = [0.56, 0.6, 0.64, 0.68, 0.72].map((t) =>
    contraste(im, x - 80 * k, y - 142 * k, 160 * k, 29 * k, tapis, t),
  );
  return montantStable(masques, limite, 'pot', controles);
}

// À l'abattage, les cartes perdantes deviennent translucides et le siège
// s'élargit avec le gain. Le bouton unique donne le centre et l'échelle.
function finDeMain(im, rects) {
  for (const bouton of rects) {
    const { x, w, h } = bouton;
    if (w < 150 || Math.abs(w / h - 320 / 46) > 0.55) continue;
    const k = w / 320;
    const cartes = rects.filter(c =>
      Math.abs(c.y - bouton.y + 107 * k) < 8 * k &&
      Math.abs(c.x - x + 53 * k) < 76 * k &&
      Math.abs(c.w - 78 * k) < 7 * k && Math.abs(c.h - 109 * k) < 8 * k
    ).sort((a,b) => a.x - b.x);
    if (cartes.length !== 2 || Math.abs(cartes[1].x - cartes[0].x - 83 * k) > 6 * k) continue;
    const y = cartes[0].y;
    if (x < 260*k || x + 260*k >= im.width || y < 260*k) continue;
    const tapis = pixel(im, x - 240*k, y - 195*k);
    if (distance(tapis, pixel(im, x + 240*k, y - 195*k)) > 48) continue;
    const fin = { etat: 'terminee', actions: [] };
    try { fin.pot = lirePot(im, x, y, k, tapis); } catch { /* pot masqué */ }
    try {
      const main = cartes.map(c => carteSurImage(im, c));
      if (main[0] !== main[1]) fin.main = main;
      const tableau = [];
      for (let i = -2; i <= 2; i++) {
        const c = {x:x+i*84*k, y:y-199*k, w:78*k, h:109*k};
        if (distance(tapis, pixel(im, c.x - 26*k, c.y)) < 42) break;
        tableau.push(carteSurImage(im, c));
      }
      if ([3,4,5].includes(tableau.length) && new Set([...main,...tableau]).size === tableau.length+2)
        fin.tableau = tableau;
    } catch { /* Une carte illisible ne doit jamais réactiver un conseil. */ }
    return fin;
  }
}

// Les petits montants placés sous les sièges sont les jetons engagés,
// distincts du solde. Exiger un accord entre plusieurs seuils de contraste.
function engagement(im, sx, sy, k, fond) {
  const votes = new Map();
  for (const seuil of [0.5,0.56,0.62,0.66,0.7,0.74,0.78]) {
    try {
      const m = contraste(im,sx-42*k,sy+74*k,84*k,21*k,fond,seuil);
      const n = nombre(m);
      if (n > 0) votes.set(n,(votes.get(n)||0)+1);
    } catch { /* Aucun montant fiable à ce seuil. */ }
  }
  return [...votes].find(([,v])=>v>=4)?.[0] ?? null;
}

export function lirePokerMaster(im, analyse) {
  const rects = objets(im);
  const fin = finDeMain(im, rects);
  if (fin) return fin;
  const faces = rects.filter((c) => c.type === 1 && c.w > 26 && Math.abs(c.w / c.h - 0.71) < 0.075);
  const paires = [];
  for (const a of faces)
    for (const b of faces) {
      if (
        Math.abs(b.y - a.y) > 0.05 * a.h ||
        Math.abs(b.w - a.w) > 0.08 * a.w ||
        Math.abs((b.x - a.x) / a.w - 1.08) > 0.065
      )
        continue;
      const k = (a.h + b.h) / 218,
        x = (a.x + b.x) / 2 + 42 * k,
        y = a.y;
      const tapis = pixel(im, x, y - 95 * k);
      const echantillon = (dx, dy) => distance(tapis, pixel(im, x + dx * k, y + dy * k));
      if (
        echantillon(-158, -100) < 36 &&
        echantillon(158, -100) < 36 &&
        echantillon(115, 37) > 16 &&
        echantillon(-245, -194) < 48 &&
        echantillon(245, -194) < 48
      )
        paires.push({ a, b, k, x, y, tapis });
    }
  if (!paires.length) return null;
  if (paires.length > 1) throw Error('Plusieurs tables visibles');
  const { a, b, k, x, y, tapis } = paires[0];
  if (a.w < 56) throw Error('Cartes trop petites · Agrandis la table ou partage uniquement sa fenêtre');
  if (x - 475 * k < 0 || x + 475 * k > im.width || y - 455 * k < 0 || y + 144 * k > im.height)
    throw Error('Table coupée · Affiche les quatre sièges et les boutons');
  const proches = rects.filter((c) => Math.abs(c.x - x) < 520 * k && c.y > y - 490 * k && c.y < y + 156 * k);
  const boutons = proches
    .filter((c) => c.y > y + 60 * k && c.h > 30 * k && c.h < 75 * k && c.w > 90 * k)
    .sort((a, b) => a.x - b.x);
  const attente = boutons.length < 2 || boutons.length > 3;
  if (attente && !analyse) throw Error('Table détectée · En attente de ton tour');
  const cartes = faces
    .filter(
      (c) => Math.abs(c.x - x) < 220 * k && Math.abs(c.y - y + 200 * k) < 27 * k && Math.abs(c.w - a.w) < 6 * k,
    )
    .sort((a, b) => a.x - b.x);
  if (![0, 3, 4, 5].includes(cartes.length)) throw Error('Tableau incomplet');
  for (let i = 0; i < 5; i++) {
    const cx = x + (i - 2) * 84 * k;
    if (i < cartes.length) {
      if (Math.abs(cartes[i].x - cx) > 10 * k) throw Error('Carte commune manquante');
    } else {
      const vide = extraire(
        im,
        cx - 17 * k,
        y - 228 * k,
        34 * k,
        56 * k,
        (r, g, b) => distance(tapis, [r, g, b]) < 42,
      );
      if (vide.a.reduce((n, v) => n + v, 0) < 0.95 * vide.a.length) throw Error('Tableau masqué');
    }
  }
  let adversaires = 0;
  // Un siège masqué n’est pas un joueur couché. Exiger soit les deux dos
  // soit le libellé de retrait sur chacun des trois sièges.
  const places = [
    [-387, -191],
    [0, -387],
    [387, -191],
  ];
  const sieges = [];
  for (const [dx, dy] of places) {
    const sx = x + dx * k,
      sy = y + dy * k;
    const fond = pixel(im, sx - 62 * k, sy);
    const siegeInfo = { x: sx, y: sy, k, actif: false, action: 'fold' };
    // Le liseré du siège actif ressort du fond, indépendamment de sa teinte.
    siegeInfo.tour = attente && [-1, 1].every(sens =>
      [-35, 0, 40].every(dy => {
        for (let dx = 84; dx <= 90; dx++)
          if (distance(fond, pixel(im, sx + sens * dx * k, sy + dy * k)) > 105) return true;
        return false;
      }));
    sieges.push(siegeInfo);
    const dos = [-24, 24].map((offset) => {
      const zone = extraire(
        im,
        sx + (offset - 13) * k,
        sy - 19 * k,
        26 * k,
        38 * k,
        (r, g, b) => distance(fond, [r, g, b]) > 16,
      );
      return zone.a.reduce((n, x) => n + x, 0) / zone.a.length;
    });
    if (dos.every((d) => d > 0.86) && distance(fond, pixel(im, sx + 62 * k, sy)) < 18) {
      adversaires++;
      siegeInfo.actif = true;
      if (!cartes.length) siegeInfo.engage = engagement(im,sx,sy,k,fond);
      siegeInfo.action = '?';
      const libelle = contraste(im, sx - 56 * k, sy + 46 * k, 112 * k, 34 * k, fond);
      try {
        const ligne = bandes(libelle,true).filter(([a,b]) =>
          b-a >= 7*k && b-a <= 15*k && Math.abs((a+b)/2 - 17*k) < 6*k);
        if (ligne.length !== 1) throw Error('Action incertaine');
        const mot = reconnaitre(forme(libelle,0,libelle.w,...ligne[0]), ['Mise', 'Parole', 'Suit', 'Relance', 'Tapis'], 0.35);
        siegeInfo.action = { Mise: 'bet', Parole: 'check', Suit: 'call', Relance: 'raise', Tapis: 'allin' }[mot];
      } catch {
        /* Aucune action lisible. */
      }
      continue;
    }
    if (dos.some((d) => d > 0.1)) throw Error('Cartes adverses masquées');
    const siege = contraste(im, sx - 62 * k, sy + 40 * k, 124 * k, 46 * k, pixel(im, sx - 58 * k, sy + 46 * k));
    const lignes = bandes(siege, true);
    const bas = lignes.at(-1);
    if (!bas || bas[0] < 14 * k) throw Error('Siège masqué ou joueur incertain');
    const couche = { a: siege.a.slice(bas[0] * siege.w, bas[1] * siege.w), w: siege.w, h: bas[1] - bas[0] };
    const mot = forme(couche);
    if (
      !mot ||
      mot.ratio < 3 ||
      mot.ratio > 5.5 ||
      reconnaitre(mot, ['Couché', 'Parole', 'Tapis', 'Suivre'], 0.36) !== 'Couché'
    )
      throw Error('Siège masqué ou joueur incertain');
  }
  const main = [carteSurImage(im, a), carteSurImage(im, b)];
  const tableau = cartes.map((c) => carteSurImage(im, c));
  if (analyse) analyse.sieges = sieges;
  if (attente) return {etat:'attente', main, tableau, adversaires, actions:[], joueurs:[]};
  const bouton = boutons[boutons.length - 2], texte = texteBouton(im, bouton);
  const pot = lirePot(im, x, y, k, tapis, analyse?.controles);
  const f = forme(texte);
  let actions, aSuivre;
  if (f && f.ratio < 5.3 && reconnaitre(f, ['Parole', 'Suivre', 'Miser', 'Relancer'], 0.35) === 'Parole') {
    actions = ['check'];
    aSuivre = 0;
    if (proches.some((c) => c.x > x && c.w > 90 * k && Math.abs(c.y - bouton.y) < 5 * k)) actions.push('bet');
  } else {
    const zones = bandes(texte);
    const debut = zones.findIndex(([l], i) => i > 0 && l - zones[i - 1][1] >= 3 * k);
    if (
      debut < 1 ||
      reconnaitre(forme(texte, 0, zones[debut - 1][1]), ['Suivre', 'Parole', 'Miser', 'Relancer'], 0.35) !==
        'Suivre'
    )
      throw Error('Action illisible');
    const masques = [0.45, 0.5, 0.55, 0.6, 0.65, 0.7].map((t) => texteBouton(im, bouton, t));
    aSuivre = montantStable(masques, zones[debut][0] - 1, 'aSuivre', analyse?.controles);
    actions = ['fold', 'call'];
  }
  // Un montant présélectionné n’est jamais le prix à payer.
  const mise = proches.find((c) => c.x > x && c.w > 90 * k && Math.abs(c.y - bouton.y) < 5 * k);
  let miseProposee = null;
  if (mise && actions.includes('bet')) {
    const m = texteBouton(im, mise);
    const zones = bandes(m);
    const n = zones.findLastIndex(([l], i) => i > 0 && l - zones[i - 1][1] >= 3 * k);
    try {
      if (n > 0) miseProposee = nombre(m, zones.slice(n));
    } catch {
      /* facultatif */
    }
  }
  return {
    miseProposee,
    etat: 'decision',
    main,
    tableau,
    pot,
    aSuivre,
    unite: 'jetons',
    adversaires,
    actions,
    joueurs: [],
  };
}
