export function $(root: HTMLElement, key: string) {
  return root.querySelector<HTMLElement>('[data-pc="' + key + '"]')!;
}
export function disposer() {
  const tasks: (() => void)[] = [];
  function add(fn: () => void) {
    tasks.push(fn);
  }
  function listen<K extends keyof GlobalEventHandlersEventMap>(
    target: EventTarget,
    name: K,
    handler: (e: GlobalEventHandlersEventMap[K]) => void,
  ) {
    const fn = handler as EventListener;
    target.addEventListener(name, fn);
    add(() => target.removeEventListener(name, fn));
  }
  function dispose() {
    for (const fn of tasks.splice(0).reverse()) fn();
  }
  return { add, listen, run: dispose };
}
