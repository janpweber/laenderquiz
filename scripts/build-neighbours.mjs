// Erzeugt src/neighbours.generated.json: Ländercode → Codes der Nachbarländer (nur Landgrenzen),
// im Uhrzeigersinn ab 12 Uhr, vom Schwerpunkt des Landes zur Mitte der gemeinsamen Grenze.
// Quelle: Feld „borders“ aus world-countries (ODbL 1.0). Aufruf: npm run build:neighbours
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { geoArea, geoAzimuthalEqualArea, geoCentroid } from 'd3-geo';
import { feature } from 'topojson-client';
import { ukrainianCrimea } from '../src/crimea.js';

const require = createRequire(import.meta.url);
const world = require('world-countries/countries.json');
const topology = ukrainianCrimea(require('world-atlas/countries-50m.json'));
const quiz = JSON.parse(readFileSync(new URL('../src/countries.generated.json', import.meta.url), 'utf8'));

// Keine Grenze im Kerngebiet: Spanien–Marokko nur über Ceuta und Melilla, Indien–Sri Lanka nur über Sandbänke
const SKIP = new Set(['ESP|MAR', 'MAR|ESP', 'IND|LKA', 'LKA|IND']);

const shapes = new Map(feature(topology, topology.objects.countries).features.map((f) => [String(f.id), f]));
const shapeOf = (code) => shapes.get(quiz.find((c) => c.code === code).id);
const polygons = (f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates);
// Größte Teilfläche, damit Überseegebiete den Schwerpunkt nicht verschieben
const mainland = (f) =>
  polygons(f)
    .map((coordinates) => ({ type: 'Polygon', coordinates }))
    .sort((a, b) => geoArea(b) - geoArea(a))[0];

// Winkel in Grad: 0 = Norden, 90 = Osten
function angle(from, to) {
  const center = geoCentroid(mainland(shapeOf(from)));
  const points = (f) => polygons(f).flat(2);
  const own = new Set(points(shapeOf(from)).map(String));
  const shared = points(shapeOf(to)).filter((p) => own.has(String(p)));
  const goal = shared.length ? geoCentroid({ type: 'MultiPoint', coordinates: shared }) : geoCentroid(mainland(shapeOf(to)));
  const [x, y] = geoAzimuthalEqualArea().rotate([-center[0], -center[1]]).translate([0, 0])(goal);
  return ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360;
}

const codes = new Set(quiz.map((c) => c.code));
const result = {};
for (const code of [...codes].sort()) {
  const borders = world.find((c) => c.cca3 === code)?.borders ?? [];
  const list = borders.filter((b) => codes.has(b) && !SKIP.has(`${code}|${b}`));
  // Wer 12 Uhr am nächsten liegt (auch knapp links davon, z. B. Dänemark über Deutschland), beginnt
  const byAngle = list.map((b) => ({ b, deg: angle(code, b) })).sort((a, b) => a.deg - b.deg);
  const off = (deg) => Math.min(deg, 360 - deg);
  const first = byAngle.reduce((best, n, i) => (off(n.deg) < off(byAngle[best].deg) ? i : best), 0);
  const ordered = [...byAngle.slice(first), ...byAngle.slice(0, first)].map((n) => n.b);
  if (ordered.length) result[code] = ordered;
}
writeFileSync(new URL('../src/neighbours.generated.json', import.meta.url), JSON.stringify(result) + '\n');
console.log(`${Object.keys(result).length} Länder mit Nachbarn`);
