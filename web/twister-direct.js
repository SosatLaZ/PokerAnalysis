import { objets, carteSurImage } from './poker-master.js';
import { lireEcran } from '../src/analyse/ecran.js';
import { conseilTwister } from '../src/analyse/twister.js';
import { repererEventails, lireEventail } from './eventail.js';
import { apprendreDisposition, creerCalibrage, relireMontants, zonesDeReprise } from './calibrage.js';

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

// Recherche géométrique sans coordonnées absolues, face claire et symboles
// au centre ou dans le coin. Un seul couple de cartes privées est accepté.
export function localiserTwister(im) {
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
  const n = paires.length + eventails.length;
  if (n !== 1)
    throw Error(
      n ? 'Plusieurs mains visibles · Partage une seule table' : 'Recherche des deux cartes · Agrandis la table',
    );
  const main = paires[0],
    eventail = eventails[0];
  const h = eventail ? eventail.w * 0.72 : main[0].h;
  const x = eventail ? eventail.x : (main[0].x + main[1].x) / 2;
  const y = eventail ? eventail.y : main[0].y;
  const haut = lignes.filter(
    (l) => l !== main && l[0].y < y - 0.65 * h && l[0].y > y - 4.2 * h && l.some((c) => Math.abs(c.x - x) < 2.7 * h),
  );
  if (haut.length > 1 || (haut.length && ![3, 4, 5].includes(haut[0].length)))
    throw Error('Cartes communes incomplètes');
  const lire = (c) => {
    try {
      return carteSurImage(im, c);
    } catch {
      return carteSurImage(im, c, true);
    }
  };
  return cadrer(im, {
    main: eventail ? lireEventail(im, eventail) : main.map(lire),
    tableau: (haut[0] || []).map(lire),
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
      const z = localiserTwister(ctx.getImageData(gauche, top, w, h));
      const x = z.x + gauche,
        y = z.y + top;
      if (Math.hypot(x - r.x, y - r.y) < 0.45 * r.h && Math.abs(z.h - r.h) < 0.1 * r.h && z.incline === r.incline)
        zone = cadrer(canvas, { ...z, x, y });
    } catch {
      /* Carte masquée, zoom ou déplacement. Réessayer sur toute la surface. */
    }
  }
  if (!zone) zone = localiserTwister(ctx.getImageData(0, 0, canvas.width, canvas.height));
  if (suivi) {
    const { x, y, h, incline } = zone;
    suivi.repere = { x, y, h, incline, largeur: canvas.width, hauteur: canvas.height };
  }
  return zone;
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
  return mots
    .filter(
      (m) =>
        /^\d{1,2}:\d{2}$/.test(m.t) && m.y + m.h < hauteur * 0.25 && m.w < largeur * 0.14 && m.h < hauteur * 0.07,
    )
    .map((m) => ({
      x: Math.floor(m.x) - 2,
      y: Math.floor(m.y) - 2,
      w: Math.ceil(m.w) + 4,
      h: Math.ceil(m.h) + 4,
    }));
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
  if (/main suivante|next hand|showdown|pot annexe|side pot|remporte|gagne avec|sit out|attente de/.test(texte))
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
    montantAligne(zonePot, 'Pot', /\bpot\b/, zone.echelle, reperes)?.valeur;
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
  detecte?.(zone);
  const image = document.createElement('canvas');
  const k = Math.min(1.7, 1750 / zone.w, 1350 / zone.hauteur);
  image.width = Math.round(zone.w * k);
  image.height = Math.round(zone.hauteur * k);
  const dessin = image.getContext('2d');
  dessin.drawImage(canvas, zone.gauche, zone.top, zone.w, zone.hauteur, 0, 0, image.width, image.height);
  const largeur = image.width,
    hauteur = image.height;
  const png = image.toDataURL('image/png').split(',')[1];
  const sansHorloge = (rects) => {
    if (!rects?.length) return null;
    for (const t of rects) dessin.clearRect(t.x, t.y, t.w, t.h);
    return image.toDataURL('image/png');
  };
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
  const identique = suivi && suivi.png === png && suivi.cle === cle;
  if (identique && suivi.n >= 2 && performance.now() - suivi.instant < 1200) return structuredClone(suivi.situation);
  if (suivi && !identique) {
    if (suivi.png && (suivi.cle !== cle || !suivi.fixe || sansHorloge(suivi.horloges) !== suivi.fixe))
      suivi.changement?.();
    suivi.png = null;
  }
  const mots = await ocr(png, signal);
  const temps = horloges(mots, largeur, hauteur);
  if (signal?.aborted) throw signal.reason;
  const cadre = { ...zone, centre: (zone.x - zone.gauche) * k, heroY: (zone.y - zone.top) * k, echelle: zone.h * k };
  const reperes = {};
  const calibrage = suivi && (suivi.calibrage ??= creerCalibrage());
  let situation,
    reprise = false;
  try {
    situation = lireTwister(cadre, mots, reperes);
  } catch (e) {
    if (!/^(Prix à suivre illisible|Pot illisible)/.test(e.message)) throw e;
    const zones = zonesDeReprise(calibrage, cadre, reperes);
    const corriges = await relireMontants(image, zones, mots, ocr, signal);
    if (signal?.aborted) throw signal.reason;
    if (!corriges) throw e;
    situation = lireTwister(cadre, corriges);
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
    if (temps.length) dessin.drawImage(canvas, zone.gauche, zone.top, zone.w, zone.hauteur, 0, 0, largeur, hauteur);
    Object.assign(suivi, {
      cle,
      png,
      horloges: temps,
      fixe: sansHorloge(temps),
      n: concorde ? suivi.n + 1 : 1,
      situation: structuredClone(situation),
      instant: performance.now(),
    });
  }
  return situation;
}
