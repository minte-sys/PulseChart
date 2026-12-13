import { compare, example, type Tape } from './replayModel';
import './replay.css';

export function mountReplay(root: HTMLElement, snapshot: () => Tape) {
  const launch = document.createElement('button');
  launch.className = 'pc-replay-open';
  launch.textContent = 'Replay & Diff';
  root.querySelector('.dev-title')!.after(launch);
  const panel = document.createElement('dialog');
  panel.className = 'pc-replay';
  panel.setAttribute('aria-label', 'Replay and Diff');
  panel.innerHTML = `<header><strong>Replay & Diff</strong><button data-close>Close</button></header>
<nav><button data-example>Fault example</button><button data-session>Recorded window</button></nav>
<p></p><div><b>━ PulseChart</b> <label><input type="checkbox" checked> ┄ Last arrival</label></div>
<canvas width="1200" height="360" aria-label="Closing prices by candle time"></canvas>
<footer><button data-play>Play</button><span>10×</span><input type="range" min="0" value="0" aria-label="Replay position"><output></output></footer>
<section></section><small></small>`;
  document.body.append(panel);
  const get = (s: string) => panel.querySelector<HTMLElement>(s)!;
  const canvas = panel.querySelector('canvas')!,
    ctx = canvas.getContext('2d')!;
  const slider = panel.querySelector<HTMLInputElement>('[type=range]')!,
    diff = panel.querySelector<HTMLInputElement>('[type=checkbox]')!;
  const play = get('[data-play]');
  let tape: Tape, timer: number | undefined;
  function render() {
    const i = slider.valueAsNumber;
    const { rows, naive, message, stale, changed, report } = compare(tape, i);
    get('output').textContent = i + ' / ' + tape.entries.length;
    get('section').textContent =
      message +
      ' · ' +
      stale +
      ' stale · ' +
      report.duplicatesDropped +
      (report.duplicatesDropped === 1 ? ' duplicate · ' : ' duplicates · ') +
      report.missingIntervals +
      ' missing';
    const c = changed.at(-1);
    get('small').textContent = c
      ? changed.length +
        (changed.length === 1
          ? ' differing close · PulseChart '
          : ' differing closes · Latest PulseChart ') +
        c.close +
        ' vs last arrival ' +
        naive.get(c.time)
      : 'No closing price difference. Identical duplicates do not move the line.';
    ctx.clearRect(0, 0, 1200, 360);
    if (!rows.length) return;
    const prices = [...rows.map((c) => c.close), ...naive.values()];
    const hi = Math.max(...prices),
      lo = Math.min(...prices);
    const start = rows[0].time;
    const x = (t: number) =>
      40 + (970 * (t - start)) / Math.max(tape.step, rows.at(-1)!.time - start);
    const y = (v: number) =>
      hi === lo ? 180 : 300 - (250 * (v - lo)) / (hi - lo);
    ctx.font = '24px monospace';
    for (const v of new Set([lo, hi])) {
      ctx.fillStyle = '#26364a';
      ctx.fillRect(0, y(v), 1020, 2);
      ctx.fillStyle = '#bfccdb';
      ctx.fillText(String(+v.toPrecision(7)), 1030, y(v) + 7, 165);
    }
    for (const ghost of diff.checked ? [false, true] : [false]) {
      ctx.fillStyle = ctx.strokeStyle = ghost ? '#ffb464' : '#45dfbe';
      ctx.lineWidth = ghost ? 4 : 8;
      ctx.setLineDash(ghost ? [12, 10] : []);
      ctx.beginPath();
      rows.forEach((c, j) => {
        const px = x(c.time),
          py = y(ghost ? naive.get(c.time)! : c.close);
        // Break the line across missing intervals instead of inventing prices.
        if (!j || c.time - rows[j - 1].time !== tape.step) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
        ctx.fillRect(px - 5, py - 5, 10, 10);
      });
      ctx.stroke();
    }
  }
  function pause() {
    window.clearTimeout(timer);
    timer = undefined;
    play.textContent = 'Play';
  }
  function advance() {
    const n = slider.valueAsNumber;
    if (n >= tape.entries.length) {
      pause();
      play.textContent = 'Restart';
      return;
    }
    play.textContent = 'Pause';
    const delay = n ? (tape.entries[n].at - tape.entries[n - 1].at) / 10 : 0;
    timer = window.setTimeout(() => {
      slider.valueAsNumber = n + 1;
      render();
      advance();
    }, delay);
  }
  function start(t: Tape, recorded = false) {
    pause();
    tape = t;
    get('p').textContent =
      t.name +
      ' · ' +
      (recorded
        ? 'Up to 120 events since history load · normalized snapshots and status'
        : 'Stale close, duplicate, backfill and gap');
    slider.max = String(t.entries.length);
    slider.value = '0';
    play.toggleAttribute('disabled', !t.entries.length);
    render();
    if (t.entries.length) advance();
    else
      get('section').textContent =
        'Waiting for feed events. Select Recorded window again to refresh.';
  }
  launch.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    panel.showModal();
    start(example());
  };
  get('[data-example]').onclick = () => start(example());
  get('[data-session]').onclick = () => start(snapshot(), true);
  get('[data-close]').onclick = () => panel.close();
  panel.onclose = pause;
  panel.onkeydown = (e) => e.stopPropagation();
  slider.oninput = () => {
    pause();
    render();
  };
  diff.onchange = render;
  play.onclick = () => {
    if (timer !== undefined) return pause();
    if (slider.value === slider.max) {
      slider.value = '0';
      render();
    }
    advance();
  };
  return () => {
    pause();
    panel.remove();
    launch.remove();
  };
}
