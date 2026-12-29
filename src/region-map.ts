// Karte für „Region“ und „Nachbarländer“: ganze Region, einzelne Länder eingefärbt und beschriftet.
// Schrift, Ringe und Linien behalten beim Zoomen ihre Größe auf dem Bildschirm.
import { geoArea, geoAzimuthalEqualArea, geoCentroid, geoPath } from 'd3-geo';
import type { Feature, Polygon } from 'geojson';
import { ease, enableGestures, fitAspect, interpolateViewBox, loadWorld, setView, type ViewBox } from './context-map';
import type { Country } from './game';
import { svgEl } from './ui';

// open: noch zu benennen, out: gehört nicht zur Runde
export type MapState = 'out' | 'open' | 'done' | 'missed' | 'target' | 'wrong' | 'center';

export interface RegionMap {
  svg: SVGSVGElement;
  // Zustand je Ländercode (sonst „out“) und welche Länder beschriftet sind
  paint(states: Map<string, MapState>, labels: string[]): void;
  // Ausschnitt: ganze Region
  overview(animate?: boolean): void;
  // Kurz die Region zeigen, dann zum Land fahren
  flyTo(code: string): void;
  // Heranfahren, bis alle genannten Länder zu sehen sind
  include(codes: string[]): void;
  // Größe eines Landes in Bildschirm-Pixeln bei ganzer Region
  overviewSize(code: string): number;
  onTap?: (code: string) => void;
}

interface Item {
  country: Country;
  path?: SVGPathElement;
  // Rahmen und Mitte des Hauptgebiets in Karten-Koordinaten
  box: ViewBox;
  at: [number, number];
}

const W = 1000;
const HOLD_MS = 550;
const FLY_MS = 750;
// Unter dieser Größe (Pixel) bekommt ein Land einen Ring, in den man auch tippen kann
const RING_BELOW = 14;
const RING_R = 11;
// So weit daneben (Pixel) zählt ein Tipp noch für ein kleines Land
const TAP_SLOP = 24;
// Teile, die Natural Earth getrennt führt, völkerrechtlich aber zum Land gehören
const PART_OF: Record<string, string> = { Somaliland: '706', 'N. Cyprus': '196' };

// Größte Teilfläche: Überseegebiete (z. B. Französisch-Guayana) sollen den Ausschnitt nicht verschieben
export function mainland(f: Feature): Polygon {
  const g = f.geometry;
  if (g.type === 'Polygon') return g;
  if (g.type !== 'MultiPolygon') throw new Error('Keine Fläche');
  return g.coordinates
    .map((coordinates): Polygon => ({ type: 'Polygon', coordinates }))
    .reduce((a, b) => (geoArea(b) > geoArea(a) ? b : a));
}

const union = (boxes: ViewBox[]): ViewBox => {
  const x = Math.min(...boxes.map((b) => b[0]));
  const y = Math.min(...boxes.map((b) => b[1]));
  return [x, y, Math.max(...boxes.map((b) => b[0] + b[2])) - x, Math.max(...boxes.map((b) => b[1] + b[3])) - y];
};
// Rahmen vergrößern, mit Mindestbreite
export function pad([x, y, w, h]: ViewBox, factor: number, min: number): ViewBox {
  const nw = Math.max(w * factor, min);
  const nh = Math.max(h * factor, min);
  return [x - (nw - w) / 2, y - (nh - h) / 2, nw, nh];
}
// Von einem Rahmen nur den Teil nehmen, der in einem anderen liegt
export function clip([x, y, w, h]: ViewBox, [cx, cy, cw, ch]: ViewBox): ViewBox | undefined {
  const x1 = Math.max(x, cx);
  const y1 = Math.max(y, cy);
  const x2 = Math.min(x + w, cx + cw);
  const y2 = Math.min(y + h, cy + ch);
  return x2 > x1 && y2 > y1 ? [x1, y1, x2 - x1, y2 - y1] : undefined;
}

// countries: alle Länder des Quiz. fit: Länder, die den Ausschnitt bestimmen.
// around: bei Nachbarländern das Land in der Mitte.
export async function regionMap(countries: Country[], fit: Country[], opts: { around?: Country; rings?: boolean } = {}): Promise<RegionMap> {
  const features = await loadWorld();
  const { around } = opts;
  const byId = new Map(countries.map((c) => [c.id, c]));
  // Manche Kennungen gibt es doppelt (Australien: auch die Ashmore- und Cartierinseln). Es zählt die größte Fläche.
  const featureOf = new Map<string, Feature>();
  for (const f of features) {
    const known = featureOf.get(String(f.id));
    if (!known || geoArea(f) > geoArea(known)) featureOf.set(String(f.id), f);
  }
  // Russland reicht bis zum Pazifik, der Ausschnitt richtet sich nach den übrigen Ländern
  const base = fit.length > 1 && !around ? fit.filter((c) => c.code !== 'RUS') : fit;
  const centers = base.map((c) => c.center as [number, number]);
  const [lon, lat] = around ? centerOf(around) : geoCentroid({ type: 'MultiPoint', coordinates: centers });
  function centerOf(c: Country): [number, number] {
    const f = featureOf.get(c.id ?? '');
    return f ? geoCentroid(mainland(f)) : (c.center as [number, number]);
  }

  const projection = geoAzimuthalEqualArea().rotate([-lon, -lat]).clipAngle(140).scale(1000).translate([0, 0]);
  const path = geoPath(projection);
  const boxOf = (c: Country): ViewBox => {
    const f = featureOf.get(c.id ?? '');
    if (!f) {
      const [x, y] = projection(c.center as [number, number]) ?? [0, 0];
      return [x, y, 0, 0];
    }
    const [[x0, y0], [x1, y1]] = path.bounds(mainland(f));
    return [x0, y0, x1 - x0, y1 - y0];
  };
  let region: ViewBox;
  if (around) {
    const own = boxOf(around);
    const size = Math.max(own[2], own[3], (1000 * Math.PI) / 180);
    const limit = pad(own, 1, 0).map((v, i) => (i < 2 ? v - size * 0.55 : v + size * 1.1)) as unknown as ViewBox;
    region = union([own, ...fit.map((c) => clip(boxOf(c), limit)).filter((b): b is ViewBox => !!b)]);
  } else region = union(base.map(boxOf));
  // Auf 1000 Einheiten Breite bringen, mit etwas Rand
  region = pad(region, 1.08, 0);
  const k = W / region[2];
  projection.scale(1000 * k).translate([-region[0] * k, -region[1] * k]);
  region = [0, 0, W, region[3] * k];
  const degree = projection.scale() * (Math.PI / 180);

  const svg = svgEl('svg', { class: 'region-map', viewBox: region.join(' '), preserveAspectRatio: 'xMidYMid slice', role: 'img' }) as SVGSVGElement;
  svg.setAttribute('aria-label', 'Karte der Region');
  const land = svgEl('g', {});
  const rings = svgEl('g', {});
  const texts = svgEl('g', {});
  svg.append(land, rings, texts);

  const items = new Map<string, Item>();
  const extra: { path: SVGPathElement; code: string }[] = [];
  for (const f of features) {
    const d = path(f);
    if (!d) continue;
    const node = svgEl('path', { d, class: 'out' });
    land.append(node);
    const c = byId.get(String(f.id));
    const owner = byId.get(PART_OF[(f.properties as { name?: string } | null)?.name ?? ''] ?? '');
    if (c && featureOf.get(c.id!) === f) {
      node.dataset.code = c.code;
      items.set(c.code, { country: c, path: node, box: boxOf(c), at: path.centroid(mainland(f)) });
    } else if (c ?? owner) {
      const { code } = (c ?? owner)!;
      node.dataset.code = code;
      extra.push({ path: node, code });
    }
  }
  // Fehlt in der groben Weltkarte (Tuvalu): nur Ring
  for (const c of fit)
    if (!items.has(c.code)) {
      const box = boxOf(c);
      items.set(c.code, { country: c, box, at: [box[0], box[1]] });
    }

  let states = new Map<string, MapState>();
  let labels: string[] = [];
  const stateOf = (code: string): MapState => states.get(code) ?? 'out';
  const width = () => svg.clientWidth || 360;
  const aspect = () => (svg.clientWidth && svg.clientHeight ? svg.clientWidth / svg.clientHeight : 1.1);
  const view = () => svg.getAttribute('viewBox')!.split(' ').map(Number) as ViewBox;
  // Karten-Einheiten pro Bildschirm-Pixel
  const unit = () => view()[2] / width();
  const sizeAt = (item: Item, u: number) => Math.max(item.box[2], item.box[3]) / u;

  // Ringe und Namen passend zum aktuellen Ausschnitt
  function decorate() {
    const u = unit();
    const v = view();
    rings.replaceChildren();
    texts.replaceChildren();
    for (const [code, item] of items) {
      const state = stateOf(code);
      if (state === 'out' || sizeAt(item, u) >= RING_BELOW) continue;
      if (!opts.rings && state !== 'target' && state !== 'wrong' && state !== 'center') continue;
      const ring = svgEl('circle', { cx: item.at[0], cy: item.at[1], r: RING_R * u, class: `ring ${state}` });
      ring.dataset.code = code;
      rings.append(ring);
    }
    const important = (code: string) => stateOf(code) === 'target' || stateOf(code) === 'wrong' || stateOf(code) === 'center';
    const placed: ViewBox[] = [];
    for (const code of [...labels].sort((a, b) => Number(important(b)) - Number(important(a)))) {
      const item = items.get(code);
      if (!item) continue;
      const big = important(code);
      const px = big ? 14 : 11;
      const w = item.country.name.length * px * 0.6 * u;
      const h = px * u;
      let [x, y] = item.at;
      const narrow = item.box[2] < w * 0.9;
      // Namen kleiner Länder erst zeigen, wenn man nah genug dran ist
      if (!big && item.box[2] < w / 1.8) continue;
      if (big && narrow) y = item.box[1] - (sizeAt(item, u) < RING_BELOW ? RING_R * u : 0) - h * 0.7;
      if (big) {
        x = Math.min(v[0] + v[2] - w / 2 - 6 * u, Math.max(v[0] + w / 2 + 6 * u, x));
        y = Math.min(v[1] + v[3] - h, Math.max(v[1] + h, y));
      }
      let box: ViewBox = [x - w / 2, y - h / 2, w, h];
      if (big && placed.some((p) => clip(p, box))) {
        y = item.box[1] + item.box[3] + h * 1.2;
        box = [x - w / 2, y - h / 2, w, h];
      }
      if (!big && placed.some((p) => clip(p, box))) continue;
      placed.push(box);
      texts.append(
        svgEl('text', { x, y: y + h * 0.35, 'font-size': h, 'stroke-width': (big ? 4 : 2.5) * u, class: big ? 'big' : '' }, item.country.name),
      );
    }
  }
  svg.addEventListener('viewchange', decorate);

  let flight = 0;
  let hold: ReturnType<typeof setTimeout> | undefined;
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function go(to: ViewBox, ms = FLY_MS) {
    const id = ++flight;
    clearTimeout(hold);
    const from = view();
    const goal = fitAspect(to, aspect());
    if (!ms || calm()) return setView(svg, goal);
    delete svg.dataset.touched;
    let start: number | undefined;
    const step = (now: number) => {
      if (id !== flight || svg.dataset.touched) return; // neue Fahrt oder eigene Geste
      start ??= now;
      const t = Math.min(1, (now - start) / ms);
      setView(svg, interpolateViewBox(from, goal, ease(t)));
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  const full = () => fitAspect(region, aspect());
  // Land mit Umgebung; nie weiter weg als die ganze Region
  const closeUp = (box: ViewBox): ViewBox => {
    const near = fitAspect(pad(box, 2.8, degree * 5), aspect());
    return near[2] >= full()[2] * 0.85 ? full() : near;
  };

  const map: RegionMap = {
    svg,
    paint(next, names) {
      states = next;
      labels = names;
      const top: SVGPathElement[] = [];
      for (const [code, item] of items) {
        if (!item.path) continue;
        const state = stateOf(code);
        item.path.setAttribute('class', state);
        if (state === 'target' || state === 'wrong') top.push(item.path);
      }
      for (const e of extra) e.path.setAttribute('class', stateOf(e.code));
      land.append(...top); // Umrandung liegt über den Nachbarn
      decorate();
    },
    overview(animate = true) {
      go(region, animate ? FLY_MS : 0);
    },
    flyTo(code) {
      const item = items.get(code);
      if (!item) return;
      const goal = closeUp(item.box);
      if (calm()) return go(goal, 0);
      const id = ++flight;
      delete svg.dataset.touched;
      setView(svg, full());
      hold = setTimeout(() => {
        if (id === flight && !svg.dataset.touched) go(goal);
      }, HOLD_MS);
    },
    include(codes) {
      const v = view();
      const boxes = codes.map((c) => items.get(c)?.box).filter((b): b is ViewBox => !!b);
      const inside = (b: ViewBox) => b[0] >= v[0] && b[1] >= v[1] && b[0] + b[2] <= v[0] + v[2] && b[1] + b[3] <= v[1] + v[3];
      if (boxes.every((b) => inside(b) || (clip(b, v)?.[2] ?? 0) * (clip(b, v)?.[3] ?? 0) > b[2] * b[3] * 0.6)) return;
      const all = fitAspect(pad(union(boxes), 1.25, degree * 5), aspect());
      // Weit entfernte Länder (falscher Name vom anderen Ende der Welt) nicht mehr ins Bild holen
      if (all[2] <= full()[2] * 2) go(all);
    },
    overviewSize(code) {
      const item = items.get(code);
      return item ? sizeAt(item, full()[2] / width()) : 0;
    },
  };

  enableGestures(svg, {
    minWidth: Math.min(W, degree * 2.5),
    onTap: (x, y) => {
      if (!map.onTap) return;
      const code = (document.elementFromPoint(x, y) as SVGElement | null)?.dataset?.code;
      if (code && stateOf(code) === 'open') return map.onTap(code);
      // Knapp neben einem kleinen Land
      const ctm = svg.getScreenCTM();
      if (!ctm) return;
      const p = new DOMPoint(x, y).matrixTransform(ctm.inverse());
      const u = unit();
      let best: { code: string; d: number } | undefined;
      for (const [c, item] of items) {
        if (stateOf(c) !== 'open' || sizeAt(item, u) > 40) continue;
        const d = Math.hypot(item.at[0] - p.x, item.at[1] - p.y) / u;
        if (d <= TAP_SLOP && (!best || d < best.d)) best = { code: c, d };
      }
      if (best) map.onTap(best.code);
    },
  });
  return map;
}
