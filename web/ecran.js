import { memoireLocale } from './memoire.js';
import { lirePokerMaster, verifierChiffres } from './poker-master.js';
import { bandeaux, lireNoms, segmenter } from './hybride.js';
import { $, el, cartesEnLigne } from './ui.js';
import { tableauDecision } from './lecture-v1.js';
import { sessionsLocales } from './sessions.js';
import { styles,styleDe } from '../src/analyse/styles.js';
import { analyserTwister, avancerMain } from './twister-direct.js';
import { pct, signe } from '../src/moteur/format.js';
import { chronometre } from '../src/analyse/tendances.js';
import { lireCarte, nomCarte } from '../src/moteur/cartes.js';
import { consigne, formatEcran, lireEcran, conseillerEcran, detecterBlindes } from '../src/analyse/ecran.js';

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

export function brancherEcran() {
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
  const sessions=sessionsLocales(), style=$('style-jeu');
  for(const [id,s] of Object.entries(styles))style.append(el('option',{value:id},s.nom));
  style.value='neutre';
  try{
    const choisi=localStorage.getItem('poker-style');
    if(Object.hasOwn(styles,choisi))style.value=choisi;
  }catch{}
  function decrireStyle(){
    const s=styleDe(style.value);
    $('style-info').textContent='Marge pour suivre · '+pct(s.payer)+' au-dessus du seuil. Mise de valeur · '+
      (s.miser? (s.miser>0?'+':'−')+pct(Math.abs(s.miser))+' par rapport au seuil standard.':'seuil standard.');
  }
  decrireStyle();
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
  if (!window.pokerDesktop) {
    mode.querySelector('[value=twister]').disabled=true;
    mode.value='rapide';
  }
  const aide = $('ecran-guide').textContent;
  mode.onchange = () => {
    if (mode.value==='twister') {
      format.value='twister';
      configurer('twister');
    } else if (format.value==='twister') {
      format.value='auto';
      configurer('inconnu');
    }
    format.disabled = mode.value==='twister';
    manuel.closest('details').hidden = mode.value==='twister';
    $('ecran-guide').textContent = mode.value==='twister'
      ? 'Une seule table en jetons, cartes claires en bas. Garde le pot et les boutons visibles. Lecture locale avec Windows et Python.'
      : mode.value === 'ia'
      ? 'Calcul local. Seuls les bandeaux des joueurs sont lus par Ollama.'
      : mode.value === 'vision' ? 'Ollama local reçoit toute la surface partagée. Lecture lente et expérimentale. Vérifie les cartes.' : aide;
  };
  mode.onchange();
  const debut = $('ecran-debut'), fin = $('ecran-fin'), statut = $('ecran-statut');
  const sortie = $('ecran-resultat'), range = $('ecran-range');
  const badge = $('direct-etat'), titre = $('direct-titre'), aideDirect = $('direct-aide');
  const aideInitiale = aideDirect.textContent;
  let apercu;
  function afficherAttente(texte, cartes) {
    const actif = !!session;
    badge.classList.toggle('actif', actif);
    badge.textContent = actif ? 'En direct' : 'En pause';
    const lu = cartes?.main?.length===2 ? [...cartes.main, ...cartes.tableau].map(lireCarte) : null;
    const cle = JSON.stringify([texte,lu]);
    if (cle === apercu) return;
    apercu = cle;
    const finDeMain = /^Main terminée/.test(texte);
    const titrePhase={abattage:'Abattage',distribution:'Une carte par siège',attente:'En attente de ton tour'}[cartes?.raison];
    titre.replaceChildren(titrePhase || (finDeMain ? 'Main terminée' : lu ? 'Cartes détectées' : actif ? 'Lecture de la table' : 'En attente du partage'));
    if (lu) {
      titre.append(cartesEnLigne(lu.slice(0,2)));
      if (lu.length > 2) titre.append(cartesEnLigne(lu.slice(2)));
    }
    aideDirect.textContent = finDeMain ? 'Le partage reste actif. La prochaine main sera lue automatiquement.' : texte || aideInitiale;
  }
  let session, minuterie, expiration, candidat, affiche, derniereImage, suivi;
  let profil, tableDetectee, prochaineIA, lectureIA;
  const infoProfils = $('ecran-profils');

  let avis, meta, trame, rappel, debutLecture;
  const qualite = $('ecran-mesures');
  const fil = $('fil-direct');
  async function secondAvis(donnees) {
    avis?.abort();
    avis = new AbortController();
    const {prix,pot,equite,seuil,siElleSuit:suite,variantes:[serre,large]} = donnees;
    const points = {
      range:'Contre la sélection serrée, ton équité est de '+pct(serre.equite)+'. Contre la sélection large, elle atteint '+pct(large.equite)+'.',
      prix:prix ? 'Payer '+prix+' pour un pot de '+pot+' demande '+pct(seuil)+' d’équité. Estimation de référence '+pct(equite)+'.' :
        'Parole ne coûte rien. Une mise dépend des mains moins fortes qui peuvent suivre.',
    };
    if (suite) {
      points.blinde='Si la grosse blinde complète de '+suite.complement+', ton équité estimée passe à '+pct(suite.equite)+' pour un seuil de '+pct(suite.seuil)+'. EV du call '+signe(suite.ev)+'.';
      points.surrelance='Si tu paies puis abandonnes sur une surrelance, tu perds '+prix+' de plus. Teste cette fréquence avec les curseurs.';
    }
    if (donnees.tableau.length<5) points.futur='Des mises restent possibles. L’équité à l’abattage suppose que tu verras toutes les cartes.';
    const choix = {type:'string',enum:Object.keys(points)};
    const res = await requete('chat',AbortSignal.any([avis.signal,AbortSignal.timeout(60000)]),{
      model,stream:false,options:{temperature:0,num_predict:60,num_ctx:2048},
      format:{type:'object',properties:{priorite:choix,risque:choix},required:['priorite','risque'],additionalProperties:false},
      messages:[{role:'system',content:'Choisis deux angles distincts à examiner pour cette main de Hold’em. Priorise la variable qui change le signe de l’EV du call. blinde signifie call adverse, surrelance signifie squeeze, futur signifie mises futures. JSON uniquement.'},
        {role:'user',content:JSON.stringify(donnees)}]});
    const {priorite,risque} = JSON.parse(res.message.content);
    return [...new Set([priorite,risque])].filter(k=>Object.hasOwn(points,k)).map(k=>points[k]).join('\n');
  }
  function effacer() {
    avis?.abort();
    clearTimeout(expiration);
    affiche = null;
    sortie.replaceChildren();
  }

  function arreter(message = 'Partage arrêté.') {
    sessions.arreter();
    memoire.actualiser(null);
    session?.abort();
    lectureIA?.abort();
    profil = lectureIA = null;
    infoProfils.textContent = '';
    $('ecran-rythme').textContent = '';
    manuel.value = '';
    session = null;
    suivi = null;
    delete statut.dataset.attente;
    fil.textContent = '';
    afficherAttente();
    if (rappel != null) video.cancelVideoFrameCallback(rappel);
    trame = rappel = meta = null;
    qualite.textContent = '';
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
    fin.hidden = true;
  }

  function afficher(s, date) {
    s.style=style.value;
    s.rake = contexte === 'cash' ? Math.min(20,Math.max(0,Number(rake.value)))/100 : 0;
    const tapisBB = ['tournoi','twister'].includes(contexte) && +tapis.value > 0 ? +tapis.value : null;
    const ranges = s.nombreIncertain ? [] : memoire.ranges(s, range.value);
    const d = conseillerEcran(s, range.value, ranges.map(([, r]) => r));
    if (tapisBB && !s.tableau.length && tapisBB <= 15)
      d.raisons.unshift('Tapis court · '+tapisBB+' BB. Le calcul en jetons ignore les paliers de gains.');
    const libelle = ranges.length ? [...new Set(ranges.map(r=>r[1]))].join(' / ') : range.value;
    sortie.replaceChildren(...tableauDecision(s,d,libelle,date,secondAvis));
    if(date)sessions.noter({type:'conseil',main:s.main.map(nomCarte),tableau:s.tableau.map(nomCarte),rue:s.rue,
      pot:s.pot,prix:s.aSuivre,unite:s.unite,style:styleDe(s.style).nom,conseil:d.consigne.titre,equite:d.equite,
      seuil:d.equiteRequise,evCall:s.aSuivre?d.ev:null,range:libelle});
  }

  function identifier(sieges, signal) {
    if (manuel.value.trim()) {
      const noms = manuel.value.split(',').map(n=>n.trim());
      const ok = noms.length===3 && new Set(noms).size===3 && noms.every(n=>n && n.length<=40);
      infoProfils.textContent = ok ? 'Sièges confirmés · '+noms.join(' · ') : 'Indique trois pseudos distincts séparés par des virgules.';
      return ok ? noms : null;
    }
    if (mode.value !== 'ia') return null;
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
    const q = video.getVideoPlaybackQuality();
    const images = trame?.id ?? q.totalVideoFrames;
    // Deux passages sur la même image décodée ne sont pas une confirmation.
    // Ne pas prolonger non plus la validité du conseil si la vidéo se fige.
    if (images === derniereImage) return;
    const instant = trame?.t ?? performance.now();
    const flux = video.srcObject.getVideoTracks()[0].getSettings();
    meta = {largeur:video.videoWidth,hauteur:video.videoHeight,fps:flux.frameRate,surface:flux.displaySurface,
      image:images,ignorees:derniereImage == null ? 0 : Math.max(0,images-derniereImage-1),perdues:q.droppedVideoFrames,
      horloge:trame?.source || 'lecture',instantMs:Math.round(instant-debutLecture)};
    derniereImage = images;
    if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
    }
    ctx.drawImage(video, 0, 0);
    if (mode.value === 'vision') { generique(date,signal); return; }
    if (mode.value === 'twister') {
      let lecture;
      const s = await analyserTwister(canvas,ctx,signal,undefined,video,zone=>{lecture=zone;},suivi)
        .catch(e=>{
          if (!signal.aborted) {
            if (/^Main terminée/.test(e.message)) {
              sessions.finMain();
              if (suivi.main) numero++;
              if (!suivi.terminee) memoire.actualiser(null);
              suivi.terminee=true;
              suivi.main=null;
              suivi.repere=null;
              suivi.absence=null;
              suivi.contours=null;
              lecture=null;
            }
            if (lecture) suivi.terminee=false;
            fil.textContent=suivi.main ? 'Suivi actif · En attente de la suite du coup' : '';
            if (!lecture && suivi.repere && !suivi.absence) suivi.absence=performance.now();
            if (/mouvement|modifiée|trop lent/.test(e.message)) lecture=null;
            if (suivi.terminee && /^Recherche des deux cartes/.test(e.message)) {
              e=Error('Main terminée · En attente de la prochaine distribution');
            }
            afficherAttente(e.message,lecture);
            qualite.textContent='';
            infoProfils.textContent='';
          }
          throw e;
        });
      if (signal.aborted) return;
      if (Date.now()-date.getTime()>1500) {
        afficherAttente('Image trop ancienne · Nouvelle lecture');
        throw Error('Image trop ancienne · Nouvelle lecture');
      }
      meta.lectureMs=Date.now()-date.getTime();
      const controles=[suivi.controles?'Python · '+suivi.controles+' symboles vérifiés':'',
        suivi.couleurs?suivi.couleurs+' couleurs concordantes':''].filter(Boolean).join(' · ');
      if(s.etat==='attente'){
        effacer();
        candidat=null;
        const cle=JSON.stringify(s);
        const concorde=suivi.pause===cle;
        suivi.pause=cle;
        const t={
          distribution:'Distribution · Le suivi reprendra dès que tes deux cartes seront visibles.',
          attente:'Les cartes restent suivies. Aucune action à confirmer pour le moment.',
          abattage:'Cartes dévoilées · Aucune décision à prendre.',
        }[s.raison];
        if(concorde){
          if(s.raison==='distribution'){
            sessions.finMain();
            if(suivi.main)numero++;
            suivi.main=null;
          }else{
            if(s.raison==='attente' && suivi.terminee){
              sessions.finMain();
              suivi.terminee=false;
            }
            sessions.noter({type:s.raison,main:s.main,tableau:s.tableau});
            if(s.raison==='abattage' && !suivi.terminee){
              if(suivi.main)numero++;
              suivi.main=null;
              suivi.terminee=true;
              memoire.actualiser(null);
            }
          }
        }
        afficherAttente(t,s);
        delete statut.dataset.attente;
        const ligne='Partage actif · '+({distribution:'Distribution',attente:'Tour adverse',abattage:'Abattage'})[s.raison];
        if(statut.textContent!==ligne)statut.textContent=ligne;
        qualite.textContent=controles;
        infoProfils.textContent='';
        fil.textContent=suivi.main && s.raison==='attente'?'Suivi de la main en cours':'';
        return;
      }
      suivi.pause=null;
      const c=s.contexteTwister;
      qualite.textContent = [meta.largeur+' × '+meta.hauteur,meta.lectureMs+' ms',
        controles,suivi.reprise?'Montants relus par zone':'',c.position,
        c.bb ? 'Blindes '+c.pb+'/'+c.bb : '', c.stack ? 'Effectif '+c.stack : ''].filter(Boolean).join(' · ');
      if (suivi.absence && performance.now()-suivi.absence>3000 && s.tableau.length===0 && suivi.main) {
        suivi.main=null;
        numero++;
      }
      suivi.absence=null;
      suivi.terminee=false;
      return confirmer(s,date,signal,null);
    }
    const analyse = { controles: [] };
    const brut = lirePokerMaster(ctx.getImageData(0, 0, canvas.width, canvas.height), analyse);
    if (!brut) throw Error(tableDetectee ? 'Recherche des cartes · Reprise automatique' : 'Affiche toute la table Poker Master');
    meta.lectureMs = Date.now()-date.getTime();
    if (analyse.sieges) meta.sieges = analyse.sieges.map(({actif,action,engage,tour})=>({actif,action,engage,tour}));
    qualite.textContent = meta.largeur+' × '+meta.hauteur+' · Lecture '+meta.lectureMs+' ms · '+meta.perdues+' images perdues';
    tableDetectee = true;
    configurer('libre');
    lectureIA?.abort();
    lectureIA = null;
    if (brut.etat === 'terminee') {
      sessions.finMain();
      const cle = JSON.stringify(brut);
      if (affiche === cle) return;
      effacer();
      candidat = null;
      affiche = cle;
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
    const {temps,tour,delai,bornes} = chrono(rue,analyse.sieges,instant);
    if (mesures.rue !== rue) mesures = {rue};
    temps.forEach((ms,i)=>{mesures[i] = {ms,bornes:bornes[i]};});
    const attente = brut.etat === 'attente';
    const s = attente ? brut : lireEcran(brut);
    if (!attente) s.blindes = detecterBlindes(s,analyse.sieges);
    if (attente) {
      effacer();
      afficherAttente('En attente de ton tour',brut);
      statut.textContent = 'Partage actif · Table détectée · En attente de ton tour';
    }
    {
      const noms = identifier(analyse.sieges,signal);
      const intervalle = bornes.find(Boolean);
      if (intervalle) meta.tempsAdverseMs = intervalle;
      if (intervalle) mesures.dernier = 'Dernier tour observé · '+(intervalle.min/1000).toFixed(2)+' à '+(intervalle.max/1000).toFixed(2)+' s';
      $('ecran-rythme').textContent = tour < 0 ? mesures.dernier || '' :
        (noms?.[tour] || ['Gauche','Haut','Droite'][tour]) + ' réfléchit' +
        (delai ? ' · au moins '+(Math.floor(delai/100)/10).toFixed(1)+' s' : '');
      brut.numero = numero;
      brut.origine=manuel.value.trim() ? 'Siège manuel' : noms ? 'Pseudo IA' : 'Siège anonyme';
      brut.joueurs = analyse.sieges.map(({actif,action},i)=>({
        pseudo:noms?.[i] ?? 'Siège '+(i+1),actif,action:i===tour ? '?' : action,...mesures[i],delai:i===tour ? Math.floor(delai/1000)*1000 : 0
      }));
      const vue = JSON.stringify([rue,brut.joueurs,contexte]);
      if (vue !== derniereVue) {
        memoire.actualiser(brut,!!noms);
        derniereVue = vue;
        affiche = null;
      }
    }
    if (attente) { candidat = null; return; }
    return confirmer(s,date,signal,{analyse,brut});
  }

  async function confirmer(s,date,signal,master){
    const cle = JSON.stringify(s);
    if (cle !== candidat) {
      effacer();
      candidat = cle;
      afficherAttente('Confirmation sur une deuxième image…',
        {main:s.main.map(nomCarte), tableau:s.tableau.map(nomCarte)});
      // Garder le diagnostic visible jusqu'à la seconde image concordante.
      if (master || !statut.dataset.attente) statut.textContent = 'Table détectée · Confirmation des cartes…';
      return;
    }
    if (affiche !== cle) {
      if (master && window.pokerDesktop) await verifierChiffres(master.analyse.controles, master.brut, segmenter);
      if (signal.aborted) return;
      if (!master) {
        const avancement=avancerMain(suivi.main,s);
        if (suivi.main && avancement.main!==suivi.main.main) numero++;
        suivi.main=avancement;
        fil.textContent='Table suivie · '+avancement.etapes.map(e=>e.rue+' '+e.pot).join(' → ');
        memoire.actualiser({etat:'decision',numero,main:s.main.map(nomCarte),tableau:s.tableau.map(nomCarte),
          pot:s.pot,joueurs:s.siegesLus,origine:'OCR Windows'});
        infoProfils.textContent=s.siegesLus.length?'Actions lues · '+s.siegesLus.map(j=>j.pseudo+' ('+j.action+')').join(' · '):'';
      }
      afficher(s, date);
      affiche = cle;
      delete statut.dataset.attente;
      statut.textContent = (!master ? 'Twister · OCR Windows' : window.pokerDesktop ? 'Local · Python' : 'Poker Master') +
        ' · Confirmé sur deux images';
    }
    clearTimeout(expiration);
    expiration = setTimeout(() => {
      effacer();
      candidat = null;
      if (suivi) suivi.pixels=null;
      fil.textContent='';
      afficherAttente('Flux interrompu. Attente d’une image récente…');
      statut.textContent = 'Lecture interrompue · En attente d’une image récente';
    }, 2200);
  }

  // La recherche de table continue même pendant une requête Ollama lente.
  async function generique(date, signal) {
    if (lectureIA || Date.now() < prochaineIA) return;
    const controle = new AbortController();
    lectureIA = controle;
    const attente = AbortSignal.any([signal, controle.signal, AbortSignal.timeout(2200)]);
    try {
      const image = document.createElement('canvas');
      const facteur = Math.min(1, 1280 / canvas.width, 800 / canvas.height);
      image.width = Math.round(canvas.width * facteur);
      image.height = Math.round(canvas.height * facteur);
      image.getContext('2d').drawImage(canvas, 0, 0, image.width, image.height);
      statut.textContent = 'Ollama · Analyse générale en cours…';
      let observation;
      const jpeg = image.toDataURL('image/jpeg', 0.92);
      const s = await analyserImage(jpeg.split(',')[1], attente, x => { observation = x; });
      if (signal.aborted || controle.signal.aborted) return;
      effacer();
      image.getContext('2d').drawImage(canvas, 0, 0, image.width, image.height);
      if (image.toDataURL('image/jpeg', 0.92)!==jpeg) throw Error('Image modifiée pendant la lecture IA');
      const restant = 2200 - (Date.now() - date.getTime());
      if (restant <= 0) throw new Error('Image trop ancienne · Partage uniquement la fenêtre du jeu.');
      configurer(observation.format);
      memoire.actualiser(observation);
      afficher(s, date);
      expiration = setTimeout(effacer, restant);
      statut.textContent = 'Partage actif · Vérifie les cartes et montants avant toute décision.';
    } catch (e) {
      if (signal.aborted || controle.signal.aborted) return;
      effacer();
      const raison = attente.aborted ? 'Modèle trop lent pour cette image · Choisis la lecture locale.' : e.message;
      afficherAttente(raison);
      statut.textContent = 'Partage actif · ' + raison;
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
      if (suivi) suivi.pixels=null;
      if (/Coup incohérent|dépend du nombre de joueurs/.test(e.message)) afficherAttente(e.message);
      if (mode.value!=='twister' || video.readyState < 2 || video.srcObject?.getVideoTracks()[0]?.muted)
        afficherAttente(e.message);
      chrono = chronometre();
      $('ecran-rythme').textContent = '';
      candidat = null;
      if (mode.value==='twister') statut.dataset.attente='oui';
      const message='Partage actif · ' + e.message;
      if (statut.textContent!==message) statut.textContent=message;
    } finally {
      if (!signal.aborted) minuterie = setTimeout(() => lire(signal), mode.value==='twister' && candidat ? 100 : 180);
    }
  }
  const demo = $('ecran-demo');
  demo.onclick = () => {
    const s = lireEcran({
      etat: 'decision', main: ['Tc', 'Qh'], tableau: [],
      pot: 90, aSuivre: 50, adversaires: 2, unite: 'jetons', actions: ['call', 'fold', 'raise'],
    });
    try {
      s.blindes = {petite:10,grosse:20,relance:60,complement:40};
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
      suivi = {verifier:window.pokerDesktop?segmenter:null,changement:()=>{
        if (affiche) {
          effacer();
          statut.textContent='Partage actif · Vérification de la nouvelle image…';
          afficherAttente('Changement détecté · Vérification des montants…');
        }
      }};
      afficherAttente('Recherche de ta main et des boutons de jeu…');
      tableDetectee = false;
      configurer('inconnu');
      chrono = chronometre();
      mesures = {};
      derniereVue = null;
      numero = Date.now();
      prochaineIA = 0;
      debutLecture = performance.now();
      if (video.requestVideoFrameCallback) {
        const horodater = (now,m) => {
          if (signal.aborted) return;
          trame = {id:m.presentedFrames,t:m.captureTime ?? m.presentationTime ?? now,
            source:m.captureTime != null ? 'capture' : 'présentation'};
          rappel = video.requestVideoFrameCallback(horodater);
        };
        rappel = video.requestVideoFrameCallback(horodater);
      }
      await video.play();
      if(signal.aborted)return;
      sessions.commencer(mode.value==='twister'?'Twister / Spin':formats[contexte]);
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
  style.onchange=()=>{
    try{localStorage.setItem('poker-style',style.value);}catch{}
    decrireStyle();
    effacer();
  };
  $('adapter').onchange = effacer;
  window.addEventListener('pagehide', () => arreter());
  return () => { if (session) arreter(); };
}
