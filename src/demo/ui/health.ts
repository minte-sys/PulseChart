import type { HealthSlot, BarFlag } from '../../core/events';
import { stamp } from './inspector';
const labels: Record<BarFlag, string> = {
  gap: 'Missing',
  corrected: 'Corrected',
  delayed: 'Delayed',
  duplicate: 'Duplicate',
  outOfOrder: 'Out of order',
};
export function mountHealth(shell: HTMLElement, focus: (time: number) => void) {
  const node = document.createElement('section');
  node.className = 'pc-health';
  node.setAttribute('aria-label', 'Chart health timeline');
  node.innerHTML =
    '<strong>Health</strong><div class="pc-track"></div><button type="button" aria-label="Previous incident">‹</button><output></output><button type="button" aria-label="Next incident">›</button>';
  shell.querySelector('.devpanel')!.before(node);
  const track = node.querySelector('div')!,
    out = node.querySelector('output')!;
  const [prev, next] = Array.from(node.querySelectorAll('button'));
  let slots: HealthSlot[] = [],
    selected: number | undefined,
    signature = '';
  const text = (s: HealthSlot) =>
    stamp(s.time) +
    ' UTC · ' +
    (s.flags.map((f) => labels[f]).join(', ') || 'Observed');
  function describe() {
    const pos = slots.findIndex((s) => s.time === selected);
    for (let i = 0; i < track.children.length; i++)
      track.children[i].setAttribute('aria-pressed', String(i === pos));
    out.textContent =
      pos < 0
        ? slots.length +
          ' slots · ' +
          slots.filter((s) => s.flags.length).length +
          ' flagged'
        : text(slots[pos]);
    out.title = out.textContent;
  }
  function seek(time: number) {
    selected = time;
    focus(time);
    describe();
  }
  function cycle(direction: number) {
    const flagged = slots.filter((s) => s.flags.length);
    if (!flagged.length) return;
    const i = flagged.findIndex((s) => s.time === selected);
    const index =
      i < 0
        ? direction === 1
          ? 0
          : flagged.length - 1
        : (i + direction + flagged.length) % flagged.length;
    seek(flagged[index].time);
  }
  prev.onclick = () => cycle(-1);
  next.onclick = () => cycle(1);
  function update(list: HealthSlot[]) {
    const key = JSON.stringify(list);
    if (signature === key) return;
    signature = key;
    slots = list;
    if (!list.some((s) => s.time === selected)) selected = undefined;
    prev.disabled = next.disabled = !list.some((s) => s.flags.length);
    track.title =
      'Most recent ' + list.length + ' time slots · oldest to newest';
    while (track.children.length > list.length)
      track.lastElementChild!.remove();
    list.forEach((s, i) => {
      const b =
        (track.children[i] as HTMLButtonElement) ||
        document.createElement('button');
      if (!b.parentNode) {
        b.type = 'button';
        b.tabIndex = -1;
        track.append(b);
      }
      b.title = text(s);
      b.setAttribute('aria-label', b.title);
      b.dataset.kind = s.flags.includes('corrected')
        ? 'corrected'
        : s.flags.includes('delayed')
          ? 'delayed'
          : (s.flags[0] ?? 'observed');
      b.onclick = () => seek(s.time);
    });
    describe();
  }
  return { update, destroy: () => node.remove() };
}
