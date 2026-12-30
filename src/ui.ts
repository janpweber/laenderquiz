// Kleine Bausteine der Oberfläche, von allen Spielen genutzt
export const SVG_NS = 'http://www.w3.org/2000/svg';

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// Kleine Strich-Icons im Kreis, wie auf havaslifeberlin.de
export const ICONS = {
  play: 'M10 8 L17 12 L10 16 Z',
  arrow: 'M7 12 H17 M13 8 L17 12 L13 16',
  again: 'M17 9 A6 6 0 1 0 18 13 M17 5 V9 H13',
  settings: 'M5 7 H19 M5 12 H19 M5 17 H19 M9 5 V9 M15 10 V14 M8 15 V19',
  check: 'M6 12 L10 16 L18 8',
  stop: 'M8 8 H16 V16 H8 Z',
  trophy: 'M8 5 H16 V10 A4 4 0 0 1 8 10 Z M8 7 H5 V8 A3 3 0 0 0 8 11 M16 7 H19 V8 A3 3 0 0 1 16 11 M12 14 V17 M9 19 H15',
  flag: 'M6 21 V4 M6 4 H17 L15 8 L17 12 H6',
  list: 'M9 7 H18 M9 12 H18 M9 17 H18 M5.5 7 H6 M5.5 12 H6 M5.5 17 H6',
  download: 'M12 4 V15 M7 10 L12 15 L17 10 M5 20 H19',
  book: 'M12 7 C10 5 7 5 4 6 V18 C7 17 10 17 12 19 C14 17 17 17 20 18 V6 C17 5 14 5 12 7 Z M12 7 V19',
  bell: 'M6 16 V11 A6 6 0 0 1 18 11 V16 L19.5 17.5 H4.5 Z M10 19.5 A2 2 0 0 0 14 19.5',
  map: 'M4 7 L9 5 L15 7 L20 5 V17 L15 19 L9 17 L4 19 Z M9 5 V17 M15 7 V19',
  around: 'M12 9 A3 3 0 1 1 12 15 A3 3 0 1 1 12 9 M12 3.5 V5.5 M12 18.5 V20.5 M3.5 12 H5.5 M18.5 12 H20.5 M6 6 L7.4 7.4 M16.6 16.6 L18 18 M18 6 L16.6 7.4 M7.4 16.6 L6 18',
  pin: 'M12 21 C9 17 6 13.5 6 10 A6 6 0 0 1 18 10 C18 13.5 15 17 12 21 Z M12 7.5 A2.5 2.5 0 1 1 12 12.5 A2.5 2.5 0 1 1 12 7.5',
};

export function icon(content: keyof typeof ICONS | string): HTMLSpanElement {
  const wrap = el('span', { className: 'icon' });
  if (content in ICONS) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', ICONS[content as keyof typeof ICONS]);
    svg.append(path);
    wrap.append(svg);
  } else {
    wrap.textContent = content;
  }
  return wrap;
}

export function card(
  label: string,
  iconContent: string,
  onclick: () => void,
  className = '',
  sublabel?: string,
): HTMLButtonElement {
  return el('button', { className: `card ${className}`.trim(), onclick }, [
    icon(iconContent),
    el('span', { className: 'label' }, [label, ...(sublabel ? [el('small', {}, [sublabel])] : [])]),
    el('span', { className: 'chevron', ariaHidden: 'true' }, ['›']),
  ]);
}

// Auswahl-Chips für die Einstellungen
export function chips<T>(options: { label: string; value: T }[], selected: (v: T) => boolean, onpick: (v: T) => void) {
  return el(
    'div',
    { className: 'chips', role: 'group' },
    options.map((o) =>
      el('button', { className: selected(o.value) ? 'chip selected' : 'chip', onclick: () => onpick(o.value) }, [o.label]),
    ),
  );
}

export function withClass<T extends Element>(node: T, className: string): T {
  if (className) node.classList.add(className);
  return node;
}

export function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, text?: string) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (text !== undefined) node.textContent = text;
  return node;
}

// Rückfrage vor dem Abbrechen: schwarzer Bildschirm, damit das Spiel verdeckt ist.
// Der große Knopf führt zurück ins Spiel, damit ein zweiter Fehltipp nichts kaputt macht.
export interface ConfirmLeave {
  question: string;
  detail?: string;
  stay: string;
  leave: string;
  onLeave(): void;
  // z. B. Zeit anhalten, solange die Rückfrage offen ist
  onPause?(): void;
  onResume?(): void;
}

export function confirmLeave(c: ConfirmLeave): HTMLDivElement {
  c.onPause?.();
  const stay = el('button', { className: 'card primary', onclick: () => {
    overlay.remove();
    c.onResume?.();
  } }, [icon('play'), el('span', { className: 'label' }, [c.stay])]);
  const overlay = el('div', { className: 'abort-overlay', role: 'dialog', ariaModal: 'true', ariaLabel: c.question }, [
    el('p', { className: 'abort-question' }, [c.question]),
    ...(c.detail ? [el('p', { className: 'abort-detail' }, [c.detail])] : []),
    stay,
    el('button', { className: 'text-button', onclick: () => {
      overlay.remove();
      c.onLeave();
    } }, [c.leave]),
  ]);
  document.querySelector('#app')!.append(overlay);
  stay.focus();
  return overlay;
}

// Knopf „Quiz abbrechen“ / „Lernen beenden“ mit Rückfrage
export function leaveButton(kind: 'quiz' | 'lernen', onLeave: () => void, pause?: { onPause(): void; onResume(): void }) {
  const texts = kind === 'quiz'
    ? { label: 'Quiz abbrechen', question: 'Quiz wirklich abbrechen?', stay: 'Weiterspielen', leave: 'Abbrechen' }
    : { label: 'Lernen beenden', question: 'Lernen wirklich beenden?', stay: 'Weiterlernen', leave: 'Beenden' };
  return el('button', {
    className: 'text-button abort',
    onclick: () => confirmLeave({ ...texts, onLeave, ...pause }),
  }, [texts.label]);
}
