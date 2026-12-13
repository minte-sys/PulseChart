export function metric(parent: HTMLElement, label: string) {
  const el = document.createElement('div'),
    value = document.createElement('strong');
  el.className = 'pc-metric';
  el.append(label, value);
  parent.append(el);
  return (text: string) => {
    if (value.textContent !== text) value.textContent = text;
  };
}
export const number = (n: number) => n.toFixed(Math.abs(n) < 10 ? 5 : 2);
export const stamp = (time: number) =>
  new Date(time).toISOString().slice(5, 19).replace('T', ' ');
