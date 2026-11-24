/** Aides DOM sûres : uniquement createElement + textContent (compatible Trusted Types). */

type Child = Node | string;

interface ElementProps {
  readonly className?: string;
  readonly text?: string;
  readonly attributes?: Readonly<Record<string, string>>;
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: ElementProps = {},
  children: readonly Child[] = [],
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (props.className !== undefined) {
    element.className = props.className;
  }
  if (props.text !== undefined) {
    element.textContent = props.text;
  }
  for (const [name, value] of Object.entries(props.attributes ?? {})) {
    element.setAttribute(name, value);
  }
  element.append(...children);
  return element;
}

export function byId<T extends HTMLElement>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) {
    throw new Error(`Élément #${id} introuvable ou de type inattendu`);
  }
  return element;
}

export function queryParam(name: string): string | null {
  return new URLSearchParams(location.search).get(name);
}

/** Signale la fin d'un scénario automatisé et publie le rapport JSON dans la page. */
export function publishReport(target: HTMLElement, report: unknown): void {
  target.textContent = JSON.stringify(report, null, 2);
  document.body.dataset['state'] = 'done';
}
