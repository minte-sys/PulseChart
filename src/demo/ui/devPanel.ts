import { $ } from './dom';
import type { SimulationKind, EngineEvent } from '../adapter';
export function createDevPanel(
  root: HTMLElement,
  simulate: (kind: SimulationKind) => void,
) {
  const abort = new AbortController(),
    list = $(root, 'dev-log');
  for (const kind of [
    'reversal',
    'duplicate',
    'outOfOrder',
    'delay',
    'gap',
    'disconnect',
  ] as const) {
    const b = document.createElement('button');
    b.className = 'dev-btn dev-' + kind;
    b.textContent =
      kind === 'reversal'
        ? 'Return flip'
        : kind === 'outOfOrder'
          ? 'Out of order'
          : kind;
    b.addEventListener('click', () => simulate(kind), { signal: abort.signal });
    $(root, 'dev-actions').append(b);
  }
  let count = 0;
  return {
    destroy: () => abort.abort(),
    push(e: EngineEvent) {
      const li = document.createElement('li');
      li.dataset.level = e.level;
      const time = document.createElement('time'),
        level = document.createElement('span');
      time.textContent = new Date(e.at).toISOString().slice(11, 19);
      level.textContent = e.level;
      level.className = 'lvl';
      li.append(time, level, document.createTextNode(e.message));
      list.prepend(li);
      if (list.children.length > 80) list.lastElementChild?.remove();
      $(root, 'dev-count').textContent = ++count + ' events';
    },
  };
}
