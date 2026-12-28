import { $, el } from './ui.js';
import { journal } from './journal.js';

const euros = (n) => (n / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const date = (d) => new Date(d).toLocaleString('fr-FR');
export function centimes(valeur) {
  const match = /^(\d{1,9})(?:[,.](\d{1,2}))?$/.exec(valeur.trim());
  if (!match) throw Error('Indique un montant positif ou nul avec au maximum deux décimales.');
  return Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
}

export function totaux(sessions) {
  const bilan = { entrees: 0, frais: 0, gains: 0, net: 0, positif: 0, perte: 0, completes: 0, attente: 0, roi: null };
  for (const s of sessions) {
    const r = s.resultat;
    if (!r || ![r.entrees, r.frais, r.gains].every((n) => Number.isSafeInteger(n) && n >= 0)) {
      bilan.attente++;
      continue;
    }
    const net = r.gains - r.entrees - r.frais;
    bilan.entrees += r.entrees;
    bilan.frais += r.frais;
    bilan.gains += r.gains;
    bilan.net += net;
    bilan.positif += Math.max(0, net);
    bilan.perte += Math.max(0, -net);
    bilan.completes++;
  }
  const cout = bilan.entrees + bilan.frais;
  if (cout) bilan.roi = bilan.net / cout;
  return bilan;
}

export function sessionsLocales() {
  const archive = journal('poker-bilans-v1');
  const menu = $('sessions-liste'),
    form = $('sessions-form'),
    historique = $('sessions-historique');
  const champs = ['entrees', 'frais', 'gains'];
  const liste = new Map();
  let active,
    derniere,
    main,
    lecture = 0;
  const message = (t) => {
    $('sessions-message').textContent = t;
  };
  const erreur = () => message('Stockage local indisponible. Vérifie que le disque a assez de place.');
  const selection = () => liste.get(menu.value);
  const ligne = (s) =>
    date(s.debut) + ' · ' + (s.format || 'Archive') + ' · ' + (s.resultat ? euros(totaux([s]).net) : 'À compléter');
  const ajouter = (s) => {
    liste.set(s.debut, s);
    menu.prepend(el('option', { value: s.debut }, ligne(s)));
  };
  function bilan() {
    const t = totaux(liste.values());
    const libelle = t.completes ? euros(t.net) + ' net' : 'Aucun résultat confirmé';
    $('sessions-resume').replaceChildren(
      '· ' + liste.size + ' · ',
      el('strong', { class: t.net > 0 ? 'v-gain' : t.net < 0 ? 'v-perte' : '' }, libelle),
      t.attente ? ' · ' + t.attente + ' à compléter' : '',
    );
    const stat = (l, v, classe) =>
      el('div', { class: 'v-stat' }, el('span', { class: 'v-label' }, l), el('strong', { class: classe }, v));
    $('sessions-totaux').replaceChildren(
      stat('Entrées + frais', euros(t.entrees + t.frais)),
      stat('Encaissé', euros(t.gains)),
      stat('Gains nets', euros(t.positif), 'v-gain'),
      stat('Pertes nettes', euros(t.perte), 'v-perte'),
      stat(
        'Rendement',
        t.roi === null ? '—' : (100 * t.roi).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' %',
      ),
    );
  }
  function detail() {
    const s = selection();
    $('sessions-detail').textContent = s
      ? [
          s === active ? 'En cours' : s.fin ? 'Fin à ' + date(s.fin) : 'Session enregistrée',
          s.mains != null ? s.mains + ' mains observées' : '',
          s.decisions != null ? s.decisions + ' décisions lues' : '',
          s.resultat ? 'Net de la session ' + euros(totaux([s]).net) : 'Résultat à compléter',
        ]
          .filter(Boolean)
          .join(' · ')
      : 'Les sessions apparaîtront ici au démarrage du partage.';
  }
  async function afficher(rechargerChamps = true) {
    const s = selection(),
      id = ++lecture;
    detail();
    historique.replaceChildren();
    form.hidden = !s;
    if (rechargerChamps)
      for (const nom of champs)
        $('sessions-' + nom).value = s?.resultat ? (s.resultat[nom] / 100).toFixed(2).replace('.', ',') : '';
    if (!s) return;
    const lignes = await archive.charger(s.debut);
    if (id !== lecture) return;
    historique.replaceChildren(
      ...lignes
        .slice(-50)
        .reverse()
        .map((e) =>
          el(
            'p',
            {},
            [
              e.date ? new Date(e.date).toLocaleTimeString('fr-FR') : '',
              e.rue,
              e.main?.join?.(' '),
              e.tableau?.join?.(' '),
              e.pot ? 'Pot ' + e.pot : '',
              e.conseil || e.type,
              e.style,
            ]
              .filter(Boolean)
              .join(' · '),
          ),
        ),
    );
  }
  const pret = archive
    .liste()
    .then((archives) => {
      for (const s of archives) ajouter(s);
      menu.selectedIndex = 0;
      bilan();
      return afficher();
    })
    .catch(erreur);
  $('sessions-locales').ontoggle = () => {
    if ($('sessions-locales').open && selection()) afficher(false).catch(erreur);
  };
  menu.onchange = () => {
    message('');
    afficher().catch(erreur);
  };
  async function ajouterSession(s) {
    await pret;
    ajouter(s);
    menu.value = s.debut;
    bilan();
    await archive.enregistrer({ ...s });
    if (selection() === s) await afficher();
  }
  $('sessions-ajout').onclick = () => {
    const saisie = prompt(
      'Date et heure de la session (AAAA-MM-JJ HH:MM)',
      new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16).replace('T', ' '),
    );
    if (saisie === null) return;
    const d = new Date(saisie.replace(' ', 'T'));
    if (
      !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(saisie) ||
      !Number.isFinite(d.getTime()) ||
      d > Date.now() ||
      new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) !== saisie.replace(' ', 'T')
    )
      return message('Date ou heure invalide.');
    if (liste.has(d.toISOString())) return message('Une session existe déjà à cette heure.');
    ajouterSession({ debut: d.toISOString(), format: 'Manuel' }).catch(erreur);
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const s = selection();
    if (!s) return;
    let resultat;
    try {
      resultat = Object.fromEntries(
        champs.map((n) => [n, centimes($('sessions-' + n).value || (n === 'frais' ? '0' : ''))]),
      );
    } catch (err) {
      message(err.message);
      return;
    }
    try {
      await archive.enregistrer({ debut: s.debut, resultat });
      s.resultat = resultat;
      Array.from(menu.options).find((o) => o.value === s.debut).textContent = ligne(s);
      bilan();
      detail();
      message('Résultat enregistré sur cet appareil.');
    } catch {
      erreur();
    }
  };
  $('sessions-export').onclick = async () => {
    try {
      const sessions = [];
      for (const s of liste.values()) sessions.push({ ...s, evenements: await archive.charger(s.debut) });
      const url = URL.createObjectURL(
        new Blob(
          [JSON.stringify({ version: 2, unite: 'centimes EUR', totaux: totaux(sessions), sessions }, null, 2)],
          { type: 'application/json' },
        ),
      );
      el('a', { href: url, download: 'poker-sessions.json' }).click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch {
      erreur();
    }
  };
  const gestion = {
    commencer(format) {
      $('sessions-suite').hidden = false;
      active = { debut: new Date().toISOString(), format, mains: 0, decisions: 0 };
      derniere = main = null;
      ajouterSession(active).catch(erreur);
    },
    noter(e) {
      if (!active) return;
      const cle = [...e.main].sort().join('/');
      const empreinte = JSON.stringify([cle, e.tableau, e.pot, e.prix, e.type]);
      if (derniere === empreinte) return;
      derniere = empreinte;
      if (main !== cle) active.mains++;
      main = cle;
      if (e.type === 'conseil') active.decisions++;
      const horodatage = new Date().toISOString();
      const session = active;
      const { debut, mains, decisions, format } = session;
      archive
        .enregistrer({ debut, mains, decisions, format, dernier: horodatage }, { ...e, date: horodatage })
        .then(() => {
          if (selection() !== session) return;
          detail();
          if ($('sessions-locales').open) {
            historique.prepend(
              el(
                'p',
                {},
                [date(horodatage), e.main.join(' '), e.tableau.join(' '), e.conseil || e.type]
                  .filter(Boolean)
                  .join(' · '),
              ),
            );
            if (historique.children.length > 50) historique.lastElementChild.remove();
          }
        })
        .catch(erreur);
    },
    finMain() {
      derniere = main = null;
    },
    arreter() {
      if (!active) return;
      $('sessions-suite').hidden = true;
      active.fin = new Date().toISOString();
      archive.enregistrer({ debut: active.debut, fin: active.fin }).catch(erreur);
      active = null;
      detail();
      if ($('sessions-locales').open) afficher(false).catch(erreur);
    },
  };
  $('sessions-suite').onclick = () => {
    if (!active) return;
    const format = active.format;
    gestion.arreter();
    gestion.commencer(format);
    message('Nouvelle session ouverte. Le partage continue.');
  };
  return gestion;
}
