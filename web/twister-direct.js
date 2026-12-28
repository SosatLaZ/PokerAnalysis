import { objets, carteSurImage } from './poker-master.js';
import { lireEcran } from '../src/analyse/ecran.js';
import { conseilTwister } from '../src/analyse/twister.js';

let id = 0;
export function reconnaitreTexte(ocr,signal) {
  return new Promise((resolve,reject)=>{
    const hote = window.chrome?.webview, n = ++id;
    if (!hote) return reject(Error('La lecture Twister nécessite l’application Windows.'));
    const finir = (e)=>{
      if (e && e.data.ocrId !== n) return;
      clearTimeout(timer);
      signal.removeEventListener('abort',annuler);
      hote.removeEventListener('message',finir);
      if (Array.isArray(e?.data.mots)) resolve(e.data.mots);
      else reject(Error('OCR Windows indisponible ou trop lent.'));
    };
    const annuler=()=>finir();
    const timer=setTimeout(annuler,2400);
    hote.addEventListener('message',finir);
    signal.addEventListener('abort',annuler,{once:true});
    hote.postMessage({ocr,id:String(n)});
  });
}

// Recherche géométrique sans coordonnées absolues, face claire et symboles
// au centre ou dans le coin. Un seul couple de cartes privées est accepté.
export function localiserTwister(im) {
  const faces = objets(im).filter(c=>c.type===1 && c.w>=32 && c.w/c.h>.54 && c.w/c.h<.84);
  const lignes=[];
  for(const c of faces.sort((a,b)=>a.x-b.x)){
    const ligne=lignes.find(l=>Math.abs(l[0].y-c.y)<.13*c.h && Math.abs(l[0].w-c.w)<.16*c.w &&
      c.x-l.at(-1).x<1.6*c.w);
    if(ligne) ligne.push(c); else lignes.push([c]);
  }
  const paires=lignes.filter(l=>l.length===2 && l[0].w>=46);
  if(paires.length!==1) throw Error(paires.length?'Plusieurs mains visibles · Partage une seule table':'Recherche des deux cartes · Agrandis la table');
  const main=paires[0], h=main[0].h, x=(main[0].x+main[1].x)/2, y=main[0].y;
  const haut=lignes.filter(l=>l!==main && l[0].y < y-.65*h && l[0].y>y-4.2*h &&
    l.some(c=>Math.abs(c.x-x)<2.7*h));
  if(haut.length>1 || haut.length && ![3,4,5].includes(haut[0].length)) throw Error('Cartes communes incomplètes');
  const lire=c=>{
    try{return carteSurImage(im,c);}catch{return carteSurImage(im,c,true);}
  };
  const gauche=Math.max(0,Math.round(x-7*h)), top=Math.max(0,Math.round(y-6.5*h));
  return {main:main.map(lire),tableau:(haut[0]||[]).map(lire),h,x,y,
    gauche,top,w:Math.min(im.width-gauche,Math.round(x+7*h)-gauche),
    hauteur:Math.min(im.height-top,Math.round(y+2.9*h)-top)};
}

function lignesTexte(mots){
  const groupes=[];
  for(const m of mots.filter(m=>m.t.trim()).sort((a,b)=>a.y-b.y)){
    const y=m.y+m.h/2;
    const g=groupes.find(g=>Math.abs(g.y-y)<.6*m.h);
    if(g)g.mots.push(m);else groupes.push({y,mots:[m]});
  }
  return groupes.map(g=>({y:g.y,t:g.mots.sort((a,b)=>a.x-b.x).map(m=>m.t).join(' ')
    .normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()}));
}
function unique(lignes,exp) {
  const values=lignes.flatMap(l=>[...l.t.matchAll(exp)].map(m=>Number(m[1])));
  if(values.length>1) throw Error('Plusieurs montants possibles · Partage une seule table');
  return values[0];
}

// Sur les interfaces qui placent l'action sous le nom, ne retenir que
// l'association non ambiguë d'un libellé et d'un pseudo dans le même siège.
export function lireSieges(zone,mots) {
  const gestes={raise:'raise',relance:'raise',bet:'bet',mise:'bet',check:'check',parole:'check',
    suit:'call',call:'call',fold:'fold',couche:'fold',tapis:'allin'};
  const resultat=[];
  for (const sens of [-1,1]) {
    const region=mots.filter(m=>m.y>zone.echelle*.55 && m.y<zone.heroY-zone.echelle*.7 &&
      sens*(m.x+m.w/2-zone.centre)>zone.echelle*1.1);
    const candidats=region.filter(m=>Object.hasOwn(gestes,m.t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()));
    if(candidats.length!==1)continue;
    const a=candidats[0];
    const possibles=region.filter(m=>m!==a && m.y<a.y && a.y-m.y<zone.echelle*1.35 &&
      Math.abs(m.x+m.w/2-a.x-a.w/2)<zone.echelle*.65 &&
      /^[\p{L}][\p{L}\p{N}_.-]{2,23}$/u.test(m.t) &&
      !/^(dealer|blindes?|joueurs?|players?|pot|twister|hero|toi|stack|chips|jetons|effectif|btn|fold|allin|niveau|blinds?)$/i.test(m.t));
    if(possibles.length!==1)continue;
    const action=gestes[a.t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()];
    resultat.push({pseudo:possibles[0].t,action,actif:action!=='fold'});
  }
  return new Set(resultat.map(j=>j.pseudo)).size===resultat.length?resultat:[];
}

export function lireTwister(zone,mots) {
  const lignes=lignesTexte(mots);
  const bas=lignes.filter(l=>l.y>zone.heroY+zone.echelle*.38);
  const jeu=lignes.filter(l=>l.y<zone.heroY+zone.echelle*.38);
  const texte=lignes.map(l=>l.t).join(' | ');
  if (/\b(?:joueurs|players)\s*:?\s*[4-9]\b/.test(texte)) throw Error('Plus de trois joueurs · Choisis le mode adapté');
  if (!zone.tableau.length && /\b(flop|turn|river|riviere|tournant)\b/.test(texte))
    throw Error('Tableau manquant · Conseil suspendu');
  const actions=bas.map(l=>l.t).join(' ');
  if (/main suivante|next hand|showdown|pot annexe|side pot|remporte|gagne avec|sit out|attente de/.test(texte))
    throw Error('Fin de main ou situation non prise en charge');
  if (/[€$]|\d[.,]\d|\d\s+\d{3}\b|\d\s*bb\b/.test(actions) ||
      /\bpot(?: total)?\s*[:=]?\s*(?:[€$]|\d+[.,]\d|\d+\s*(?:bb\b|[€$]))/.test(texte))
    throw Error('Montants à vérifier · Jetons entiers uniquement');
  const check=/\b(check|parole|checker)\b/.test(actions);
  const fold=/\b(fold|coucher|passer)\b/.test(actions);
  const bet=/\b(bet|miser|mise)\b/.test(actions);
  const call=unique(bas,/\b(?:suivre|payer|call)\s*[:=]?\s*(\d+)\b/g);
  if(check ? fold || call!=null || !bet : !fold || !call) throw Error('En attente de boutons actifs lisibles');
  if (!bas.some(l=>check ? /\b(check|parole|checker)\b/.test(l.t) && /\b(bet|miser|mise)\b/.test(l.t)
    : /\b(fold|coucher|passer)\b/.test(l.t) && /\b(suivre|payer|call)\b/.test(l.t)))
    throw Error('Boutons non alignés · Conseil suspendu');
  const pot=unique(jeu,/\bpot(?: total)?\s*[:=]?\s*(\d+)\b(?![.,]\d|\s*bb\b|\s+\d{3}\b)/g);
  if(!pot) throw Error('Pot illisible · Affiche le montant en jetons');
  const match=texte.match(/\b(?:blindes?|blinds?|niveau|level)\s*:?\s*(\d+)\s*[/\-]\s*(\d+)\b/);
  const pb=Number(match?.[1]), bb=Number(match?.[2]);
  const nb=unique(jeu,/\b(?:joueurs? en jeu|joueurs? actifs?|players? in hand|active players?)\s*:?\s*([23])\b/g);
  const total=unique(jeu,/\b(?:joueurs|players)\s*:?\s*([23])\b/g);
  const stack=unique(jeu,/\b(?:effectif|effective stack)\s*:?\s*(\d+)\b/g);
  const position=texte.match(/\b(?:toi|you|hero|moi)\s*[:·-]?\s*(btn|sb|bb|pb|gb)\b/)?.[1];
  const pos=({btn:'BTN',sb:'SB',bb:'BB',pb:'SB',gb:'BB'})[position];
  const prix=call||0;
  let ligne, actif=nb;
  if (!zone.tableau.length && bb>pb && pb>0) {
    if(pot===pb+bb && ((pos==='BTN' && prix===bb && total===3) || (pos==='SB' && prix===bb-pb))){
      ligne='ouvrir'; actif=pos==='BTN'?3:2;
    } else if (pos==='BB' && pot===bb*2 && !prix){ligne='limpSB';actif=2;}
    else if (pos==='BB' && prix>=bb && pot===bb*2+prix){ligne='raiseSB';actif=2;}
    else if (pos==='SB' && prix+pb>=bb*2 && pot===prix+2*pb+bb && total===3){ligne='raiseBTN';actif=3;}
  }
  if(nb && actif!==nb || total && actif>total) throw Error('Nombre de joueurs incompatible avec les mises');
  if(!actif && total===2) actif=2;
  if(!actif && !/\b(twister|spin|expresso)\b/.test(texte) && total!==3)
    throw Error('Format incertain · Affiche le titre et les sièges');
  const s=lireEcran({etat:'decision',main:zone.main,tableau:zone.tableau,pot,aSuivre:prix,
    unite:'jetons',adversaires:actif?actif-1:2,actions:check?['check','bet']:['fold','call']});
  s.nombreIncertain=!actif;
  s.siegesLus=lireSieges(zone,mots);
  if (!s.tableau.length && pot>0 && pos==='SB' && ligne==='raiseBTN')
    s.blindes={petite:pb,grosse:bb,relance:prix+pb,complement:prix+pb-bb};
  s.contexteTwister={position:pos,pb:pb||null,bb:bb||null,stack,total,actif,ligne};
  if (pos && stack && bb && pb && total && ligne) {
    const {d}=conseilTwister({main:s.main,tableau:s.tableau,duel:total===2,position:pos,bb,pb,stack,ligne,total:prix+(pos==='SB'?pb:bb)});
    const autorise = ['suit','couche'].includes(d.action) ? !check : d.action==='parole' ? check :
      /\b(relancer|raise|tapis|all.in)\b/.test(actions);
    if(autorise) {
      if (['relance','tapis'].includes(d.action)) s.actions.push('raise');
      s.decisionTwister={action:d.action,titre:d.titre,raisons:d.raisons};
    }
  }
  return s;
}

export async function analyserTwister(canvas,ctx,signal,ocr=reconnaitreTexte,video){
  const zone=localiserTwister(ctx.getImageData(0,0,canvas.width,canvas.height));
  const image=document.createElement('canvas');
  const k=Math.min(1.7,1750/zone.w,1350/zone.hauteur);
  image.width=Math.round(zone.w*k);image.height=Math.round(zone.hauteur*k);
  image.getContext('2d').drawImage(canvas,zone.gauche,zone.top,zone.w,zone.hauteur,0,0,image.width,image.height);
  const mots=await ocr(image.toDataURL('image/png').split(',')[1],signal);
  if (video && !signal.aborted) {
    if (video.videoWidth!==canvas.width || video.videoHeight!==canvas.height) throw Error('Taille de la table modifiée');
    // Contrôler chaque bloc de la zone de décision après le retour de
    // l’OCR. Un coût modifié peut ne concerner que quelques pixels.
    const mini=document.createElement('canvas');
    mini.width=360; mini.height=200;
    const g=mini.getContext('2d',{willReadFrequently:true});
    const extrait=source=>{
      g.drawImage(source,zone.gauche,zone.top,zone.w,zone.hauteur,0,0,360,200);
      return g.getImageData(0,0,360,200).data;
    };
    const a=extrait(canvas),b=extrait(video);
    let changements=0;
    for(let i=0;i<a.length;i+=4)
      if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>100 && ++changements>=8)
        throw Error('Table en mouvement · Nouvelle lecture');
  }
  return lireTwister({...zone,centre:(zone.x-zone.gauche)*k,heroY:(zone.y-zone.top)*k,echelle:zone.h*k},mots);
}
