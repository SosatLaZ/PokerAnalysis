import { memoireLocale } from './memoire.js';
import { lirePokerMaster, verifierChiffres } from './poker-master.js';
import { bandeaux, lireNoms, segmenter } from './hybride.js';
import { $, el, chiffres, cartesEnLigne } from './ui.js';
import { pct, signe } from '../src/moteur/format.js';
import { chronometre } from '../src/analyse/tendances.js';
import { bilans } from './bilan.js';
import { lireCarte, nomCarte } from '../src/moteur/cartes.js';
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
  const bilan = bilans();
  const memoire = memoireLocale(bilan);
  const format = $('format-jeu'), rake = $('rake-jeu'), tapis = $('tapis-jeu'), manuel = $('sieges-manuels');
  let contexte, detecte = 'inconnu', chrono = chronometre(), numero = 0, mesures = {}, derniereVue;
  const formats = {inconnu:'Format inconnu',libre:'Table libre',cash:'Cash game',tournoi:'Tournoi',twister:'Twister / Spin'};
  function configurer(v) {
    detecte = Object.hasOwn(formats,v) ? v : 'inconnu';
    const prochain = format.value === 'auto' ? detecte : format.value;
    if (prochain === contexte) return;
    contexte = prochain;
    memoire.choisir(contexte);
    $('frais-jeu').hidden = contexte !== 'cash';
    $('profondeur-jeu').hidden = !['tournoi','twister'].includes(contexte);
    $('format-info').textContent = formats[contexte] + ' · ' +
      ({inconnu:'Sélectionne le format si tu le connais.',libre:'Calcul en jetons sans prélèvement.',
        cash:'Rake appliqué au pot final sans plafond.',tournoi:'Valeur en jetons, hors ICM et paliers de gains.',
        twister:'Valeur en jetons, hors répartition du jackpot.'})[contexte];
  }
  configurer('inconnu');
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const mode = $('ecran-mode');
  const aide = $('ecran-guide').textContent;
  mode.onchange = () => {
    $('configuration-vision').open = mode.value === 'ia';
    $('ecran-guide').textContent = mode.value === 'ia'
      ? 'Sur Poker Master, Windows vérifie les chiffres avec Python et Ollama lit les pseudos en parallèle. Sur les autres tables, Ollama reçoit la surface partagée sans son.'
      : aide;
  };
  if (window.pokerDesktop) mode.value = 'ia';
  mode.onchange();
  const debut = $('ecran-debut'), fin = $('ecran-fin'), statut = $('ecran-statut');
  const sortie = $('ecran-resultat'), range = $('ecran-range');
  let session, minuterie, expiration, candidat, affiche, derniereImage;
  let profil, tableDetectee, imagesSansTable, prochaineIA, lectureIA;
  const infoProfils = $('ecran-profils');

  function effacer() {
    clearTimeout(expiration);
    affiche = null;
    sortie.replaceChildren();
  }

  function arreter(message = 'Partage arrêté.') {
    memoire.actualiser(null);
    session?.abort();
    lectureIA?.abort();
    profil = lectureIA = null;
    infoProfils.textContent = '';
    $('ecran-rythme').textContent = '';
    manuel.value = '';
    session = null;
    clearTimeout(minuterie);
    video.srcObject?.getTracks().forEach(t => t.stop());
    video.srcObject = null;
    canvas.width = 0;
    candidat = null;
    derniereImage = undefined;
    mode.disabled = false;
    effacer();
    statut.textContent = message;
    debut.disabled = false;
    demo.hidden = false;
    fin.hidden = true;
  }

  function afficher(s, date) {
    s.rake = contexte === 'cash' ? Math.min(20,Math.max(0,Number(rake.value)))/100 : 0;
    const tapisBB = ['tournoi','twister'].includes(contexte) && +tapis.value > 0 ? +tapis.value : null;
    const ranges = memoire.ranges(s, range.value);
    const d = conseillerEcran(s, range.value, ranges.map(([, r]) => r));
    if (tapisBB && !s.tableau.length && tapisBB <= 15)
      d.raisons.unshift('Tapis court · '+tapisBB+' BB. Compare aussi le tapis et le fold dans « Tapis ou pas » avant de décider.');
    if (date) bilan.noter({type:'conseil',format:contexte,rake:s.rake,tapisBB,
      main:s.main.map(nomCarte),tableau:s.tableau.map(nomCarte),rue:s.rue,unite:s.unite,
      pot:s.pot,aSuivre:s.aSuivre,adversaires:s.adversaires,actions:s.actions,
      ranges:ranges.length ? ranges.map(r=>r[1]) : [range.value],conseil:d.action,titre:d.titre,
      equite:d.equite,seuil:d.equiteRequise,ev:d.ev,variantes:d.variantes,raisons:d.raisons,
      erreur:d.erreur,tirages:d.tirages,latenceMs:Date.now()-date.getTime()});
    const bouton = el('button', { class: 'bouton-secondaire' }, 'Corriger dans « Suivre ou pas »');
    bouton.onclick = () => {
      arreter();
      copier(s, range.value);
    };
    sortie.replaceChildren(
      el('div', { class: 'verdict' },
        el('p', { class: 'etiquette' }, s.rue + (date ? ' · Capture de ' + date.toLocaleTimeString() : ' · Exemple simulé')),
        el('p', { class: 'mot' }, d.action === 'CHECKER' ? 'Parole' : d.titre),
        el('p', { class: 'resume' }, cartesEnLigne(s.main), s.tableau.length ? ' sur ' : '', cartesEnLigne(s.tableau))),
      chiffres([
        ['Pot', s.pot + ' ' + s.unite], ['À suivre', s.aSuivre + ' ' + s.unite],
        ['Adversaires', s.adversaires], ['Équité', pct(d.equite)],
        ...(s.aSuivre ? [['Seuil', pct(d.equiteRequise)], ['EV du call', signe(d.ev)]]
          : [['Victoire seule', pct(d.victoire)], ['Égalité', pct(d.egalite)]]),
      ]),
      el('p', { class: 'aide' }, ranges.length ? ranges.map(([nom, r]) => nom + ' · ' + r).join(' / ') : 'Range commune · ' + range.value),
      el('ul', { class: 'raisons' }, d.raisons.map(t => el('li', {}, t))),
      el('div', { class: 'groupe' },
        el('p', { class: 'etiquette' }, 'Si les adversaires jouent autrement'),
        ...d.variantes.map(v => el('p', { class: 'aide' },
          (v.range === '12%' ? 'Serrés' : 'Larges') + ' (' + v.range + ') · ' + pct(v.equite) + ' · ' +
          (v.action === 'CHECKER' ? 'Parole' : v.titre)))),
      el('p', { class: 'aide' }, d.erreur ? d.tirages.toLocaleString('fr-FR') + ' simulations · Marge statistique ≈ ±' + pct(d.erreur) + ' hors erreurs de lecture et de range.' : 'Équité exacte pour les ranges choisies.'), bouton);
  }

  function identifier(sieges, signal) {
    if (manuel.value.trim()) {
      const noms = manuel.value.split(',').map(n=>n.trim());
      const ok = noms.length===3 && new Set(noms).size===3 && noms.every(n=>n && n.length<=40);
      infoProfils.textContent = ok ? 'Sièges confirmés · '+noms.join(' · ') : 'Indique trois pseudos distincts séparés par des virgules.';
      return ok ? noms : null;
    }
    const image = bandeaux(canvas, sieges);
    if (profil?.image !== image) {
      profil?.controle.abort();
      const controle = new AbortController();
      profil = {image, controle, noms:null};
      infoProfils.textContent = 'Ollama lit les pseudos en arrière-plan…';
      lireNoms(image, AbortSignal.any([signal, controle.signal, AbortSignal.timeout(60000)]), requete, model)
        .then(noms => {
          if (controle.signal.aborted || signal.aborted) return;
          profil.noms = noms;
          infoProfils.textContent = 'Sièges de gauche à droite · ' + noms.join(' · ');
          affiche = null;
        })
        .catch(() => {
          if (!controle.signal.aborted && !signal.aborted)
            infoProfils.textContent = 'Pseudos indisponibles · Calcul avec la range commune.';
        });
    }
    return profil.noms;
  }

  async function rapide(date, signal) {
    const images = video.getVideoPlaybackQuality().totalVideoFrames;
    // Deux passages sur la même image décodée ne sont pas une confirmation.
    // Ne pas prolonger non plus la validité du conseil si la vidéo se fige.
    if (images === derniereImage) return;
    derniereImage = images;
    if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
    }
    ctx.drawImage(video, 0, 0);
    const hybride = mode.value === 'ia';
    const analyse = { controles: [] };
    const brut = lirePokerMaster(ctx.getImageData(0, 0, canvas.width, canvas.height), analyse);
    if (!brut) {
      if (tableDetectee) throw Error('Recherche des cartes en cours · Reprise automatique dès que la table est lisible');
      if (!hybride) throw Error('Table introuvable · Affiche ta main et le tapis entier de Poker Master');
      if (++imagesSansTable > 2) generique(date, signal);
      return;
    }
    tableDetectee = true;
    configurer('libre');
    imagesSansTable = 0;
    lectureIA?.abort();
    lectureIA = null;
    if (brut.etat === 'terminee') {
      const cle = JSON.stringify(brut);
      if (affiche === cle) return;
      effacer();
      candidat = null;
      affiche = cle;
      bilan.noter({type:'fin',format:contexte,pot:brut.pot,main:brut.main,tableau:brut.tableau});
      numero++;
      chrono = chronometre();
      mesures = {};
      derniereVue = null;
      $('ecran-rythme').textContent = '';
      profil?.controle.abort();
      profil = null;
      infoProfils.textContent = '';
      memoire.actualiser(null);
      statut.textContent = 'Partage actif · Main terminée · Lecture automatique de la suivante';
      sortie.replaceChildren(el('div', {class:'verdict'},
        el('p', {class:'etiquette'}, 'Main terminée'),
        el('h2', {}, brut.pot ? 'Pot final · ' + brut.pot + ' jetons' : 'Fin de la main'),
        el('p', {class:'resume'}, cartesEnLigne((brut.main || []).map(lireCarte)),
          brut.tableau ? ' sur ' : '', cartesEnLigne((brut.tableau || []).map(lireCarte))),
        el('p', {class:'aide'}, 'Passe à la main suivante dans le jeu. Le partage reste actif.')));
      return;
    }
    const rue = brut.main.join('') + '/' + brut.tableau.join('');
    const {temps,tour,delai} = chrono(rue,analyse.sieges,date.getTime());
    if (mesures.rue !== rue) mesures = {rue};
    temps.forEach((ms,i)=>{mesures[i] = ms;});
    const attente = brut.etat === 'attente';
    const s = attente ? brut : lireEcran(brut);
    if (attente) {
      effacer();
      statut.textContent = 'Partage actif · Table détectée · En attente de ton tour';
    }
    if (hybride) {
      const noms = identifier(analyse.sieges,signal);
      $('ecran-rythme').textContent = tour < 0 ? '' :
        (noms?.[tour] || ['Gauche','Haut','Droite'][tour]) + ' réfléchit' +
        (delai ? ' · '+(delai/1000).toFixed(1)+' s' : '');
      brut.numero = numero;
      brut.joueurs = noms ? analyse.sieges.map(({actif,action},i)=>({
        pseudo:noms[i],actif,action:i===tour ? '?' : action,ms:mesures[i],delai:i===tour ? Math.floor(delai/1000)*1000 : 0
      })) : [];
      const vue = JSON.stringify([rue,brut.joueurs,contexte]);
      if (vue !== derniereVue) {
        memoire.actualiser(brut);
        derniereVue = vue;
        affiche = null;
      }
    }
    if (attente) { candidat = null; return; }
    const cle = JSON.stringify(s);
    if (cle !== candidat) {
      effacer();
      candidat = cle;
      statut.textContent = 'Table détectée · Confirmation des cartes…';
      return;
    }
    if (affiche !== cle) {
      if (hybride && window.pokerDesktop) await verifierChiffres(analyse.controles, brut, segmenter);
      if (signal.aborted) return;
      afficher(s, date);
      affiche = cle;
      statut.textContent = (hybride && window.pokerDesktop ? 'Hybride · Python' : 'Poker Master') +
        ' · Deux lectures concordantes · ' + (Date.now()-date.getTime()) + ' ms pour la dernière lecture et le calcul';
    }
    clearTimeout(expiration);
    expiration = setTimeout(() => {
      effacer();
      candidat = null;
      statut.textContent = 'Lecture interrompue · En attente d’une image récente';
    }, 2200);
  }

  // La recherche de table continue même pendant une requête Ollama lente.
  async function generique(date, signal) {
    if (lectureIA || Date.now() < prochaineIA) return;
    const controle = new AbortController();
    lectureIA = controle;
    const attente = AbortSignal.any([signal, controle.signal, AbortSignal.timeout(60000)]);
    try {
      const image = document.createElement('canvas');
      const facteur = Math.min(1, 1280 / canvas.width, 800 / canvas.height);
      image.width = Math.round(canvas.width * facteur);
      image.height = Math.round(canvas.height * facteur);
      image.getContext('2d').drawImage(canvas, 0, 0, image.width, image.height);
      statut.textContent = 'Ollama · Analyse générale en cours…';
      let observation;
      const s = await analyserImage(image.toDataURL('image/jpeg', 0.92).split(',')[1], attente,
        x => { observation = x; if (!attente.aborted) configurer(x.format); });
      if (attente.aborted) return;
      effacer();
      const restant = 15000 - (Date.now() - date.getTime());
      if (restant <= 0) throw new Error('Image trop ancienne · Partage uniquement la fenêtre du jeu.');
      memoire.actualiser(observation);
      afficher(s, date);
      expiration = setTimeout(effacer, restant);
      statut.textContent = 'Partage actif · Vérifie les cartes et montants avant toute décision.';
    } catch (e) {
      if (signal.aborted || controle.signal.aborted) return;
      effacer();
      statut.textContent = 'Partage actif · ' + e.message;
    } finally {
      if (lectureIA === controle) {
        lectureIA = null;
        prochaineIA = Date.now() + 1500;
      }
    }
  }

  async function lire(signal) {
    if (signal.aborted) return;
    try {
      if (video.readyState < 2 || video.srcObject.getVideoTracks()[0].muted)
        throw new Error('En attente d’une image…');
      await rapide(new Date(), signal);
    } catch (e) {
      if (signal.aborted) return;
      lectureIA?.abort();
      effacer();
      chrono = chronometre();
      $('ecran-rythme').textContent = '';
      candidat = null;
      statut.textContent = 'Partage actif · ' + e.message;
    } finally {
      if (!signal.aborted) minuterie = setTimeout(() => lire(signal), 180);
    }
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
    mode.disabled = true;
    demo.hidden = true;
    fin.hidden = false;
    session = new AbortController();
    const { signal } = session;
    try {
      const flux = await navigator.mediaDevices.getDisplayMedia({
        video: {frameRate: {ideal: 10}, width: {ideal: 3840}, height: {ideal: 2160}}, audio: false,
      });
      if (signal.aborted) return flux.getTracks().forEach(t => t.stop());
      video.srcObject = flux;
      flux.getVideoTracks()[0].onended = () => { if (!signal.aborted) arreter(); };
      statut.textContent = 'Partage actif · Initialisation…';
      tableDetectee = false;
      bilan.commencer();
      configurer('inconnu');
      chrono = chronometre();
      mesures = {};
      derniereVue = null;
      numero = Date.now();
      imagesSansTable = prochaineIA = 0;
      await video.play();
      lire(signal);
    } catch (e) {
      if (!signal.aborted) arreter(e.name === 'NotAllowedError' ? 'Partage refusé ou annulé.' : e.message);
    }
  };
  fin.onclick = () => arreter();
  format.onchange = () => { configurer(detecte); effacer(); };
  rake.oninput = tapis.oninput = effacer;
  manuel.oninput = () => { profil?.controle.abort(); profil = null; derniereVue = null; effacer(); };
  range.oninput = effacer;
  $('adapter').onchange = effacer;
  window.addEventListener('pagehide', () => arreter());
  return () => { if (session) arreter(); };
}
