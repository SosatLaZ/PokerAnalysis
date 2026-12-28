// Coordonnées relatives au libellé visible dans l'image courante. Le profil
// ne contient ni montant, ni cartes, ni texte OCR, ni capture.
const cle = 'poker-disposition-v1';
const pas = 110;
const tailles = [50, 60, 74];

export function creerCalibrage() {
  let profils = {};
  try {
    const stock = JSON.parse(localStorage.getItem(cle));
    if (stock && typeof stock === 'object' && !Array.isArray(stock))
      profils = Object.fromEntries(
        Object.entries(stock)
          .filter(([, p]) => valide(p))
          .slice(-24),
      );
  } catch {
    /* mémoire vive */
  }
  return { profils, precedents: {} };
}

function identifiant(type, mot, zone) {
  return [
    type,
    zone.incline ? 'incline' : 'droit',
    Math.round(((mot.x + mot.w / 2 - zone.centre) / zone.echelle) * 2),
    Math.round(((mot.y - zone.heroY) / zone.echelle) * 2),
  ].join('/');
}

function valide(p) {
  return p && Number.isFinite(p.dx) && Math.abs(p.dx) <= 0.5 && Number.isFinite(p.dy) && p.dy >= 1.4 && p.dy <= 2.7;
}

// Ajustement progressif à chaque nouvelle paire de lectures directes.
// Les montants obtenus par rattrapage ne servent jamais d'exemples.
export function apprendreDisposition(calibrage, zone, reperes) {
  const suivants = {};
  let modifie = false;
  for (const [type, { mot, candidats }] of Object.entries(reperes)) {
    if (candidats.length !== 1 || !/^[1-9]\d{0,5}$/.test(candidats[0].t)) continue;
    const n = candidats[0],
      id = identifiant(type, mot, zone);
    const mesure = { dx: (n.x + n.w / 2 - mot.x) / mot.w - 0.5, dy: (n.y + n.h / 2 - mot.y) / mot.h };
    if (!valide(mesure)) continue;
    const dernier = calibrage.precedents[id];
    suivants[id] = { ...mesure, texte: n.t };
    if (
      !dernier ||
      dernier.texte !== n.t ||
      Math.abs(dernier.dx - mesure.dx) > 0.1 ||
      Math.abs(dernier.dy - mesure.dy) > 0.2
    )
      continue;
    const p = calibrage.profils[id];
    if (valide(p) && Math.abs(p.dx - mesure.dx) < 0.025 && Math.abs(p.dy - mesure.dy) < 0.05) continue;
    const alpha = valide(p) && Math.abs(p.dx - mesure.dx) < 0.18 && Math.abs(p.dy - mesure.dy) < 0.32 ? 0.3 : 1;
    calibrage.profils[id] =
      alpha === 1 ? mesure : { dx: p.dx + alpha * (mesure.dx - p.dx), dy: p.dy + alpha * (mesure.dy - p.dy) };
    modifie = true;
  }
  calibrage.precedents = suivants;
  if (modifie) {
    calibrage.profils = Object.fromEntries(Object.entries(calibrage.profils).slice(-24));
    try {
      localStorage.setItem(cle, JSON.stringify(calibrage.profils));
    } catch {
      /* mémoire vive */
    }
  }
}

export function zonesDeReprise(calibrage, zone, reperes) {
  const zones = [];
  for (const [type, { mot, candidats }] of Object.entries(reperes)) {
    // Ne jamais écraser des chiffres, une décimale ou une unité déjà lus.
    if (candidats.length > 1 || candidats.some((n) => !/^\p{L}{1,5}$/u.test(n.t))) continue;
    const p = calibrage?.profils[identifiant(type, mot, zone)];
    const total = type === 'Pot' && mot.total;
    const { dx, dy } = valide(p) ? p : { dx: total ? 0.28 : 0, dy: total ? 2.16 : 1.94 };
    const x = mot.x + mot.w * (0.5 + dx),
      y = mot.y + mot.h * dy;
    zones.push({ x, y, h: mot.h, remplacer: candidats[0] });
  }
  return zones;
}

export function consensus(mots, index) {
  const votes = [];
  for (let i = 0; i < tailles.length; i++) {
    const candidats = mots.filter((m) => Math.floor((m.y + m.h / 2) / pas) === index * tailles.length + i);
    if (candidats.length !== 1) continue;
    const { t, x, w } = candidats[0];
    if (!/^[1-9]\d{0,5}$/.test(t) || Math.abs(x + w / 2 - 240) > tailles[i] * 0.75 || w > tailles[i] * 4.1) continue;
    votes.push(t);
  }
  return votes.length >= 2 && new Set(votes).size === 1 ? votes[0] : null;
}

// Trois variantes dans une seule requête Windows, uniquement si un champ
// manque. On repart des pixels de cette image, jamais des chiffres précédents.
export async function relireMontants(image, zones, mots, ocr, signal) {
  if (!zones.length) return null;
  const c = document.createElement('canvas');
  c.width = 480;
  c.height = pas * tailles.length * zones.length;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = 'white';
  g.fillRect(0, 0, c.width, c.height);
  for (const [j, { x, y, h }] of zones.entries()) {
    if (x - 2.15 * h < 0 || y - 0.68 * h < 0 || x + 2.15 * h > image.width || y + 0.68 * h > image.height) continue;
    for (const [i, t] of tailles.entries()) {
      const top = pas * (i + j * tailles.length),
        w = 4.3 * t,
        l = 1.36 * t;
      g.drawImage(image, x - 2.15 * h, y - 0.68 * h, 4.3 * h, 1.36 * h, 240 - w / 2, top + 55 - l / 2, w, l);
      const a = g.getImageData(0, top, c.width, pas);
      for (let v = Math.ceil(56 - l / 2); v < 54 + l / 2; v++)
        for (let u = Math.ceil(241 - w / 2); u < 239 + w / 2; u++) {
          const q = 4 * (v * c.width + u);
          const intensite = Math.min(a.data[q], a.data[q + 1], a.data[q + 2]);
          const niveau = i === 0 ? intensite : i === 1 ? (intensite > 120 ? 0 : 255) : 255 - (intensite - 70) * 2.1;
          a.data[q] = a.data[q + 1] = a.data[q + 2] = niveau;
        }
      g.putImageData(a, 0, top);
    }
  }
  const resultat = await ocr(c.toDataURL('image/png').split(',')[1], signal);
  const corriges = mots.slice();
  for (const [i, { x, y, h, remplacer }] of zones.entries()) {
    const t = consensus(resultat, i);
    if (!t) return null;
    if (remplacer) corriges.splice(corriges.indexOf(remplacer), 1);
    corriges.push({ t, x: x - h / 2, y: y - h / 2, w: h, h });
  }
  return corriges;
}
