let numero = 0;

// Le processus Windows reçoit des masques binaires, jamais le bureau.
export function segmenter(masks, type = 'chiffres') {
  const id = ++numero;
  return new Promise((resolve, reject) => {
    const hote = window.chrome.webview;
    function nettoyer() {
      clearTimeout(delai);
      hote.removeEventListener('message', reponse);
    }
    function reponse({ data }) {
      if (data?.segmentation?.id !== id) return;
      nettoyer();
      resolve(data.segmentation);
    }
    const delai = setTimeout(() => {
      nettoyer();
      reject(Error('Python ne répond pas · Relance Poker Analysis'));
    }, 2000);
    hote.addEventListener('message', reponse);
    hote.postMessage({ masks, id, type });
  });
}

// Uniquement les bandeaux des trois sièges. Le changement de cartes ou de
// montants ne nécessite pas de refaire une reconnaissance des mêmes noms.
export function bandeaux(canvas, sieges) {
  const noms = document.createElement('canvas');
  noms.width = 520;
  noms.height = 300;
  const ctx = noms.getContext('2d');
  for (const [i, { x, y, k }] of sieges.entries()) {
    ctx.drawImage(canvas, x - 80 * k, y - 63 * k, 160 * k, 32 * k, 0, i * 100, 480, 96);
  }
  return noms.toDataURL('image/png').split(',')[1];
}

export async function lireNoms(image, signal, requete, model) {
  const r = await requete('chat', signal, {
    model,
    stream: false,
    options: { temperature: 0, num_ctx: 2048, num_predict: 64 },
    format: {
      type: 'object',
      properties: { names: { type: 'array', items: { type: 'string' }, minItems: 3, maxItems: 3 } },
      required: ['names'],
    },
    messages: [
      {
        role: 'user',
        content:
          'Transcribe the three player names in this image, top to bottom. Omit small circle badges D PB GB SB BB. Use ? for unknown. Only names.',
        images: [image],
      },
    ],
  });
  const noms = JSON.parse(r.message.content).names;
  if (
    !Array.isArray(noms) ||
    noms.length !== 3 ||
    new Set(noms).size !== 3 ||
    noms.some((n) => typeof n !== 'string' || !/^[\p{L}\p{N}_.-]{1,32}$/u.test(n))
  )
    throw Error('Noms incertains');
  return noms;
}
