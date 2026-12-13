import { $ } from './dom';
import { metric, number, stamp } from './inspector';
import type { IntegrityReport } from '../adapter';
export function createIntegrityPanel(
  root: HTMLElement,
  preview: (time: number, on: boolean) => void,
) {
  const el = $(root, 'integrity-panel');
  el.innerHTML =
    '<h3>Data integrity</h3><span class="pc-caption">Clock coverage · includes closed hours</span><div class="pc-big"></div><progress max="100"></progress>';
  const pct = el.querySelector<HTMLElement>('.pc-big')!,
    meter = el.querySelector('progress')!;
  const missing = metric(el, 'Missing intervals'),
    delay = metric(el, 'Delayed updates'),
    worst = metric(el, 'Longest delay'),
    corrected = metric(el, 'Corrected candles'),
    duplicate = metric(el, 'Duplicates dropped'),
    order = metric(el, 'Out of order');
  const box = document.createElement('section');
  box.className = 'pc-audit';
  box.hidden = true;
  el.append(box);
  box.innerHTML =
    '<h3>Last correction</h3><small></small><div class="pc-change"></div><button class="pc-compare" type="button">Hold to see original</button>';
  const button = box.querySelector('button')!;
  let time = 0,
    last = '';
  function stop() {
    preview(time, false);
    button.textContent = 'Hold to see original';
  }
  function start() {
    preview(time, true);
    button.textContent = 'Previewing original';
  }
  button.onpointerdown = (e) => {
    button.setPointerCapture(e.pointerId);
    start();
  };
  button.onpointerup =
    button.onpointercancel =
    button.onlostpointercapture =
    button.onblur =
      stop;
  button.onkeydown = (e) => {
    if (e.key === ' ' || e.key === 'Enter') start();
  };
  button.onkeyup = stop;
  return {
    show(on: boolean) {
      el.hidden = !on;
      if (!on) stop();
    },
    update(s: IntegrityReport) {
      const key = JSON.stringify(s);
      if (last === key) return;
      last = key;
      pct.textContent = s.coveragePct.toFixed(2) + '%';
      meter.value = s.coveragePct;
      missing(String(s.missingIntervals));
      delay(String(s.delayedUpdates));
      worst((s.maxDelayMs / 1000).toFixed(2) + ' s');
      corrected(String(s.correctedCandles));
      duplicate(String(s.duplicatesDropped));
      order(String(s.outOfOrderFixed));
      const c = s.correction;
      box.hidden = !c;
      if (c) {
        time = c.time;
        box.querySelector('small')!.textContent = stamp(time) + ' UTC';
        box.querySelector('.pc-change')!.textContent =
          ['Open', 'High', 'Low', 'Close']
            .map((name, i) =>
              c.before[i] === c.after[i]
                ? ''
                : name +
                  '  ' +
                  number(c.before[i]) +
                  ' → ' +
                  number(c.after[i]),
            )
            .filter(Boolean)
            .join('\n') || 'Revision received · OHLC unchanged';
      }
    },
  };
}
