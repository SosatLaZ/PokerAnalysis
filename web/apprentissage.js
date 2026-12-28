import { entrainer } from '../src/analyse/tendances.js';
self.onmessage = ({data:{id, joueurs, rue}}) => {
  const resultats = joueurs.map(({nom, historique, delai}) =>
    ({nom, ...entrainer(historique, rue, delai)}));
  self.postMessage({id, resultats});
};
