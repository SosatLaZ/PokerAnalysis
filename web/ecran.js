import { memoireLocale } from './memoire.js';
import { $, el, chiffres, cartesEnLigne } from './ui.js';
import { pct, signe } from '../src/moteur/format.js';
import { consigne, formatEcran, lireEcran, conseillerEcran } from '../src/analyse/ecran.js';

const api = 'http://127.0.0.1:11434/api/';
const model = 'qwen3-vl:2b-instruct';

async function requete(route, signal, body) {
  const options = body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  } : {};
  const r = await fetch(api + route, { ...options, signal, redirect: 'error', cache: 'no-store' })
    .catch(() => { throw new Error('Ollama inaccessible. Lance Ollama sur ce PC et vérifie l’accès local du navigateur.'); });
  if (!r.ok) throw new Error('Ollama · ' + ((await r.json()).error || r.status));
  return r.json();
}

export async function verifierModele(signal) {
  const { models } = await requete('tags', signal);
  if (!models.some(m => m.name === model)) return false;
  const fiche = await requete('show', signal, { model });
  if (!fiche.capabilities?.includes('vision'))
    throw new Error('Vision indisponible sur ce modèle. Mets Ollama à jour puis relance Installer.cmd.');
  return true;
}

export async function installerModele(progression) {
  if (await verifierModele(AbortSignal.timeout(10000))) return;
  progression('Téléchargement de ' + model + ' · 1,9 Go. Garde cette fenêtre ouverte.');
  const r = await requete('pull', AbortSignal.timeout(3600000), { model, stream: false });
  if (r.status !== 'success' || !await verifierModele(AbortSignal.timeout(10000)))
    throw new Error('Installation incomplète. Relance le téléchargement pour le reprendre.');
}

export async function analyserImage(image, signal, observer) {
  const r = await requete('chat', signal, {
    model, stream: false, format: formatEcran, options: { temperature: 0, num_ctx: 2048, num_predict: 384 },
    messages: [{ role: 'user', content: consigne, images: [image] }],
  });
  const x = JSON.parse(r.message.content);
  if (x?.etat === 'attente' && !x.actions?.includes('call') && !x.actions?.includes('check')) observer?.(x);
  const s = lireEcran(x);
  observer?.(x);
  return s;
}

export function brancherEcran(copier) {
  const installer = $('modele-installer');
  const message = texte => { $('modele-etat').textContent = texte; };
  installer.onclick = async () => {
    installer.disabled = true;
    message('Vérification du modèle…');
    try {
      await installerModele(message);
      message(model + ' · Installé, prise en charge des images vérifiée.');
    } catch (e) {
      message(e.message);
    } finally {
      installer.disabled = false;
    }
  };
  const memoire = memoireLocale();
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  const canvas = document.createElement('canvas');
  const debut = $('ecran-debut'), fin = $('ecran-fin'), statut = $('ecran-statut');
  const sortie = $('ecran-resultat'), range = $('ecran-range');
  let session, minuterie, expiration;

  function effacer() {
    clearTimeout(expiration);
    sortie.replaceChildren();
  }

  function arreter(message = 'Partage arrêté.') {
    memoire.actualiser(null);
    session?.abort();
    session = null;
    clearTimeout(minuterie);
    video.srcObject?.getTracks().forEach(t => t.stop());
    video.srcObject = null;
    canvas.width = 0;
    effacer();
    statut.textContent = message;
    debut.disabled = false;
    demo.hidden = false;
    fin.hidden = true;
  }

  function afficher(s, date) {
    const ranges = memoire.ranges(s, range.value);
    const d = conseillerEcran(s, range.value, ranges.map(([, r]) => r));
    const bouton = el('button', { class: 'bouton-secondaire' }, 'Corriger dans « Suivre ou pas »');
    bouton.onclick = () => {
      arreter();
      copier(s, range.value);
    };
    sortie.replaceChildren(
      el('div', { class: 'verdict' },
        el('p', { class: 'etiquette' }, s.rue + (date ? ' · Capture de ' + date.toLocaleTimeString() : ' · Exemple simulé')),
        el('p', { class: 'mot' }, d.titre),
        el('p', { class: 'resume' }, cartesEnLigne(s.main), s.tableau.length ? ' sur ' : '', cartesEnLigne(s.tableau))),
      chiffres([
        ['Pot', s.pot + ' ' + s.unite], ['À suivre', s.aSuivre + ' ' + s.unite],
        ['Adversaires', s.adversaires], ['Équité', pct(d.equite)],
        ['Seuil', pct(d.equiteRequise)], ['EV du call', s.aSuivre ? signe(d.ev) : '—'],
      ]),
      el('p', { class: 'aide' }, ranges.length ? ranges.map(([nom, r]) => nom + ' · ' + r).join(' / ') : 'Range commune · ' + range.value),
      el('ul', { class: 'raisons' }, d.raisons.map(t => el('li', {}, t))), bouton);
  }

  async function lire(signal) {
    if (signal.aborted) return;
    const date = new Date();
    try {
      if (video.readyState < 2 || video.srcObject.getVideoTracks()[0].muted)
        throw new Error('En attente d’une image…');
      const facteur = Math.min(1, 1280 / video.videoWidth, 800 / video.videoHeight);
      canvas.width = Math.round(video.videoWidth * facteur);
      canvas.height = Math.round(video.videoHeight * facteur);
      canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
      statut.textContent = 'Partage actif · Lecture en cours…';
      const s = await analyserImage(canvas.toDataURL('image/jpeg', 0.92).split(',')[1],
        AbortSignal.any([signal, AbortSignal.timeout(60000)]), x => {
          if (!signal.aborted && Date.now() - date.getTime() < 15000) memoire.actualiser(x);
        });
      if (signal.aborted) return;
      effacer();
      const restant = 15000 - (Date.now() - date.getTime());
      if (restant <= 0) throw new Error('Image trop ancienne · Réduis la résolution ou la fenêtre partagée.');
      afficher(s, date);
      expiration = setTimeout(effacer, restant);
      statut.textContent = 'Partage actif · Vérifie les cartes et montants avant toute décision.';
    } catch (e) {
      if (signal.aborted) return;
      effacer();
      statut.textContent = 'Partage actif · ' + e.message;
    }
    minuterie = setTimeout(() => lire(signal), 1500);
  }

  const demo = $('ecran-demo');
  demo.onclick = () => {
    const s = lireEcran({
      etat: 'decision', main: ['Ah', 'Kh'], tableau: ['Qh', '7h', '2c'],
      pot: 12, aSuivre: 6, adversaires: 1, unite: 'BB', actions: ['call', 'fold', 'raise'],
    });
    try {
      afficher(s, null);
      const fermer = el('button', { class: 'bouton-secondaire' }, 'Fermer l’exemple');
      fermer.onclick = effacer;
      sortie.append(fermer);
    } catch (e) { statut.textContent = e.message; }
  };
  debut.onclick = async () => {
    effacer();
    if (!navigator.mediaDevices?.getDisplayMedia) return arreter('Partage indisponible. Utilise Chrome ou Edge sur localhost.');
    debut.disabled = true;
    demo.hidden = true;
    fin.hidden = false;
    session = new AbortController();
    const { signal } = session;
    try {
      const flux = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      if (signal.aborted) return flux.getTracks().forEach(t => t.stop());
      video.srcObject = flux;
      flux.getVideoTracks()[0].onended = () => { if (!signal.aborted) arreter(); };
      statut.textContent = 'Partage actif · Vérification du modèle…';
      if (!await verifierModele(AbortSignal.any([signal, AbortSignal.timeout(10000)]))) {
        installer.closest('details').open = true;
        throw new Error('Modèle absent. Utilise le bouton d’installation dans « Modèle de vision local ».');
      }
      if (signal.aborted) return;
      await video.play();
      lire(signal);
    } catch (e) {
      if (!signal.aborted) arreter(e.name === 'NotAllowedError' ? 'Partage refusé ou annulé.' : e.message);
    }
  };
  fin.onclick = () => arreter();
  range.oninput = effacer;
  $('adapter').onchange = effacer;
  window.addEventListener('pagehide', () => arreter());
  return () => { if (session) arreter(); };
}
