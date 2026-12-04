// Small shared helpers for the demo page: DOM builder, page shell with provenance footer,
// number formatting and theme-aware chart colours. No framework required.

export type Dataset = { name: string; license: string; url: string };

export type ShellOptions = {
  title: string;
  pitch: string;
  /** GitHub "owner/name". */
  repo: string;
  /** Every dataset the page shows, with the licence it is published under. */
  datasets: Dataset[];
  /** Shown in the footer, e.g. "Research software. Not medical advice." */
  notice?: string;
};

type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, string | number | boolean | EventListener | undefined>;

/** Create an element: h('button', { class: 'primary', onclick: run }, 'Run'). */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue;
    if (typeof value === 'function') element.addEventListener(name.replace(/^on/, ''), value);
    else if (value === true) element.setAttribute(name, '');
    else element.setAttribute(name, String(value));
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    element.append(child instanceof Node ? child : String(child));
  }
  return element;
}

export const fmtInt = (value: number): string => Math.round(value).toLocaleString('en-US');
export const fmtNum = (value: number, digits = 2): string =>
  value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const fmtPct = (fraction: number, digits = 1): string => `${fmtNum(fraction * 100, digits)}%`;

/** Read a design token (CSS custom property) for use in canvas/SVG charts. */
export const cssVar = (name: string): string =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** The categorical series colours for the current theme, in their fixed order. */
export const seriesColors = (): string[] =>
  [1, 2, 3, 4, 5, 6, 7, 8].map((slot) => cssVar(`--series-${slot}`));

export async function fetchJson<T>(path: string): Promise<T> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Could not load ${path} (HTTP ${response.status})`);
  return (await response.json()) as T;
}

// Browsers can block storage (strict privacy settings, sandboxed frames). The page must still render.
function readStoredTheme(): string | null {
  try {
    return localStorage.getItem('theme');
  } catch {
    return null;
  }
}

function storeTheme(theme: string): void {
  try {
    localStorage.setItem('theme', theme);
  } catch {
    // Not saved; the choice still applies to this visit.
  }
}

function themeToggle(): HTMLButtonElement {
  const root = document.documentElement;
  const stored = readStoredTheme();
  if (stored === 'light' || stored === 'dark') root.dataset.theme = stored;
  const isDark = (): boolean =>
    root.dataset.theme
      ? root.dataset.theme === 'dark'
      : window.matchMedia('(prefers-color-scheme: dark)').matches;
  const button = h('button', { type: 'button', 'aria-label': 'Switch between light and dark theme' });
  const paint = (): void => {
    button.textContent = isDark() ? 'Light theme' : 'Dark theme';
  };
  button.addEventListener('click', () => {
    const next = isDark() ? 'light' : 'dark';
    root.dataset.theme = next;
    storeTheme(next);
    paint();
    window.dispatchEvent(new Event('themechange')); // charts listen and repaint with the new tokens
  });
  paint();
  return button;
}

/** Render the page header, an empty <main>, and the provenance footer. Returns the <main> element. */
export function mountShell(options: ShellOptions): HTMLElement {
  const root = document.getElementById('root');
  if (!root) throw new Error('missing #root');
  const repoUrl = `https://github.com/${options.repo}`;
  const main = h('main', { class: 'wrap', id: 'app' });
  const build = h('span', {}, 'development build');

  root.replaceChildren(
    h(
      'header',
      { class: 'site-header wrap' },
      h(
        'div',
        { class: 'top' },
        h('h1', {}, options.title),
        h(
          'nav',
          { 'aria-label': 'Project links' },
          h('a', { href: repoUrl }, 'Source on GitHub'),
          h('a', { href: `${repoUrl}#readme` }, 'Docs'),
          themeToggle(),
        ),
      ),
      h('p', { class: 'pitch' }, options.pitch),
    ),
    main,
    h(
      'footer',
      { class: 'site-footer wrap' },
      h(
        'p',
        {},
        'Data: ',
        ...options.datasets.flatMap((dataset, index) => [
          index > 0 ? ' · ' : '',
          h('a', { href: dataset.url }, dataset.name),
          ` (License: ${dataset.license})`,
        ]),
      ),
      h('p', {}, h('a', { href: repoUrl }, options.repo), ' · ', build),
      options.notice ? h('p', {}, options.notice) : null,
    ),
  );

  fetchJson<{ commit: string; builtAt: string }>('./version.json')
    .then(({ commit, builtAt }) => {
      build.replaceChildren(
        'commit ',
        h('a', { href: `${repoUrl}/commit/${commit}`, class: 'mono' }, commit.slice(0, 7)),
        ` · built ${builtAt.slice(0, 16).replace('T', ' ')} UTC`,
      );
    })
    .catch(() => undefined); // no stamp when running `vite dev`

  return main;
}
