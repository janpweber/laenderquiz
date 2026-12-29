// Erzeugt die Daten für das Lernspiel „Große Städte“: Deutschlandkarte mit
// Bundesländern, alle Städte ab 100.000 Einwohnern und die Landeshauptstädte.
//
// Quellen:
// - Grenzen: Natural Earth 10m (Public Domain), ne_10m_admin_1_states_provinces.geojson aus
//   https://github.com/nvkelso/natural-earth-vector/tree/master/geojson
// - Lage der Städte: GeoNames (CC BY 4.0) über das npm-Paket „all-the-cities“
// - Einwohner: siehe Tabelle unten
//
// Ausführen mit: npm run build:staedte -- <Pfad zur geojson> <Pfad zum Paketordner all-the-cities>
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { geoConicConformal, geoPath } from 'd3-geo';

const [geoFile, citiesDir] = process.argv.slice(2);
if (!geoFile || !citiesDir) {
  console.error('Aufruf: build-staedte.mjs <ne_10m_admin_1_states_provinces.geojson> <Ordner von all-the-cities>');
  process.exit(1);
}
const states = JSON.parse(readFileSync(geoFile, 'utf8')).features.filter((f) => f.properties.adm0_a3 === 'DEU');
const places = createRequire(import.meta.url)(resolve(citiesDir)).filter((c) => c.country === 'DE' && c.featureCode !== 'PPLX');

// Stand 31.12.2025, Fortschreibung auf Basis des Zensus 2022 (Statistisches Bundesamt)
const POPULATION = `Berlin|BE|3700577
Hamburg|HH|1869473
München|BY|1505036
Köln|NW|1025523
Frankfurt am Main|HE|760656
Düsseldorf|NW|619444
Leipzig|SN|615932
Stuttgart|BW|609365
Dortmund|NW|600880
Bremen|HB|588413
Essen|NW|573618
Dresden|SN|562764
Nürnberg|BY|531159
Hannover|NI|522803
Duisburg|NW|500810
Bochum|NW|358880
Wuppertal|NW|357243
Bielefeld|NW|331419
Bonn|NW|323587
Mannheim|BW|319536
Karlsruhe|BW|309247
Münster|NW|306368
Augsburg|BY|301786
Wiesbaden|HE|288584
Mönchengladbach|NW|267176
Gelsenkirchen|NW|266199
Aachen|NW|263703
Braunschweig|NI|252811
Kiel|SH|251842
Chemnitz|SN|247252
Magdeburg|ST|244494
Freiburg im Breisgau|BW|238299
Krefeld|NW|230738
Halle (Saale)|ST|226186
Mainz|RP|223888
Erfurt|TH|217159
Lübeck|SH|217061
Oberhausen|NW|213178
Rostock|MV|204929
Kassel|HE|196799
Hagen|NW|189983
Potsdam|BB|185137
Saarbrücken|SL|182859
Hamm|NW|179108
Ludwigshafen am Rhein|RP|177355
Oldenburg|NI|177055
Mülheim an der Ruhr|NW|171674
Leverkusen|NW|168299
Darmstadt|HE|168253
Osnabrück|NI|166257
Solingen|NW|164621
Herne|NW|156266
Heidelberg|BW|156092
Paderborn|NW|155906
Neuss|NW|153767
Regensburg|BY|151517
Ingolstadt|BY|140799
Pforzheim|BW|134422
Würzburg|BY|133753
Offenbach am Main|HE|133195
Heilbronn|BW|132516
Fürth|BY|131344
Göttingen|NI|130521
Ulm|BW|130288
Wolfsburg|NI|129813
Reutlingen|BW|119040
Bremerhaven|HB|118502
Bottrop|NW|118482
Erlangen|BY|116450
Recklinghausen|NW|114851
Remscheid|NW|113333
Koblenz|RP|113020
Bergisch Gladbach|NW|111174
Jena|TH|109353
Trier|RP|105054
Salzgitter|NI|104433
Siegen|NW|102450
Moers|NW|101298
Kaiserslautern|RP|100247`.split('\n').map((l) => {
  const [name, state, population] = l.split('|');
  return { name, state, population: Number(population) };
}).sort((a, b) => b.population - a.population);
// Einzige Landeshauptstadt unter 100.000 (Stand 31.12.2024)
const SCHWERIN = 98308;

// Nummer im GeoNames-Feld adminCode, Landeshauptstadt und grobe Lage (für passende falsche Namen)
const STATES = {
  'Baden-Württemberg': ['BW', '01', 'Stuttgart', 'Süd'],
  Bayern: ['BY', '02', 'München', 'Süd'],
  Bremen: ['HB', '03', null, 'Nord'],
  Hamburg: ['HH', '04', null, 'Nord'],
  Hessen: ['HE', '05', 'Wiesbaden', 'West'],
  Niedersachsen: ['NI', '06', 'Hannover', 'Nord'],
  'Nordrhein-Westfalen': ['NW', '07', 'Düsseldorf', 'West'],
  'Rheinland-Pfalz': ['RP', '08', 'Mainz', 'West'],
  Saarland: ['SL', '09', 'Saarbrücken', 'West'],
  'Schleswig-Holstein': ['SH', '10', 'Kiel', 'Nord'],
  Brandenburg: ['BB', '11', 'Potsdam', 'Ost'],
  'Mecklenburg-Vorpommern': ['MV', '12', 'Schwerin', 'Nord'],
  Sachsen: ['SN', '13', 'Dresden', 'Ost'],
  'Sachsen-Anhalt': ['ST', '14', 'Magdeburg', 'Ost'],
  Thüringen: ['TH', '15', 'Erfurt', 'Ost'],
  Berlin: ['BE', '16', null, 'Ost'],
};
const adminOf = Object.fromEntries(Object.values(STATES).map(([code, admin]) => [code, admin]));

// GeoNames-Schreibweise, wo sie abweicht
const GEONAMES = { München: 'Munich', 'Freiburg im Breisgau': 'Freiburg', 'Mülheim an der Ruhr': 'Mülheim', 'Offenbach am Main': 'Offenbach' };
const german = {
  ...Object.fromEntries(Object.entries(GEONAMES).map(([a, b]) => [b, a])),
  'Hanau am Main': 'Hanau',
  'Marburg an der Lahn': 'Marburg',
  Meissen: 'Meißen',
  'Neu Isenburg': 'Neu-Isenburg',
  Dessau: 'Dessau-Roßlau',
  'Eisleben Lutherstadt': 'Eisleben',
};
// Ortsteile, die GeoNames als Stadt führt
const DISTRICTS = new Set(['Halle Neustadt']);

function locate(name, admin) {
  const hits = places.filter((p) => p.adminCode === admin && p.name === (GEONAMES[name] ?? name));
  if (!hits.length) throw new Error(`${name} fehlt in GeoNames`);
  return hits.sort((a, b) => b.population - a.population)[0].loc.coordinates;
}

const conic = () => geoConicConformal().parallels([48.67, 53.67]);
const WIDTH = 760;
const HEIGHT = 1000;
const germany = conic().rotate([-10.5, 0]).fitExtent([[20, 20], [WIDTH - 20, HEIGHT - 20]], { type: 'FeatureCollection', features: states });
const round = Math.round;

// Pfad auf ganze Zahlen runden und doppelte Punkte weglassen. Gemeinsame Grenzen
// bleiben dabei deckungsgleich, weil benachbarte Länder dieselben Stützpunkte haben.
function compactPath(feature, projection) {
  return geoPath(projection)(feature)
    .split('M')
    .filter(Boolean)
    .map((ring) => {
      const pts = ring.replace('Z', '').split('L').map((p) => p.split(',').map((v) => round(Number(v))).join(','));
      const kept = pts.filter((p, i) => p !== pts[i - 1]);
      if (kept.length > 1 && kept[0] === kept[kept.length - 1]) kept.pop();
      return kept.length >= 3 ? `M${kept.join('L')}Z` : '';
    })
    .join('');
}

function inside([x, y], path) {
  let hit = false;
  for (const ring of path.split('M').filter(Boolean)) {
    const pts = ring.replace('Z', '').split('L').map((p) => p.split(',').map(Number));
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
  }
  return hit;
}

const nameOf = Object.fromEntries(Object.entries(STATES).map(([name, [code]]) => [code, name]));
const capitalOf = Object.fromEntries(Object.values(STATES).filter(([, , c]) => c).map(([code, , c]) => [code, c]));
const cities = POPULATION.map((c) => {
  const [x, y] = germany(locate(c.name, adminOf[c.state])).map(round);
  return { name: c.name, state: nameOf[c.state], population: c.population, x, y, ...(capitalOf[c.state] === c.name ? { capital: true } : {}) };
});

const laender = [];
const report = [];
for (const [name, [code, admin, capital, area]] of Object.entries(STATES)) {
  if (!capital) continue;
  const feature = states.find((f) => f.properties.name === name);
  const lons = feature.geometry.coordinates.flat(Infinity).filter((_, i) => i % 2 === 0);
  const mid = (Math.min(...lons) + Math.max(...lons)) / 2;
  const projection = conic().rotate([-mid, 0]).fitExtent([[40, 40], [960, 960]], feature);
  const path = compactPath(feature, projection);
  const point = (n, lonlat) => {
    const [x, y] = projection(lonlat).map(round);
    return { name: n, x, y };
  };
  const seen = new Set([capital]);
  const list = places
    .filter((p) => p.adminCode === admin && !DISTRICTS.has(p.name))
    .sort((a, b) => b.population - a.population)
    .map((p) => point((german[p.name] ?? p.name).replace(/^Sankt /, 'St. '), p.loc.coordinates))
    .filter((p) => !seen.has(p.name) && seen.add(p.name))
    .slice(0, 20);
  const spots = [];
  for (let y = 100; y <= 900; y += 50) for (let x = 100 + (y % 100); x <= 900; x += 100) if (inside([x, y], path)) spots.push([x, y]);
  const cap = point(capital, locate(capital, admin));
  laender.push({ code: `DE-${code}`, name, area, path, population: POPULATION.find((c) => c.name === capital)?.population ?? SCHWERIN, data: { capitals: [cap], cities: list, spots } });
  report.push(`${name}: ${capital} | ${list.map((c) => c.name).join(', ')}`);
}

const out = {
  width: WIDTH,
  height: HEIGHT,
  states: Object.keys(STATES).map((name) => compactPath(states.find((f) => f.properties.name === name), germany)),
  cities,
  laender,
};
writeFileSync(new URL('../src/staedte.generated.json', import.meta.url), JSON.stringify(out));
console.log(`${cities.length} Städte, ${laender.length} Flächenländer, ${Math.round(JSON.stringify(out).length / 1024)} KB`);
console.log(report.join('\n'));
