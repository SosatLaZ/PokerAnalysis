import { objets, carteSurImage } from './poker-master.js';
import { lireEcran } from '../src/analyse/ecran.js';
import { conseilTwister } from '../src/analyse/twister.js';
import { repererEventails, lireEventail, lireFaceDouble, profilCompact } from './eventail.js';
import { apprendreDisposition, creerCalibrage, relireMontants, zonesDeReprise } from './calibrage.js';
import { deuxSiegesActifs, filtrerBoutons, luminosite, relireTitre, zoneJetons } from './indices.js';

let id = 0;
export function reconnaitreTexte(ocr, signal) {
  return new Promise((resolve, reject) => {
    const hote = window.chrome?.webview,
      n = ++id;
    if (!hote) return reject(Error('La lecture Twister nécessite l’application Windows.'));
    const finir = (e) => {
      if (e && e.data.ocrId !== n) return;
      clearTimeout(timer);
      signal.removeEventListener('abort', annuler);
      hote.removeEventListener('message', finir);
      if (Array.isArray(e?.data.mots)) resolve(e.data.mots);
      else reject(Error('OCR Windows indisponible ou trop lent.'));
    };
    const annuler = () => finir();
    const timer = setTimeout(annuler, 2400);
    hote.addEventListener('message', finir);
    signal.addEventListener('abort', annuler, { once: true });
    hote.postMessage({ ocr, id: String(n) });
  });
}

// À la distribution initiale il peut y avoir une seule carte exposée par
// siège. Ce triangle ne représente ni les cartes privées ni le flop.
export function distribution(lignes) {
  const cartes = lignes.filter((l) => l.length === 1).flat();
  for (const a of cartes) {
    const b = cartes.find(
      (c) =>
        c.x - a.x > 6.6 * a.h &&
        c.x - a.x < 8.6 * a.h &&
        Math.abs(c.y - a.y) < a.h * 0.15 &&
        Math.abs(c.h - a.h) < a.h * 0.12,
    );
    if (!b) continue;
    const bas = cartes.find(
      (c) =>
        Math.abs(c.x - (a.x + b.x) / 2) < a.h * 0.35 &&
        c.y - a.y > 2.55 * a.h &&
        c.y - a.y < 3.45 * a.h &&
        Math.abs(c.h - a.h) < 0.18 * a.h,
    );
    if (bas) return bas;
  }
}

// À l'abattage le badge recouvre les grands signes. Les deux cartes droites
// se touchent. Reconnaître séparément les coins du grand rectangle inférieur.
function pairesJointes(im, rects, verifier) {
  const candidats = [];
  for (const rect of rects) {
    const { w, h, x, y } = rect;
    if (rect.type !== 1 || h < 60 || w / h < 1.17 || w / h > 1.31) continue;
    const preuves = verifier ? [] : undefined;
    const main = [-1, 1].map((sens, i) => {
      const preuve = preuves && (preuves[i] = { rangs: [], masques: [] });
      return lireFaceDouble(im, { x: x + (sens * (w - h * 0.69)) / 2, y, w: h * 0.69, h }, preuve, true);
    });
    if (main.every(Boolean)) candidats.push({ x, y, h, main, preuves });
  }
  return candidats;
}

// Recherche géométrique sans coordonnées absolues, face claire et symboles
// au centre ou dans le coin. Un seul couple de cartes privées est accepté.
export function localiserTwister(im, verifier = false) {
  const preuves = verifier ? [] : undefined;
  const rects = objets(im);
  const eventails = repererEventails(im, rects);
  const faces = rects.filter((c) => c.type === 1 && c.w >= 32 && c.w / c.h > 0.54 && c.w / c.h < 0.84);
  const lignes = [];
  for (const c of faces.sort((a, b) => a.x - b.x)) {
    const ligne = lignes.find(
      (l) =>
        Math.abs(l[0].y - c.y) < 0.13 * c.h && Math.abs(l[0].w - c.w) < 0.16 * c.w && c.x - l.at(-1).x < 1.6 * c.w,
    );
    if (ligne) ligne.push(c);
    else lignes.push([c]);
  }
  const paires = lignes.filter((l) => l.length === 2 && l[0].w >= 46);
  const jointes = pairesJointes(im, rects, verifier);
  const n = paires.length + eventails.length + jointes.length;
  if (!n) {
    const carte = distribution(lignes);
    if (carte) return cadrer(im, { ...carte, main: [], tableau: [], phase: 'distribution' });
  }
  if (n !== 1)
    throw Error(
      n ? 'Plusieurs mains visibles · Partage une seule table' : 'Recherche des deux cartes · Agrandis la table',
    );
  const main = paires[0],
    eventail = eventails[0];
  const joint = jointes[0];
  if (joint && preuves) preuves.push(...joint.preuves);
  const h = joint?.h ?? (eventail ? eventail.w * 0.72 : main[0].h);
  const x = joint?.x ?? (eventail ? eventail.x : (main[0].x + main[1].x) / 2);
  const y = joint?.y ?? (eventail ? eventail.y : main[0].y);
  const haut = lignes.filter(
    (l) => l !== main && l[0].y < y - 0.65 * h && l[0].y > y - 4.2 * h && l.some((c) => Math.abs(c.x - x) < 2.7 * h),
  );
  // Deux faces claires séparées d'une autre par un emplacement grisé
  // peuvent être les cartes gagnantes du tableau à l'abattage.
  if (
    main &&
    lignes.some(
      (l) =>
        l !== main &&
        l.some((c) => Math.abs(c.y - y) < 0.2 * h && Math.abs(c.h - h) < 0.2 * h && Math.abs(c.x - x) < 4.2 * h),
    )
  ) {
    return cadrer(im, { x, y, h, main: [], tableau: [], finPossible: true });
  }
  if (haut.length > 1 || (haut.length && ![3, 4, 5].includes(haut[0].length)))
    throw Error('Cartes communes incomplètes');
  const lire = (c, i) => {
    const preuve = preuves && { rangs: [], masques: [] };
    const double = lireFaceDouble(im, c, preuve);
    if (double) {
      if (preuves) preuves[haut[0]?.includes(c) ? i + 2 : i] = preuve;
      return double;
    }
    try {
      return carteSurImage(im, c);
    } catch {
      try {
        return carteSurImage(im, c, true);
      } catch {
        throw Error((haut[0]?.includes(c) ? 'Tableau' : 'Main') + ' · Carte ' + (i + 1) + ' illisible');
      }
    }
  };
  return cadrer(im, {
    main: joint?.main ?? (eventail ? lireEventail(im, eventail, preuves) : main.map(lire)),
    phase: joint ? 'abattage' : eventail && profilCompact(im, eventail) ? 'attente' : undefined,
    tableau: (haut[0] || []).map(lire),
    preuves,
    bordTableau: haut.length ? (haut[0][0].y - haut[0][0].h / 2 - y) / h : null,
    h,
    x,
    y,
    incline: !!eventail,
  });
}

function cadrer(image, zone) {
  const { x, y, h, incline } = zone;
  const rayon = incline ? 4.5 : 7;
  const gauche = Math.max(0, Math.round(x - rayon * h)),
    top = Math.max(0, Math.round(y - (incline ? 4.5 : 6.5) * h));
  return {
    ...zone,
    gauche,
    top,
    w: Math.min(image.width - gauche, Math.round(x + rayon * h) - gauche),
    hauteur: Math.min(image.height - top, Math.round(y + 2.9 * h) - top),
  };
}

// Le repère n'est qu'un raccourci de recherche. Les valeurs du coup sont
// toujours relues. Conserver la grille de pixels pairs utilisée par objets().
export function suivreTable(canvas, ctx, suivi) {
  const r = suivi?.repere;
  let zone;
  if (r && r.largeur === canvas.width && r.hauteur === canvas.height) {
    const gauche = Math.max(0, 2 * Math.floor((r.x - 4 * r.h) / 2));
    const top = Math.max(0, 2 * Math.floor((r.y - 5.3 * r.h) / 2));
    const w = Math.min(canvas.width - gauche, Math.ceil(r.x + 4 * r.h) - gauche);
    const h = Math.min(canvas.height - top, Math.ceil(r.y + 1.6 * r.h) - top);
    try {
      const z = localiserTwister(ctx.getImageData(gauche, top, w, h), !!suivi?.verifier);
      const x = z.x + gauche,
        y = z.y + top;
      if (Math.hypot(x - r.x, y - r.y) < 0.45 * r.h && Math.abs(z.h - r.h) < 0.1 * r.h && z.incline === r.incline)
        zone = cadrer(canvas, { ...z, x, y });
    } catch {
      /* Carte masquée, zoom ou déplacement. Réessayer sur toute la surface. */
    }
  }
  if (!zone) zone = localiserTwister(ctx.getImageData(0, 0, canvas.width, canvas.height), !!suivi?.verifier);
  if (suivi) {
    const { x, y, h, incline } = zone;
    suivi.repere = { x, y, h, incline, largeur: canvas.width, hauteur: canvas.height };
  }
  return zone;
}

export async function verifierSymboles(zone, suivi) {
  if (!zone.preuves?.length) return;
  const indices = zone.preuves.map((p) => p?.indice);
  const exiger = zone.preuves.map((p) => p?.confirmer);
  const teintes = zone.preuves.map((p) => p?.couleur);
  const masques = Array.from(zone.preuves, (p) => p?.masques || []);
  delete zone.preuves;
  const cle = JSON.stringify(masques);
  if (suivi.contours?.cle !== cle) {
    const { symboles } = await suivi.verifier(masques, 'symboles');
    if (!Array.isArray(symboles) || symboles.length !== masques.length)
      throw Error('Vérification Python indisponible');
    suivi.contours = { cle, symboles };
  }
  const cartes = [...zone.main, ...zone.tableau];
  // Exiger une famille distinctive corroborée avant de résoudre une forme
  // manquante par couleur. Un thème bicolore ou inversé conserve ses formes.
  const accords = teintes.map(
    (t, i) => t && t === (cartes[i][1] === '?' ? suivi.contours.symboles[i] : cartes[i][1]),
  );
  const quatre =
    teintes.some((t, i) => accords[i] && (t === 'c' || t === 'd')) &&
    !teintes.some((t, i) => t && !accords[i] && (cartes[i][1] !== '?' || suivi.contours.symboles[i]));
  suivi.couleurs = 0;
  let controles = 0;
  for (const [i, s] of suivi.contours.symboles.entries()) {
    const c = cartes[i];
    if (!c) continue;
    if (s && /^[cdhs]$/.test(s)) {
      if ((c[1] !== '?' && c[1] !== s) || (indices[i] && indices[i] !== s))
        throw Error('Symbole contradictoire · Nouvelle lecture');
      cartes[i] = c[0] + s;
      controles++;
    } else if (c[1] === '?') {
      const t = teintes[i];
      if (exiger[i] || !quatre || !t || (indices[i] && indices[i] !== t))
        throw Error('Symbole incomplet · Nouvelle lecture');
      cartes[i] = c[0] + t;
    }
    if (teintes[i] === cartes[i][1]) suivi.couleurs++;
  }
  if (new Set(cartes).size !== cartes.length) throw Error('Carte en double · Nouvelle lecture');
  zone.main = cartes.slice(0, 2);
  zone.tableau = cartes.slice(2);
  suivi.controles = controles;
}

// N'accepter que les extensions du tableau déjà confirmé. Ne jamais
// transformer la disparition temporaire d'un flop en nouvelle décision préflop.
export function avancerMain(precedent, s) {
  const main = [...s.main].sort((a, b) => a - b).join('/');
  const ancien = precedent?.main === main ? precedent : null;
  if (ancien && (ancien.tableau.some((c, i) => s.tableau[i] !== c) || s.pot < ancien.pot))
    throw Error('Coup incohérent · Nouvelle lecture du tableau et du pot');
  const etapes = ancien ? ancien.etapes.slice() : [];
  const etape = { rue: s.rue, pot: s.pot };
  if (etapes.at(-1)?.rue === s.rue) etapes[etapes.length - 1] = etape;
  else etapes.push(etape);
  return { main, tableau: s.tableau.slice(), pot: s.pot, etapes };
}

// Ignorer uniquement les chiffres d'une horloge identifiée par l'OCR dans
// l'en-tête. Les blindes, les sièges et les boutons restent contrôlés.
export function horloges(mots, largeur, hauteur) {
  const entete = mots.filter((m) => m.y + m.h < hauteur * 0.25 && m.w < largeur * 0.14 && m.h < hauteur * 0.07);
  const rects = [];
  for (const m of entete) {
    let debut = m;
    if (/^:[0-5]\d$/.test(m.t)) {
      const minutes = entete.filter(
        (n) =>
          /^\d{1,2}$/.test(n.t) &&
          Math.abs(n.y - m.y) < 0.25 * m.h &&
          n.x + n.w <= m.x + 1 &&
          m.x - n.x - n.w < m.h * 0.4,
      );
      if (minutes.length !== 1) continue;
      debut = minutes[0];
    } else if (!/^\d{1,2}:[0-5]\d$/.test(m.t)) continue;
    // L'OCR encadre l'encre du chiffre 1 plus étroitement que celle du 0.
    // Prévoir ce débordement sans recouvrir un autre mot de l'en-tête.
    const dx = Math.ceil(m.h * 0.3),
      dy = Math.ceil(m.h * 0.15);
    const x = Math.floor(debut.x) - dx,
      y = Math.floor(Math.min(debut.y, m.y)) - dy;
    const w = Math.ceil(m.x + m.w) - x + dx,
      h = Math.ceil(Math.max(m.y + m.h, debut.y + debut.h)) - y + dy;
    if (
      entete.some(
        (n) =>
          n !== m && n !== debut && n.x < x + w && n.x + n.w > x && n.y < y + h && n.y + n.h > y && /\d/.test(n.t),
      )
    )
      continue;
    if (w < largeur * 0.14 + 2 * dx) rects.push({ x, y, w, h });
  }
  return rects;
}

// Comparaison exacte, sans compresser toute la table en PNG à chaque trame.
// Les seules différences admises sont dans une horloge déjà localisée.
export function memesPixels(a, b, largeur, temps = []) {
  if (!a || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    const x = i % largeur,
      y = Math.floor(i / largeur);
    if (!temps.some((t) => x >= t.x && x < t.x + t.w && y >= t.y && y < t.y + t.h)) return false;
  }
  return true;
}

function lignesTexte(mots) {
  const groupes = [];
  for (const m of mots.filter((m) => m.t.trim()).sort((a, b) => a.y - b.y)) {
    const y = m.y + m.h / 2;
    const g = groupes.find((g) => Math.abs(g.y - y) < 0.6 * m.h);
    if (g) g.mots.push(m);
    else groupes.push({ y, mots: [m] });
  }
  return groupes.map((g) => ({
    y: g.y,
    mots: g.mots,
    t: g.mots
      .sort((a, b) => a.x - b.x)
      .map((m) => m.t)
      .join(' ')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase(),
  }));
}

const milieuX = (m) => m.x + m.w / 2;
const milieuY = (m) => m.y + m.h / 2;

// Certains boutons portent un montant sur une deuxième ligne. Conserver
// le rectangle du libellé et du montant pour comparer les centres des boutons.
function montantAligne(lignes, nom, motif, echelle, reperes) {
  const ligne = lignes.filter((l) => motif.test(l.t));
  if (!ligne.length) return undefined;
  if (ligne.length !== 1) throw Error('Plusieurs montants possibles · ' + nom);
  const l = ligne[0];
  const idx = l.mots.findIndex((m) => motif.test(m.t.toLowerCase()));
  if (idx < 0) return undefined;
  let m = l.mots[idx];
  if (!m.w || !m.h) return undefined;
  const suite = l.mots[idx + 1];
  if (/^pot$/i.test(m.t) && /^total[:=]?$/i.test(suite?.t) && suite.x - m.x - m.w < m.h) {
    m = { ...m, w: suite.x + suite.w - m.x, total: true };
  }
  const candidats = lignes
    .filter((autre) => autre !== l)
    .flatMap((autre) => autre.mots)
    .filter(
      (n) =>
        milieuY(n) > milieuY(m) + m.h * 0.6 &&
        milieuY(n) - milieuY(m) <= Math.min(echelle * 0.43, m.h * 2.35) &&
        Math.abs(milieuX(n) - milieuX(m)) < Math.max(m.w * 0.55, m.h * 1.2),
    );
  if (reperes) reperes[nom] = { mot: m, candidats };
  if (candidats.length === 1 && /^(bet|miser|mise)$/i.test(m.t) && /^(all[- ]?in|tapis)$/i.test(candidats[0].t))
    return { libelle: m, prix: candidats[0], tapis: true };
  if (candidats.length !== 1 || !/^[1-9]\d{0,5}$/.test(candidats[0].t)) return undefined;
  const prix = candidats[0];
  return { valeur: Number(prix.t), libelle: m, prix };
}

function boutonsCompatibles(bas, check, colonne) {
  const simple = check ? /\b(check|parole|checker)\b/ : /\b(fold|coucher|passer)\b/;
  const compose = check ? /\b(bet|miser|mise)\b/ : /\b(suivre|payer|call)\b/;
  const actions = bas.map((l) => l.t).join(' ');
  if (actions.match(new RegExp(simple, 'g'))?.length !== 1 || actions.match(new RegExp(compose, 'g'))?.length !== 1)
    return false;
  if (bas.some((l) => simple.test(l.t) && compose.test(l.t))) return true;
  if (!colonne) return false;
  const voisin = bas.flatMap((l) => l.mots).find((m) => simple.test(m.t.toLowerCase()));
  const { libelle, prix } = colonne;
  if (!voisin?.w || !voisin.h || Math.abs(milieuX(voisin) - milieuX(libelle)) <= (voisin.w + libelle.w) / 2)
    return false;
  // Une ligne centrée à côté de deux lignes. Une action dans le journal
  // ou sur une autre rangée ne doit pas compter comme un bouton disponible.
  const centre = (libelle.y + prix.y + prix.h) / 2;
  return Math.abs(milieuY(voisin) - centre) <= 0.55 * Math.max(voisin.h, libelle.h);
}

// « 1 200 » dans un bouton est ambigu. « 10 » et « 120 » au pied de deux
// boutons distincts sont deux prix. Le texte concaténé perd cet espacement.
function millierAmbigu(ligne) {
  return ligne.mots.some((m, i) => {
    if (/\d\s+\d{3}\b/.test(m.t)) return true;
    const suite = ligne.mots[i + 1];
    if (!suite || !/\d$/.test(m.t) || !/^\d{3}\b/.test(suite.t)) return false;
    return !m.w || suite.x - m.x - m.w <= 1.5 * Math.max(m.h, suite.h);
  });
}

function raccourcis(l, zone) {
  return (
    l.y >= zone.heroY - zone.echelle * 0.25 &&
    /\b(?:x\d|all[ -]?in\b|tapis\b)/.test(l.t) &&
    /\bpot\b/.test(l.t) &&
    !/\b(?:pot total|call|suivre|payer|check|parole|fold|coucher|passer)\b/.test(l.t)
  );
}
function unique(lignes, exp) {
  const values = lignes.flatMap((l) => [...l.t.matchAll(exp)].map((m) => Number(m[1])));
  if (values.length > 1) throw Error('Plusieurs montants possibles · Partage une seule table');
  return values[0];
}

// Une annonce de changement de niveau peut rester à l’écran toute la main.
// Accepter seulement un couple explicitement identifié et sans concurrence.
export function blindesCourantes(lignes) {
  const montants = new Set();
  for (const [i, { t }] of lignes.entries()) {
    const annonce = /\b(?:prochain\w*|suivant\w*|next|dans|in\s+\d+)\b|\d+:\d{2}/;
    if (annonce.test(t) || annonce.test(lignes[i - 1]?.t || '')) continue;
    const motif = /\b(?:blindes?|blinds?|niveau|level)\s*:?\s*(\d+)\s*[/\-]\s*(\d+)\b(?![.,]\d)/g;
    for (const [, petite, grosse] of t.matchAll(motif)) {
      if (+petite <= 0 || +petite >= +grosse || !Number.isSafeInteger(+grosse)) return {};
      montants.add(petite + '/' + grosse);
    }
  }
  if (montants.size !== 1) return {};
  const [pb, bb] = [...montants][0].split('/').map(Number);
  return { pb, bb };
}

// Sur les interfaces qui placent l'action sous le nom, ne retenir que
// l'association non ambiguë d'un libellé et d'un pseudo dans le même siège.
export function lireSieges(zone, mots) {
  const gestes = {
    raise: 'raise',
    relance: 'raise',
    bet: 'bet',
    mise: 'bet',
    check: 'check',
    parole: 'check',
    suit: 'call',
    call: 'call',
    fold: 'fold',
    couche: 'fold',
    tapis: 'allin',
  };
  const resultat = [];
  for (const sens of [-1, 1]) {
    const region = mots.filter(
      (m) =>
        m.y > zone.echelle * 0.55 &&
        m.y < zone.heroY - zone.echelle * 0.7 &&
        sens * (m.x + m.w / 2 - zone.centre) > zone.echelle * 1.1,
    );
    const candidats = region.filter((m) =>
      Object.hasOwn(
        gestes,
        m.t
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase(),
      ),
    );
    if (candidats.length !== 1) continue;
    const a = candidats[0];
    const possibles = region.filter(
      (m) =>
        m !== a &&
        m.y < a.y &&
        a.y - m.y < zone.echelle * 1.35 &&
        Math.abs(m.x + m.w / 2 - a.x - a.w / 2) < zone.echelle * 0.65 &&
        /^[\p{L}][\p{L}\p{N}_.-]{2,23}$/u.test(m.t) &&
        !/^(dealer|blindes?|joueurs?|players?|pot|twister|hero|toi|stack|chips|jetons|effectif|btn|fold|allin|niveau|blinds?)$/i.test(
          m.t,
        ),
    );
    if (possibles.length !== 1) continue;
    const action =
      gestes[
        a.t
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
      ];
    resultat.push({ pseudo: possibles[0].t, action, actif: action !== 'fold' });
  }
  return new Set(resultat.map((j) => j.pseudo)).size === resultat.length ? resultat : [];
}

export function lireTwister(zone, mots, reperes) {
  const lignes = lignesTexte(mots);
  const bas = lignes.filter((l) => l.y > zone.heroY + zone.echelle * 0.38 && !raccourcis(l, zone));
  const jeu = lignes.filter((l) => l.y < zone.heroY + zone.echelle * 0.38);
  const texte = lignes.map((l) => l.t).join(' | ');
  if (/\b(?:joueurs|players)\s*:?\s*[4-9]\b/.test(texte))
    throw Error('Plus de trois joueurs · Choisis le mode adapté');
  if (!zone.tableau.length && /\b(flop|turn|river|riviere|tournant)\b/.test(texte))
    throw Error('Tableau manquant · Conseil suspendu');
  const actions = bas.map((l) => l.t).join(' ');
  if (/main suivante|next hand|showdown|remporte|gagne avec|wins with/.test(texte))
    throw Error('Main terminée · En attente de la prochaine distribution');
  if (zone.finPossible) throw Error('Tableau partiellement masqué · En attente de la prochaine image');
  if (/check\s*\/\s*fold/.test(actions)) throw Error('Présélection · En attente de ton tour');
  if (/pot annexe|side pot|sit out|attente de/.test(texte))
    throw Error('Fin de main ou situation non prise en charge');
  if (
    /[€$]|\d[.,]\d|\d\s*bb\b/.test(actions) ||
    bas.some(millierAmbigu) ||
    /\bpot(?: total)?\s*[:=]?\s*(?:[€$]|\d+[.,]\d|\d+\s*(?:bb\b|[€$]))/.test(texte)
  )
    throw Error('Montants à vérifier · Jetons entiers uniquement');
  const check = /\b(check|parole|checker)\b/.test(actions);
  const fold = /\b(fold|coucher|passer)\b/.test(actions);
  const bet = /\b(bet|miser|mise)\b/.test(actions);
  for (const l of bas) {
    const j = l.mots.findIndex((m) => /^(?:suivre|payer|call)[:=]?$/i.test(m.t));
    if (j < 0) continue;
    const prix = l.mots[j + 1],
      bouton = l.mots[j];
    if (prix && /^\d/.test(prix.t) && prix.x - bouton.x - bouton.w > 1.6 * bouton.h)
      throw Error('Prix éloigné du bouton · Conseil suspendu');
  }
  const prixEnLigne = unique(bas, /\b(?:suivre|payer|call)\s*[:=]?\s*(\d+)\b/g);
  const colonne =
    prixEnLigne == null
      ? montantAligne(
          bas,
          'Prix',
          check ? /\b(bet|miser|mise)\b/ : /\b(suivre|payer|call)\b/,
          zone.echelle,
          check ? null : reperes,
        )
      : undefined;
  // Identifier les deux zones avant de signaler un prix absent, pour les
  // relire ensemble lorsque les deux montants sont mal contrastés.
  const zonePot = jeu.filter((l) => !raccourcis(l, zone));
  const pot =
    unique(zonePot, /\bpot(?: total)?\s*[:=]?\s*(\d+)\b(?![.,]\d|\s*bb\b|\s+\d{3}\b)/g) ??
    montantAligne(zonePot, 'Pot', /\bpot\b/, zone.echelle, reperes)?.valeur ??
    zone.potJetons;
  const call = prixEnLigne ?? (check ? undefined : colonne?.valeur);
  if (fold && !call && /\b(suivre|payer|call)\b/.test(actions))
    throw Error('Prix à suivre illisible · Affiche le bas des boutons en entier');
  if (check ? fold || /\b(suivre|payer|call)\b/.test(actions) || !bet : !fold || !call)
    throw Error('En attente de boutons actifs lisibles');
  if (!boutonsCompatibles(bas, check, colonne))
    throw Error('Boutons de jeu incertains · Garde toute la rangée visible');
  if (!pot) throw Error('Pot illisible · Affiche le montant en jetons');
  const { pb, bb } = blindesCourantes(jeu);
  const nb = unique(jeu, /\b(?:joueurs? en jeu|joueurs? actifs?|players? in hand|active players?)\s*:?\s*([23])\b/g);
  const total = unique(jeu, /\b(?:joueurs|players)\s*:?\s*([23])\b/g);
  const stack = unique(jeu, /\b(?:effectif|effective stack)\s*:?\s*(\d+)\b/g);
  const position = texte.match(/\b(?:toi|you|hero|moi)\s*[:·-]?\s*(btn|sb|bb|pb|gb)\b/)?.[1];
  const pos = { btn: 'BTN', sb: 'SB', bb: 'BB', pb: 'SB', gb: 'BB' }[position];
  const prix = call || 0;
  let ligne,
    actif = nb;
  if (!zone.tableau.length && bb > pb && pb > 0) {
    if (pot === pb + bb && ((pos === 'BTN' && prix === bb && total === 3) || (pos === 'SB' && prix === bb - pb))) {
      ligne = 'ouvrir';
      actif = pos === 'BTN' ? 3 : 2;
    } else if (pos === 'BB' && pot === bb * 2 && !prix) {
      ligne = 'limpSB';
      actif = 2;
    } else if (pos === 'BB' && prix >= bb && pot === bb * 2 + prix) {
      ligne = 'raiseSB';
      actif = 2;
    } else if (pos === 'SB' && prix + pb >= bb * 2 && pot === prix + 2 * pb + bb && total === 3) {
      ligne = 'raiseBTN';
      actif = 3;
    }
  }
  if (zone.deuxSieges && /\b(twister|spin|expresso)\b/.test(texte)) {
    if (actif && actif !== 3) throw Error('Sièges et nombre de joueurs incompatibles');
    actif = 3;
  }
  if ((nb && actif !== nb) || (total && actif > total)) throw Error('Nombre de joueurs incompatible avec les mises');
  if (!actif && total === 2) actif = 2;
  if (!actif && !/\b(twister|spin|expresso)\b/.test(texte) && total !== 3)
    throw Error('Format incertain · Affiche le titre et les sièges');
  const s = lireEcran({
    etat: 'decision',
    main: zone.main,
    tableau: zone.tableau,
    pot,
    aSuivre: prix,
    unite: 'jetons',
    adversaires: actif ? actif - 1 : 2,
    actions: check ? ['check', 'bet'] : ['fold', 'call'],
  });
  s.nombreIncertain = !actif;
  if (colonne?.tapis) s.tapisSelectionne = true;
  s.siegesLus = lireSieges(zone, mots);
  if (!s.tableau.length && pot > 0 && pos === 'SB' && ligne === 'raiseBTN')
    s.blindes = { petite: pb, grosse: bb, relance: prix + pb, complement: prix + pb - bb };
  s.contexteTwister = { position: pos, pb: pb || null, bb: bb || null, stack, total, actif, ligne };
  if (pos && stack && bb && pb && total && ligne) {
    const { d } = conseilTwister({
      main: s.main,
      tableau: s.tableau,
      duel: total === 2,
      position: pos,
      bb,
      pb,
      stack,
      ligne,
      total: prix + (pos === 'SB' ? pb : bb),
    });
    const autorise = ['suit', 'couche'].includes(d.action)
      ? !check
      : d.action === 'parole'
        ? check
        : /\b(relancer|raise|tapis|all.in)\b/.test(actions);
    if (autorise) {
      if (['relance', 'tapis'].includes(d.action)) s.actions.push('raise');
      s.decisionTwister = { action: d.action, titre: d.titre, raisons: d.raisons };
    }
  }
  return s;
}

export async function analyserTwister(canvas, ctx, signal, ocr = reconnaitreTexte, video, detecte, suivi) {
  const zone = suivreTable(canvas, ctx, suivi);
  if (suivi) suivi.controles = suivi.couleurs = 0;
  if (zone.phase || zone.finPossible) suivi?.changement?.();
  await verifierSymboles(zone, suivi);
  if (signal?.aborted) throw signal.reason;
  if (!zone.finPossible) detecte?.(zone);
  if (zone.phase) {
    if (suivi) suivi.pixels = null;
    return { etat: 'attente', raison: zone.phase, main: zone.main, tableau: zone.tableau };
  }
  const image = document.createElement('canvas');
  const k = Math.min(1.7, 1750 / zone.w, 1350 / zone.hauteur);
  image.width = Math.round(zone.w * k);
  image.height = Math.round(zone.hauteur * k);
  const dessin = image.getContext('2d', { willReadFrequently: true });
  dessin.drawImage(canvas, zone.gauche, zone.top, zone.w, zone.hauteur, 0, 0, image.width, image.height);
  const largeur = image.width,
    hauteur = image.height;
  const pixels = suivi && new Uint32Array(dessin.getImageData(0, 0, largeur, hauteur).data.buffer);
  // Réutiliser uniquement deux lectures déjà confirmées sur des pixels
  // identiques. La comparaison porte aussi sur les prix et les boutons.
  const cle = JSON.stringify([
    zone.main,
    zone.tableau,
    zone.x,
    zone.y,
    zone.h,
    zone.top,
    zone.gauche,
    largeur,
    hauteur,
  ]);
  const identique = suivi && suivi.cle === cle && memesPixels(suivi.pixels, pixels, largeur, suivi.horloges);
  if (identique && suivi.n >= 2 && performance.now() - suivi.instant < 1200) return structuredClone(suivi.situation);
  if (suivi && !identique) {
    if (suivi.pixels) suivi.changement?.();
    suivi.pixels = null;
  }
  const png = image.toDataURL('image/png').split(',')[1];
  const brut = await ocr(png, signal);
  const temps = horloges(brut, largeur, hauteur);
  if (signal?.aborted) throw signal.reason;
  const cadre = { ...zone, centre: (zone.x - zone.gauche) * k, heroY: (zone.y - zone.top) * k, echelle: zone.h * k };
  cadre.deuxSieges = deuxSiegesActifs(dessin, cadre);
  const mots = filtrerBoutons((m) => luminosite(dessin, m), brut, cadre);
  const reperes = {};
  const calibrage = suivi && (suivi.calibrage ??= creerCalibrage());
  async function interpreter(lecture, mesures) {
    try {
      return lireTwister(cadre, lecture, mesures);
    } catch (e) {
      if (!/^Format incertain/.test(e.message)) throw e;
      const complets = await relireTitre(canvas, cadre, lecture, ocr, signal);
      if (signal?.aborted) throw signal.reason;
      if (complets === lecture) throw e;
      return lireTwister(cadre, complets, mesures);
    }
  }
  let situation,
    reprise = false;
  try {
    situation = await interpreter(mots, reperes);
  } catch (e) {
    if (!/^(Prix à suivre illisible|Pot illisible)/.test(e.message)) throw e;
    const zones = zonesDeReprise(calibrage, cadre, reperes);
    const jetons = /^Pot illisible/.test(e.message) && !reperes.Pot ? zoneJetons(dessin, cadre) : null;
    if (jetons) zones.push(jetons);
    const corriges = await relireMontants(image, zones, mots, ocr, signal);
    if (signal?.aborted) throw signal.reason;
    if (!corriges) throw e;
    if (jetons) {
      const valeur = corriges.pop().t;
      const proches = mots.filter(
        (m) =>
          Math.abs(m.x + m.w / 2 - jetons.x) < jetons.h * 1.4 && Math.abs(m.y + m.h / 2 - jetons.y) < jetons.h * 0.65,
      );
      if (proches.some((m) => /\d/.test(m.t) && m.t !== valeur)) throw e;
      cadre.potJetons = Number(valeur);
    }
    situation = await interpreter(corriges);
    reprise = true;
  }
  if (video && !signal.aborted) {
    if (video.videoWidth !== canvas.width || video.videoHeight !== canvas.height)
      throw Error('Taille de la table modifiée');
    // Contrôler chaque bloc de la zone de décision après le retour de
    // l’OCR. Un coût modifié peut ne concerner que quelques pixels.
    const mini = document.createElement('canvas');
    mini.width = 360;
    mini.height = 200;
    const g = mini.getContext('2d', { willReadFrequently: true });
    const extrait = (source) => {
      g.drawImage(source, zone.gauche, zone.top, zone.w, zone.hauteur, 0, 0, 360, 200);
      for (const t of temps)
        g.clearRect(
          Math.floor((t.x * 360) / largeur),
          Math.floor((t.y * 200) / hauteur),
          Math.ceil((t.w * 360) / largeur) + 1,
          Math.ceil((t.h * 200) / hauteur) + 1,
        );
      return g.getImageData(0, 0, 360, 200).data;
    };
    // Le redimensionnement direct YUV → miniature et celui d’un canvas
    // RGBA n’ont pas le même filtrage. Passer par le même chemin vidéo
    // pour comparer deux images de la table, même sur un GPU intégré.
    const a = extrait(canvas);
    ctx.drawImage(video, 0, 0);
    const b = extrait(canvas);
    let changements = 0;
    for (let i = 0; i < a.length; i += 4)
      if (
        Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 100 &&
        ++changements >= 8
      )
        throw Error('Table en mouvement · Nouvelle lecture');
  }
  if (suivi) {
    suivi.reprise = reprise;
    if (!reprise) apprendreDisposition(calibrage, cadre, reperes);
    else calibrage.precedents = {};
    const concorde = identique && JSON.stringify(suivi.situation) === JSON.stringify(situation);
    Object.assign(suivi, {
      cle,
      pixels,
      horloges: temps,
      n: concorde ? suivi.n + 1 : 1,
      situation: structuredClone(situation),
      instant: performance.now(),
    });
  }
  return situation;
}
