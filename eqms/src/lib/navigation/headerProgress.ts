// The header owns one visual indicator. A detail snapshot can start it
// before navigation, then transfer its animation to the route loader.
export let headerBar: HTMLDivElement | null = null;
let preparation: { animation?: Animation } | undefined;

export function attachHeaderBar(node: HTMLDivElement | null) {
  if (node !== headerBar) cancelPreparation();
  headerBar = node;
}

export function startProgress(target: HTMLDivElement) {
  if (!target.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    target.style.transform = 'scaleX(1)';
    return undefined;
  }
  return target.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(.88)' }],
    { duration: 1400, easing: 'cubic-bezier(.12,.72,.2,1)', fill: 'forwards' });
}

export function takePreparation() {
  const current = preparation;
  preparation = undefined;
  return current;
}

export function cancelPreparation() {
  const current = takePreparation();
  if (!current) return;
  current.animation?.cancel();
  if (headerBar) headerBar.style.transform = 'scaleX(0)';
}

export function beginPreparation() {
  if (!headerBar) return undefined;
  // A newer selection owns the existing animation. Ignore late snapshots.
  const current = { animation: preparation ? preparation.animation : startProgress(headerBar) };
  preparation = current;
  return () => preparation === current;
}
