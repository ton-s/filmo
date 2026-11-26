// Pile de calques (modales, lecteur) reliée à l'historique : le bouton « retour »
// d'un téléphone, d'une télécommande ou du navigateur ferme le calque du dessus.
const stack = [];
let seq = 0;

export function pushOverlay(onClose) {
  const id = 'ov' + ++seq;
  stack.push({ id, onClose });
  history.pushState({ overlay: id, below: history.state?.overlay || null }, '');
  return () => dismiss(id);
}

function dismiss(id) {
  const top = stack[stack.length - 1];
  if (top && top.id === id) history.back();
  else {
    // Calque qui n'est pas au sommet : on le retire directement.
    const i = stack.findIndex((o) => o.id === id);
    if (i >= 0) stack.splice(i, 1)[0].onClose();
  }
}

export function dismissTop() {
  if (!stack.length) return false;
  history.back();
  return true;
}

export const hasOverlay = () => stack.length > 0;

/** Ferme tout sans toucher à l'historique (changement de page). */
export function clearOverlays() {
  while (stack.length) stack.pop().onClose();
}

window.addEventListener('popstate', (e) => {
  const sid = e.state?.overlay || null;
  // Ferme tous les calques au-dessus de l'état atteint.
  while (stack.length && stack[stack.length - 1].id !== sid) stack.pop().onClose();
});
