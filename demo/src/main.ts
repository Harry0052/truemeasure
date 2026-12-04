import './style.css';
import { BoardScene, webglAvailable } from './scene';
import {
  REASONS,
  type Cell,
  type Gallery,
  type Photo,
  type ProfileName,
  type RealBench,
} from './data';
import { cssVar, fetchJson, fmtInt, fmtNum, fmtPct, h, mountShell } from './ui';

const SVG = 'http://www.w3.org/2000/svg';
const svg = (tag: string, attrs: Record<string, string | number> = {}, text?: string): SVGElement => {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (text !== undefined) el.textContent = text;
  return el;
};

const app = mountShell({
  title: 'TrueMeasure',
  pitch:
    'Measure a distance on a flat object from a photo that includes a printed reference board. Every number comes with calibration checks and a sensitivity interval, or the engine withholds it.',
  repo: 'Harry0052/truemeasure',
  datasets: [
    {
      name: 'ROS-Industrial industrial_calibration, test_set_charuco (16 photographs)',
      license: 'Apache-2.0',
      url: 'https://github.com/ros-industrial/industrial_calibration/tree/c275104eef312ec5a5e07d4e228d6e9e1038f1e4/examples/data/test_set_charuco',
    },
    {
      name: 'Synthetic failure fixtures generated in this repository',
      license: 'MIT',
      url: 'https://github.com/Harry0052/truemeasure/tree/main/fixtures',
    },
  ],
  notice:
    'Research software, not advice. A shop documentation aid: not a certified metrology instrument. Results are produced by the C++ engine at build time on real photographs and looked up here.',
});

async function boot(): Promise<void> {
  let bench: RealBench;
  let gallery: Gallery;
  try {
    [bench, gallery] = await Promise.all([
      fetchJson<RealBench>('./data/real.json'),
      fetchJson<Gallery>('./data/gallery.json'),
    ]);
  } catch (error) {
    app.append(h('p', { class: 'callout', role: 'alert' }, `Could not load the demo data: ${String(error)}`));
    return;
  }
  render(bench, gallery);
}

type State = { photo: number; profile: ProfileName; a: number; b: number; attested: boolean };

function pairCell(photo: Photo, profile: ProfileName, a: number, b: number): { cell: Cell | null; truth: number } {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const row = photo.pairs.find((p) => p[0] === lo && p[1] === hi);
  return row ? { cell: row[3][profile] ?? null, truth: row[2] } : { cell: null, truth: NaN };
}

function render(bench: RealBench, gallery: Gallery): void {
  const state: State = { photo: 0, profile: 'bench', a: 0, b: 1, attested: true };
  const photos = bench.photos;
  const sum = bench.summary;
  const pick = (): Photo => photos[state.photo]!;

  const seed = (): void => {
    const p = pick();
    state.a = p.seed_pair[0];
    state.b = p.seed_pair[1];
  };
  // Start on a photo where the engine measures: the first with a seeded measured result.
  state.photo = Math.max(0, photos.findIndex((p) => p.bench.status === 'measured'));
  seed();

  // ---- Headline numbers over all photographs ----
  app.append(
    h(
      'section',
      { class: 'card', 'aria-labelledby': 'h-bench' },
      h('h2', { id: 'h-bench' }, 'Accuracy on real photographs'),
      h(
        'p',
        { class: 'sub' },
        `${photos.length} photographs of a printed ChArUco board (5 x 7 squares of 36.195 mm). Truth is the printed board geometry. The clicked points are every pair of the chessboard corners found by an independent detector, ${fmtInt(sum.bench.pairs)} pairs in all.`,
      ),
      h(
        'div',
        { class: 'stats', 'data-testid': 'summary' },
        stat('Pairs measured (real-photo gate)', `${fmtInt(sum.bench.measured)} / ${fmtInt(sum.bench.pairs)}`, 'the rest are withheld'),
        stat('Mean absolute error', `${fmtNum(sum.bench.mae_mm, 2)} mm`, `max ${fmtNum(sum.bench.max_abs_mm, 2)} mm`),
        stat('RMSE', `${fmtNum(sum.bench.rmse_mm, 2)} mm`, 'against printed geometry'),
        stat('Interval coverage', fmtPct(sum.bench.coverage, 1), `median width ${fmtNum(sum.bench.median_width_mm, 1)} mm`),
        stat('Default gate (0.35 mm)', `${fmtInt(sum.strict.measured)} / ${fmtInt(sum.strict.pairs)}`, 'withholds every real photo'),
      ),
    ),
  );

  // ---- Explorer ----
  const photoSel = h('select', { id: 'photo', 'aria-label': 'Photograph' }) as HTMLSelectElement;
  photos.forEach((p) =>
    photoSel.append(h('option', { value: p.index }, `Photo ${p.index} (${p.charuco.length} corners)`)),
  );
  const aSel = h('select', { id: 'pa', 'aria-label': 'Point A' }) as HTMLSelectElement;
  const bSel = h('select', { id: 'pb', 'aria-label': 'Point B' }) as HTMLSelectElement;
  const attest = h('input', { type: 'checkbox', id: 'attest', checked: true }) as HTMLInputElement;
  const gateRadios = (['bench', 'strict'] as const).map((name) =>
    h(
      'label',
      {},
      h('input', { type: 'radio', name: 'gate', value: name, checked: name === 'bench' }),
      name === 'bench' ? 'Real-photo gate (1.0 / 2.0 mm)' : 'Default gate (0.35 / 0.50 mm)',
    ),
  );
  const canvas = h('canvas', { id: 'photo-canvas', role: 'img', 'aria-label': 'Photograph with detected markers and selectable corners' }) as HTMLCanvasElement;
  const result = h('div', { 'data-testid': 'result', 'aria-live': 'polite' });
  const exportBox = h('div');

  app.append(
    h(
      'section',
      { class: 'card', 'aria-labelledby': 'h-measure' },
      h('h2', { id: 'h-measure' }, 'Measure two points'),
      h(
        'p',
        { class: 'sub' },
        'Pick a photograph, then click two green corner dots on it (or use the selectors). The engine ran offline on every pair; this page looks up its answer.',
      ),
      h(
        'div',
        { class: 'controls' },
        h('label', {}, 'Photograph', photoSel),
        h('label', {}, 'Point A (corner id)', aSel),
        h('label', {}, 'Point B (corner id)', bSel),
        h('div', { class: 'field' }, 'Calibration gate', h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Calibration gate' }, ...gateRadios)),
        h('label', { style: 'display:flex;align-items:center;gap:8px;grid-auto-flow:column' }, attest, 'I attest both points lie on the board plane'),
      ),
      h('div', { class: 'grid cols-2', style: 'margin-top:16px' }, h('div', { class: 'photo-wrap' }, canvas), result),
      exportBox,
    ),
  );

  // ---- 3D / 2D plan ----
  const canvas3d = h('canvas', { id: 'scene', tabindex: '0', 'aria-label': '3D view of the board plane and camera. Arrow keys pan, drag to orbit.' }) as HTMLCanvasElement;
  const plan = svg('svg', { viewBox: `0 0 ${bench.board.width_mm + 20} ${bench.board.height_mm + 20}`, role: 'img', 'aria-label': 'Top-down plan of the board with markers and the measured segment' });
  const sceneBox = h('div', { class: 'chart scene-box' }, canvas3d);
  const planBox = h('div', { class: 'chart plan-box', hidden: true }, plan as unknown as Node);
  const useWebgl = webglAvailable();
  const modeRadios = (['3d', '2d'] as const).map((m) =>
    h('label', {}, h('input', { type: 'radio', name: 'view', value: m, checked: m === (useWebgl ? '3d' : '2d') }), m === '3d' ? '3D view' : '2D plan'),
  );
  let scene: BoardScene | null = null;
  if (useWebgl) {
    try {
      scene = new BoardScene(canvas3d, bench);
    } catch {
      scene = null;
    }
  }
  app.setAttribute('data-render', scene ? 'webgl' : '2d');
  if (!scene) sceneBox.hidden = true;
  planBox.hidden = !!scene;

  app.append(
    h(
      'section',
      { class: 'card', 'aria-labelledby': 'h-3d' },
      h('h2', { id: 'h-3d' }, 'Recovered board plane and camera'),
      h(
        'p',
        { class: 'sub' },
        'The board plane (z = 0) with each printed marker shaded by the engine: green = used for the plane fit, amber = held out as the check, grey = not found in this photograph. The camera pose comes from the same marker corners with the intrinsics published with the dataset. Drag to orbit, scroll to zoom.',
      ),
      h('div', { class: 'controls' }, h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'View' }, ...modeRadios)),
      sceneBox,
      planBox,
    ),
  );

  // ---- Error chart + table ----
  const chart = svg('svg', { viewBox: '0 0 760 320', role: 'img', 'aria-label': 'Signed error against true distance for every measured pair' });
  const perPhoto = h('tbody');
  app.append(
    h(
      'section',
      { class: 'card', 'aria-labelledby': 'h-err' },
      h('h2', { id: 'h-err' }, 'Error of every measured pair'),
      h('p', { class: 'sub', id: 'err-sub' }),
      h('div', { class: 'chart' }, chart as unknown as Node),
      h(
        'ul',
        { class: 'legend' },
        h('li', {}, h('span', { class: 'swatch', style: 'background:var(--series-1)' }), 'measured pair'),
        h('li', {}, h('span', { class: 'swatch', style: 'background:var(--series-2)' }), 'selected pair'),
      ),
      h(
        'div',
        { class: 'table-scroll' },
        h(
          'table',
          { class: 'data' },
          h('caption', { class: 'sr-only' }, 'Per photograph results'),
          h('thead', {}, h('tr', {}, ...['Photo', 'Markers', 'Fit RMS (mm)', 'Check RMS (mm)', 'Pairs measured', 'MAE (mm)', 'Interval coverage'].map((t, i) => h('th', i ? { class: 'num' } : {}, t)))),
          perPhoto,
        ),
      ),
    ),
  );

  // ---- Gallery ----
  app.append(
    h(
      'section',
      { class: 'card', 'aria-labelledby': 'h-gal' },
      h('h2', { id: 'h-gal' }, 'Failure-case gallery'),
      h('p', { class: 'sub' }, 'Synthetic scenes generated by tools/generate_fixtures.py, run through the same engine. Each known-bad input withholds or rejects; none produces a number.'),
      h('p', { class: 'callout simulated' }, 'Simulated images. They test the withholding rules, not accuracy: accuracy is measured on the real photographs above.'),
      h(
        'div',
        { class: 'grid cols-3', 'data-testid': 'gallery', style: 'margin-top:12px' },
        ...gallery.cases.map((c) =>
          h(
            'figure',
            { class: 'gcase' },
            c.image ? h('img', { src: `./${c.image}`, alt: `${c.name}: ${c.category ?? c.status}`, loading: 'lazy' }) : h('div', { class: 'noimg' }, 'no image decoded'),
            h(
              'figcaption',
              {},
              h('strong', {}, c.name),
              ' ',
              h('span', { class: `pill ${c.status === 'measured' ? 'good' : c.status === 'withheld' ? 'warn' : 'bad'}` }, c.status === 'measured' ? `✓ ${c.distance_mm?.toFixed(1)} mm [${c.interval_mm?.low.toFixed(1)}, ${c.interval_mm?.high.toFixed(1)}]` : `${c.status === 'withheld' ? '!' : '✕'} ${c.category}`),
            ),
          ),
        ),
      ),
    ),
  );

  // ---- wiring ----
  const fillSelectors = (): void => {
    const p = pick();
    for (const sel of [aSel, bSel]) {
      sel.replaceChildren(...p.charuco.map((c, i) => h('option', { value: i }, `${c.id}`)));
    }
    aSel.value = String(state.a);
    bSel.value = String(state.b);
    photoSel.value = String(state.photo);
  };

  const drawPhoto = (img: HTMLImageElement): void => {
    const p = pick();
    const prof = p[state.profile];
    const w = canvas.parentElement?.clientWidth || 600;
    const scale = w / p.width;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(p.height * scale * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${p.height * scale}px`;
    const g = canvas.getContext('2d');
    if (!g) return;
    g.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    g.drawImage(img, 0, 0, p.width, p.height);
    const lw = 2 / scale;
    for (const m of p.markers) {
      g.beginPath();
      m.corners_px.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
      g.lineWidth = lw;
      g.setLineDash(prof.check_ids.includes(m.id) ? [6 / scale, 4 / scale] : []);
      g.strokeStyle = prof.check_ids.includes(m.id) ? cssVar('--series-4') : prof.fit_ids.includes(m.id) ? cssVar('--series-3') : cssVar('--series-8');
      g.stroke();
    }
    g.setLineDash([]);
    p.charuco.forEach((c, i) => {
      const sel = i === state.a || i === state.b;
      g.beginPath();
      g.arc(c.px, c.py, (sel ? 8 : 5) / scale, 0, Math.PI * 2);
      g.fillStyle = sel ? cssVar('--series-2') : cssVar('--series-3');
      g.fill();
      g.lineWidth = 1.5 / scale;
      g.strokeStyle = '#ffffff';
      g.stroke();
    });
    const A = p.charuco[state.a];
    const B = p.charuco[state.b];
    if (A && B && state.a !== state.b) {
      g.beginPath();
      g.moveTo(A.px, A.py);
      g.lineTo(B.px, B.py);
      g.lineWidth = 3 / scale;
      g.strokeStyle = cssVar('--series-2');
      g.stroke();
    }
  };

  const cache = new Map<string, HTMLImageElement>();
  const withImage = (file: string, fn: (img: HTMLImageElement) => void): void => {
    const hit = cache.get(file);
    if (hit?.complete) return fn(hit);
    const img = new Image();
    img.onload = () => {
      cache.set(file, img);
      fn(img);
    };
    img.src = `./data/${file}`;
  };

  const showResult = (): { endpoints: number[] | null; truth: number; measured: number | null } => {
    const p = pick();
    const prof = p[state.profile];
    const { cell, truth } = pairCell(p, state.profile, state.a, state.b);
    const box: Node[] = [];
    let endpoints: number[] | null = null;
    let measured: number | null = null;
    if (state.a === state.b) {
      box.push(h('p', { class: 'callout' }, 'Choose two different points.'));
    } else if (!state.attested) {
      box.push(
        h('p', {}, h('span', { class: 'pill warn', 'data-testid': 'verdict' }, '! withheld: coplanarity_not_attested')),
        h('p', {}, bench.unattested.message),
      );
    } else if (typeof cell === 'string' || cell === null) {
      const cat = cell ?? 'not_available';
      box.push(
        h('p', {}, h('span', { class: 'pill warn', 'data-testid': 'verdict' }, `! withheld: ${cat}`)),
        h('p', {}, REASONS[cat] ?? 'No dimension is reported.'),
        h('p', { class: 'muted' }, prof.fit_rms_mm !== null ? `Photo ${p.index}: fit residual ${fmtNum(prof.fit_rms_mm, 2)} mm RMS, hold-out check ${fmtNum(prof.check_rms_mm ?? 0, 2)} mm RMS, ${prof.fit_ids.length} markers fit, ${prof.check_ids.length} held out.` : ''),
      );
    } else {
      const [d, lo, hi] = cell as [number, number, number];
      measured = d;
      endpoints = cell.length >= 7 ? cell.slice(3, 7) : null;
      const err = d - truth;
      const covered = lo <= truth && truth <= hi;
      box.push(
        h(
          'div',
          { class: 'stats' },
          stat('Measured', `${fmtNum(d, 1)} mm`, `interval [${fmtNum(lo, 1)}, ${fmtNum(hi, 1)}] mm`),
          stat('Printed-board truth', `${fmtNum(truth, 2)} mm`, 'from the board geometry'),
          stat('Error', `${err >= 0 ? '+' : ''}${fmtNum(err, 2)} mm`, covered ? 'interval contains truth' : 'interval misses truth'),
        ),
        h('p', {}, h('span', { class: `pill ${covered ? 'good' : 'bad'}`, 'data-testid': 'verdict' }, covered ? '✓ measured, interval covers truth' : '✕ measured, interval misses truth')),
        h('p', { class: 'muted' }, `Calibration: fit residual ${fmtNum(prof.fit_rms_mm ?? 0, 2)} mm RMS, hold-out check ${fmtNum(prof.check_rms_mm ?? 0, 2)} mm RMS; ${prof.fit_ids.length} markers fit, ${prof.check_ids.length} held out. The interval is a sensitivity bound for ${bench.tolerances.marker_corner_px} px marker corners, ${bench.tolerances.endpoint_click_px} px clicks and ${bench.tolerances.scale_mm} mm scale, not a statistical confidence interval.`),
      );
    }
    result.replaceChildren(...box);
    exportBox.replaceChildren();
    if (prof.annotated) {
      exportBox.append(
        h(
          'details',
          {},
          h('summary', {}, `Engine annotation export for the seed pair of photo ${p.index} (farthest corners)`),
          h('img', { src: `./data/${prof.annotated}`, alt: `Annotated export of photo ${p.index}`, class: 'export', loading: 'lazy' }),
        ),
      );
    }
    return { endpoints, truth, measured };
  };

  const drawPlan = (endpoints: number[] | null): void => {
    const p = pick();
    const prof = p[state.profile];
    plan.replaceChildren();
    plan.append(svg('rect', { x: 10, y: 10, width: bench.board.width_mm, height: bench.board.height_mm, fill: cssVar('--surface-2'), stroke: cssVar('--axis') }));
    for (const m of bench.board.markers) {
      const role = prof.check_ids.includes(m.id) ? '--series-4' : prof.fit_ids.includes(m.id) ? '--series-3' : '--text-2';
      plan.append(svg('rect', { x: 10 + m.x_mm, y: 10 + m.y_mm, width: bench.board.marker_mm, height: bench.board.marker_mm, fill: cssVar(role), stroke: cssVar('--text'), 'stroke-width': 1 }));
    }
    const A = p.charuco[state.a];
    const B = p.charuco[state.b];
    if (A && B) {
      const [ax, ay, bx, by] = endpoints ?? [A.x_mm, A.y_mm, B.x_mm, B.y_mm];
      plan.append(svg('line', { x1: 10 + ax!, y1: 10 + ay!, x2: 10 + bx!, y2: 10 + by!, stroke: cssVar('--series-2'), 'stroke-width': 2.5 }));
      for (const [x, y] of [[ax!, ay!], [bx!, by!]] as const) plan.append(svg('circle', { cx: 10 + x, cy: 10 + y, r: 4, fill: cssVar('--series-2'), stroke: cssVar('--surface'), 'stroke-width': 1.5 }));
    }
  };

  const drawChart = (truth: number, measured: number | null): void => {
    const rows: { t: number; e: number }[] = [];
    for (const p of photos) for (const [, , t, cells] of p.pairs) {
      const c = cells[state.profile];
      if (Array.isArray(c)) rows.push({ t, e: c[0]! - t });
    }
    const sub = document.getElementById('err-sub');
    if (sub) sub.textContent = `${fmtInt(rows.length)} measured pairs with the ${state.profile === 'bench' ? 'real-photo' : 'default'} gate. Signed error (measured minus printed truth) against true distance; one axis, zero line in grey.`;
    chart.replaceChildren();
    if (!rows.length) {
      chart.append(svg('text', { x: 380, y: 160, 'text-anchor': 'middle', fill: cssVar('--text-2') }, 'No pair is measured with this gate: every photograph is withheld.'));
      return;
    }
    const L = 56, R = 12, T = 12, Bm = 38, W = 760, H = 320;
    const maxT = Math.ceil(Math.max(...rows.map((r) => r.t)) / 50) * 50;
    const maxE = Math.max(1.5, Math.ceil(Math.max(...rows.map((r) => Math.abs(r.e))) * 2) / 2);
    const x = (v: number): number => L + (v / maxT) * (W - L - R);
    const y = (v: number): number => T + (1 - (v + maxE) / (2 * maxE)) * (H - T - Bm);
    const grid = cssVar('--grid'), axis = cssVar('--axis'), txt = cssVar('--text-2');
    for (let e = -maxE; e <= maxE + 1e-9; e += 0.5) {
      chart.append(svg('line', { x1: L, x2: W - R, y1: y(e), y2: y(e), stroke: e === 0 ? axis : grid, 'stroke-width': e === 0 ? 1.5 : 1 }));
      chart.append(svg('text', { x: L - 6, y: y(e) + 4, 'text-anchor': 'end', fill: txt, 'font-size': 11 }, fmtNum(e, 1)));
    }
    for (let t = 0; t <= maxT; t += 50) chart.append(svg('text', { x: x(t), y: H - 20, 'text-anchor': 'middle', fill: txt, 'font-size': 11 }, String(t)));
    chart.append(svg('text', { x: (L + W - R) / 2, y: H - 4, 'text-anchor': 'middle', fill: txt, 'font-size': 12 }, 'true distance (mm)'));
    chart.append(svg('text', { x: 14, y: H / 2, 'text-anchor': 'middle', fill: txt, 'font-size': 12, transform: `rotate(-90 14 ${H / 2})` }, 'error (mm)'));
    for (const r of rows) chart.append(svg('circle', { cx: x(r.t), cy: y(r.e), r: 2.2, fill: cssVar('--series-1'), 'fill-opacity': 0.45 }));
    if (measured !== null) chart.append(svg('circle', { cx: x(truth), cy: y(measured - truth), r: 6, fill: cssVar('--series-2'), stroke: cssVar('--surface'), 'stroke-width': 2 }));
  };

  const fillTable = (): void => {
    perPhoto.replaceChildren(
      ...photos.map((p) => {
        let n = 0, ok = 0, sa = 0, cov = 0;
        for (const [, , t, cells] of p.pairs) {
          n++;
          const c = cells[state.profile];
          if (Array.isArray(c)) { ok++; sa += Math.abs(c[0]! - t); if (c[1]! <= t && t <= c[2]!) cov++; }
        }
        const prof = p[state.profile];
        const cat = prof.status === 'measured' ? '' : ` (${prof.category})`;
        return h('tr', {},
          h('td', {}, `${p.index}${cat}`),
          h('td', { class: 'num' }, `${prof.fit_ids.length + prof.check_ids.length || p.markers.length}`),
          h('td', { class: 'num' }, prof.fit_rms_mm === null ? '—' : fmtNum(prof.fit_rms_mm, 2)),
          h('td', { class: 'num' }, prof.check_rms_mm === null ? '—' : fmtNum(prof.check_rms_mm, 2)),
          h('td', { class: 'num' }, `${ok} / ${n}`),
          h('td', { class: 'num' }, ok ? fmtNum(sa / ok, 2) : '—'),
          h('td', { class: 'num' }, ok ? fmtPct(cov / ok, 1) : '—'),
        );
      }),
    );
  };

  const refresh = (): void => {
    fillSelectors();
    const info = showResult();
    withImage(pick().file, drawPhoto);
    drawPlan(info.endpoints);
    drawChart(info.truth, info.measured);
    fillTable();
    scene?.update({ photo: pick(), profile: state.profile, a: state.a, b: state.b, endpoints: info.endpoints });
  };

  photoSel.addEventListener('change', () => {
    state.photo = Number(photoSel.value);
    seed();
    refresh();
  });
  aSel.addEventListener('change', () => { state.a = Number(aSel.value); refresh(); });
  bSel.addEventListener('change', () => { state.b = Number(bSel.value); refresh(); });
  attest.addEventListener('change', () => { state.attested = attest.checked; refresh(); });
  document.querySelectorAll<HTMLInputElement>('input[name="gate"]').forEach((el) =>
    el.addEventListener('change', () => { if (el.checked) { state.profile = el.value as ProfileName; refresh(); } }),
  );
  document.querySelectorAll<HTMLInputElement>('input[name="view"]').forEach((el) =>
    el.addEventListener('change', () => {
      if (!el.checked) return;
      const three = el.value === '3d' && !!scene;
      sceneBox.hidden = !three;
      planBox.hidden = three;
    }),
  );
  let toggle = false;
  canvas.addEventListener('click', (event) => {
    const p = pick();
    const rect = canvas.getBoundingClientRect();
    const sx = p.width / rect.width;
    const px = (event.clientX - rect.left) * sx;
    const py = (event.clientY - rect.top) * sx;
    let best = -1, bd = Infinity;
    p.charuco.forEach((c, i) => {
      const d = Math.hypot(c.px - px, c.py - py);
      if (d < bd) { bd = d; best = i; }
    });
    if (best < 0 || bd > 40 * sx) return;
    if (toggle) state.b = best; else state.a = best;
    toggle = !toggle;
    refresh();
  });
  window.addEventListener('themechange', refresh);
  window.addEventListener('resize', () => withImage(pick().file, drawPhoto));
  refresh();
  document.body.dataset.ready = 'true';
}

function stat(label: string, value: string, note?: string): HTMLElement {
  return h('div', { class: 'stat' }, h('div', { class: 'label' }, label), h('div', { class: 'value' }, value), note ? h('div', { class: 'note' }, note) : null);
}

void boot();
