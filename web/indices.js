// Contrôles sur l'image transmise à l'OCR. Les rectangles des mots sont
// exprimés dans le même repère que les pixels du canvas.
export async function relireTitre(canvas, zone, mots, ocr, signal) {
  const format = /^(?:spin|twister|expresso)$/i;
  if (mots.some((m) => format.test(m.t))) return mots;
  // Le titre en petits caractères est parfois perdu à la réduction de la
  // fenêtre. Ne réinjecter que le mot de format, jamais le prix de l'entrée.
  const titre = document.createElement('canvas');
  const k = zone.echelle / zone.h;
  const tailles = [2.65, 3.45];
  const w = Math.round(zone.w * k * 0.32),
    h = Math.round(zone.hauteur * k * 0.105);
  const pas = Math.ceil(h * tailles.at(-1)) + 10;
  titre.width = Math.ceil(w * tailles.at(-1));
  titre.height = pas * tailles.length;
  const g = titre.getContext('2d');
  for (const [i, t] of tailles.entries())
    g.drawImage(
      canvas,
      zone.gauche + zone.w * 0.34,
      zone.top,
      zone.w * 0.32,
      zone.hauteur * 0.105,
      0,
      i * pas,
      w * t,
      h * t,
    );
  const relus = await ocr(titre.toDataURL('image/png').split(',')[1], signal);
  const candidats = relus.filter((m) => format.test(m.t));
  if (new Set(candidats.map((m) => m.t.toLowerCase())).size !== 1) return mots;
  if (new Set(candidats.map((m) => Math.floor(m.y / pas))).size !== candidats.length) return mots;
  const m = candidats[0];
  const t = tailles[Math.floor(m.y / pas)];
  return [...mots, { t: m.t, x: zone.w * k * 0.34 + m.x / t, y: (m.y % pas) / t, w: m.w / t, h: m.h / t }];
}

export function filtrerBoutons(gris, mots, zone) {
  const bas = mots.filter((m) => m.y + m.h / 2 > zone.heroY + 0.38 * zone.echelle);
  const unique = (motif) => {
    const r = bas.filter((m) => motif.test(m.t));
    return r.length === 1 ? r[0] : null;
  };
  const fold = unique(/^(fold|passer|coucher)$/i);
  const check = unique(/^(check|parole|checker)$/i);
  const bet = unique(/^(bet|miser|mise)$/i);
  if (
    !fold ||
    !check ||
    !bet ||
    Math.abs(fold.y - check.y) > Math.max(fold.h, check.h) ||
    bas.some((m) => /^(call|suivre|payer)$/i.test(m.t))
  )
    return mots;
  const actif = Math.min(gris(check), gris(bet));
  // Accepter uniquement un bouton visiblement grisé à côté de deux
  // commandes claires. Dans le doute, conserver la contradiction.
  return actif >= 222 && gris(fold) < actif * 0.76 ? mots.filter((m) => m !== fold) : mots;
}

export function luminosite(ctx, m) {
  const { data } = ctx.getImageData(m.x, m.y, m.w, m.h);
  const histogramme = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 4) histogramme[Math.min(data[i], data[i + 1], data[i + 2])]++;
  let reste = (data.length / 4) * 0.08;
  for (let i = 255; i > 0; i--) if ((reste -= histogramme[i]) <= 0) return i;
  return 0;
}

// Indice positif uniquement. Deux dos roses séparés par un filet blanc à
// chacun des sièges. Un siège illisible n'est jamais assimilé à un fold.
export function deuxSiegesActifs(ctx, zone) {
  if (!zone.incline) return false;
  const h = zone.echelle;
  for (const dx of [-3.2, 3.35]) {
    const x = Math.round(zone.centre + (dx - 0.55) * h),
      y = Math.round(zone.heroY - 2.16 * h);
    const w = Math.round(1.1 * h),
      hauteur = Math.round(0.14 * h);
    if (x < 0 || y < 0 || x + w > ctx.canvas.width || y + hauteur > ctx.canvas.height) return false;
    const { data } = ctx.getImageData(x, y, w, hauteur);
    let bons = 0;
    for (let j = 0; j < hauteur; j++) {
      const blocs = [];
      let trait = false;
      for (let i = 0; i < w; i++) {
        const q = 4 * (j * w + i),
          r = data[q],
          g = data[q + 1],
          b = data[q + 2];
        if (r > 185 && r - g > 85 && b - g > 15 && r - b > 48) {
          const dernier = blocs.at(-1);
          if (!dernier || i > dernier.fin + 1) blocs.push({ debut: i, fin: i });
          else dernier.fin = i;
        } else if (blocs.length === 1 && Math.min(r, g, b) > 170) trait = true;
      }
      if (
        trait &&
        blocs.length === 2 &&
        blocs.every((b) => b.fin - b.debut > h * 0.095) &&
        blocs[1].fin - blocs[0].debut > h * 0.38 &&
        blocs[1].fin - blocs[0].debut < h * 0.56 &&
        blocs[1].debut - blocs[0].fin < h * 0.06
      )
        bons++;
    }
    if (bons < hauteur * 0.6) return false;
  }
  return true;
}

// Quand le pot est figuré par une pile de jetons, rechercher une icône
// compacte à côté d'un seul groupe de chiffres, juste au-dessus du tableau.
// Les mises des sièges, le jackpot et le minuteur sont hors de cette bande.
export function zoneJetons(ctx, zone) {
  if (zone.bordTableau == null || zone.tableau.length < 3) return null;
  const h = zone.echelle;
  const x = Math.round(zone.centre - 1.6 * h),
    y = Math.round(zone.heroY + (zone.bordTableau - 0.65) * h);
  const w = Math.round(3.2 * h),
    l = Math.round(0.56 * h);
  if (x < 0 || y < 0 || x + w > ctx.canvas.width || y + l > ctx.canvas.height) return null;
  const { data } = ctx.getImageData(x, y, w, l);
  const groupes = [];
  for (let u = 0; u < w; u++) {
    let haut = l,
      bas = 0,
      n = 0;
    for (let v = 0; v < l; v++) {
      const i = 4 * (u + v * w);
      if (Math.min(data[i], data[i + 1], data[i + 2]) < 175) continue;
      haut = Math.min(haut, v);
      bas = v;
      n++;
    }
    if (n < 2) continue;
    let g = groupes.at(-1);
    if (!g || u - g.fin > h * 0.075) {
      g = { debut: u, haut: l, bas: 0, n: 0 };
      groupes.push(g);
    }
    g.fin = u;
    g.haut = Math.min(g.haut, haut);
    g.bas = Math.max(g.bas, bas);
    g.n += n;
  }
  if (groupes.length !== 2) return null;
  const [pile, prix] = groupes;
  const largeurPile = pile.fin - pile.debut + 1,
    ph = pile.bas - pile.haut + 1;
  // Deux piles voisines fusionnent quand l'espace entre elles est petit.
  // Rechercher le premier disque et vérifier aussi le second.
  const double =
    largeurPile >= h * 0.28 && largeurPile <= h * 0.39 && largeurPile / ph >= 1.55 && largeurPile / ph < 2.5;
  const pw = double ? Math.floor(largeurPile / 2) : largeurPile;
  const cw = prix.fin - prix.debut + 1,
    ch = prix.bas - prix.haut + 1;
  if (
    pw < h * 0.08 ||
    pw > h * 0.25 ||
    ph < h * 0.08 ||
    ph > h * 0.25 ||
    pw / ph < 0.6 ||
    pw / ph > 1.55 ||
    pile.n < 0.22 * largeurPile * ph ||
    cw < h * 0.05 ||
    cw > h * 0.58 ||
    ch < h * 0.085 ||
    ch > h * 0.2 ||
    Math.abs(pile.haut + pile.bas - prix.haut - prix.bas) > h * 0.12 ||
    prix.debut - pile.fin < h * 0.12 ||
    prix.debut - pile.fin > h * 0.4
  )
    return null;
  // Le disque plein s'étale dans le tiers supérieur de la pile. Les
  // tranches du bas ne forment que de petites bandes discontinues.
  let disque = 0,
    voisin = 0,
    bords = 0;
  for (let v = pile.haut; v <= pile.bas; v++) {
    let clairs = 0,
      suite = 0,
      largeur = 0;
    for (let u = pile.debut; u < pile.debut + pw; u++) {
      const i = 4 * (u + v * w);
      if (Math.min(data[i], data[i + 1], data[i + 2]) >= 175) {
        clairs++;
        largeur = Math.max(largeur, ++suite);
      } else suite = 0;
    }
    if (double) {
      let n = 0;
      for (let u = pile.debut + pw; u <= pile.fin; u++) {
        const i = 4 * (u + v * w);
        if (Math.min(data[i], data[i + 1], data[i + 2]) >= 175) n++;
      }
      if (n > pw * 0.55) voisin++;
    }
    const position = (v - pile.haut) / ph;
    if (position < 0.55 && largeur >= pw * 0.65) disque++;
    if (position > 0.6 && clairs >= pw * 0.15 && clairs <= pw * 0.49 && largeur < pw * 0.43) bords++;
  }
  if (disque < ph * 0.18 || bords < ph * 0.12 || (double && voisin < ph * 0.2)) return null;
  return { x: x + (prix.debut + prix.fin) / 2, y: y + (prix.haut + prix.bas) / 2, h: ch * 1.12 };
}
