import { $ } from './ui.js';

const bouton = $('installer');
let invitation;
function installee() {
  bouton.hidden = true;
  $('installation').hidden = true;
}
if (window.pokerDesktop || matchMedia('(display-mode: standalone)').matches) installee();
window.addEventListener('appinstalled', installee);
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  invitation = e;
  $('installation').hidden = true;
});
bouton.onclick = async () => {
  if (!invitation) {
    $('installation').hidden = !$('installation').hidden;
    return;
  }
  const demande = invitation;
  invitation = null;
  await demande.prompt();
  if ((await demande.userChoice).outcome === 'accepted') installee();
};
if (!window.pokerDesktop && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {
    $('installation').textContent = 'Installation indisponible. Relance le serveur local et recharge cette page.';
  });
}
