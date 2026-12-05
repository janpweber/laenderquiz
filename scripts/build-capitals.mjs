// Erzeugt die Daten für den Modus „Hauptstädte“: je Land die Hauptstadt(e),
// die größten Städte und ein paar freie Punkte im Umriss, alles schon in den
// Koordinaten des Umriss-Bildes (0 bis 1000, siehe build-countries).
//
// Quelle: Natural Earth „Populated Places“ 10m (Public Domain), Datei
// ne_10m_populated_places.geojson aus
// https://github.com/nvkelso/natural-earth-vector/tree/master/geojson
//
// Ausführen mit: npm run build:capitals -- <Pfad zu ne_10m_populated_places.geojson>
import { readFileSync, writeFileSync } from 'node:fs';
import { geoAzimuthalEqualArea } from 'd3-geo';

const file = process.argv[2];
if (!file) {
  console.error('Pfad zu ne_10m_populated_places.geojson fehlt');
  process.exit(1);
}
const places = JSON.parse(readFileSync(file, 'utf8')).features.map((f) => ({ ...f.properties, lonlat: f.geometry.coordinates }));
const countries = JSON.parse(readFileSync(new URL('../src/countries.generated.json', import.meta.url), 'utf8'));

// Hauptstädte, wo Natural Earth mehrere oder keine nennt. Bei mehreren zählt jede
// als richtig; in der Auflösung erklärt der Text, welche Rolle welche Stadt hat.
// Namen wie in Natural Earth (Feld NAME).
const CAPITALS = {
  BOL: ['Sucre', 'La Paz'],
  ZAF: ['Pretoria', 'Cape Town', 'Bloemfontein'],
  SWZ: ['Mbabane', 'Lobamba'],
  BEN: ['Porto-Novo', 'Cotonou'],
  CIV: ['Yamoussoukro', 'Abidjan'],
  NLD: ['Amsterdam', 'The Hague'],
  MYS: ['Kuala Lumpur', 'Putrajaya'],
  LKA: ['Sri Jayawardenepura Kotte', 'Colombo'],
  ISR: ['Jerusalem'],
  PHL: ['Manila'],
  JPN: ['Tokyo'],
  CHL: ['Santiago'],
  MAR: ['Rabat'],
  NGA: ['Abuja'],
  MMR: ['Naypyidaw'],
  TZA: ['Dodoma'],
};
const INFO = {
  BOL: 'Bolivien hat zwei Hauptstädte: Sucre (laut Verfassung) und La Paz (Regierungssitz). Beide zählen als richtig.',
  ZAF: 'Südafrika hat drei Hauptstädte: Pretoria (Regierung), Kapstadt (Parlament) und Bloemfontein (oberstes Gericht). Alle zählen als richtig.',
  SWZ: 'Eswatini hat zwei Hauptstädte: Mbabane (Regierung) und Lobamba (Königshaus und Parlament). Beide zählen als richtig.',
  BEN: 'Benin hat zwei Hauptstädte: Porto-Novo (laut Verfassung) und Cotonou (Regierungssitz). Beide zählen als richtig.',
  CIV: 'Die Elfenbeinküste hat zwei Hauptstädte: Yamoussoukro (offiziell) und Abidjan (Sitz der meisten Ministerien). Beide zählen als richtig.',
  NLD: 'Die Niederlande haben zwei: Amsterdam ist laut Verfassung die Hauptstadt, Den Haag der Regierungssitz. Beide zählen als richtig.',
  MYS: 'Malaysia hat zwei: Kuala Lumpur ist die Hauptstadt, Putrajaya der Regierungssitz. Beide zählen als richtig.',
  LKA: 'Sri Lanka hat zwei: Sri Jayewardenepura Kotte ist die offizielle Hauptstadt (Parlament), Colombo die größte Stadt mit den meisten Ministerien. Beide zählen als richtig.',
  ISR: 'Israel betrachtet Jerusalem als Hauptstadt. International ist das umstritten, die meisten Botschaften sind in Tel Aviv.',
  NRU: 'Nauru hat keine offizielle Hauptstadt. Regierung und Parlament sitzen in Yaren.',
};
// In Natural Earth fehlt Nauru ganz
const EXTRA = { NRU: [{ NAME: 'Yaren', NAME_DE: 'Yaren', lonlat: [166.9209, -0.5477], POP_MAX: 1100 }] };
// Gebräuchlichere deutsche Namen als in Natural Earth
const NAME_DE = {
  'Tel Aviv-Yafo': 'Tel Aviv',
  'Baguio City': 'Baguio',
  'Kyōto': 'Kyoto',
  'Nur-Sultan': 'Astana',
  'South Tarawa': 'Tarawa',
  Ulaanbaatar: 'Ulan-Bator',
  Aşgabat: 'Aschgabat',
  Kuwait: 'Kuwait-Stadt',
  'Saint John’s': 'St. John’s',
};

// Name in der Landessprache, lateinisch geschrieben, nur wo er vom deutschen
// abweicht. Erscheint nach der Auflösung klein unter dem Namen.
const ORIG = {
  Kairo: 'Al-Qahira', Algier: 'Al-Jaza’ir', Jerewan: 'Yerevan', 'Addis Abeba': 'Addis Ababa', Brüssel: 'Bruxelles / Brussel',
  Peking: 'Beijing', Kopenhagen: 'København', Dschibuti: 'Djibouti', Tiflis: 'Tbilisi', Athen: 'Athína',
  'Guatemala-Stadt': 'Ciudad de Guatemala', 'Neu-Delhi': 'New Delhi', Bagdad: 'Baghdad', Teheran: 'Tehran', Rom: 'Roma',
  Tokio: 'Tōkyō', Sanaa: 'Sana’a', Bischkek: 'Bishkek', Havanna: 'La Habana', 'Kuwait-Stadt': 'Madinat al-Kuwait',
  Beirut: 'Bayrut', Tripolis: 'Tarabulus', Luxemburg: 'Lëtzebuerg', 'Mexiko-Stadt': 'Ciudad de México', 'Ulan-Bator': 'Ulaanbaatar',
  Pjöngjang: 'Pyongyang', Maskat: 'Masqat', 'Panama-Stadt': 'Ciudad de Panamá', Warschau: 'Warszawa', Lissabon: 'Lisboa',
  Bukarest: 'București', Moskau: 'Moskva', Riad: 'Ar-Riyad', Belgrad: 'Beograd', Singapur: 'Singapore',
  Mogadischu: 'Muqdisho', Khartum: 'Al-Khartum', Damaskus: 'Dimashq', Duschanbe: 'Dushanbe', Prag: 'Praha',
  Aschgabat: 'Aşgabat', Kiew: 'Kyjiw', Taschkent: 'Toshkent', Nikosia: 'Lefkosía', Kapstadt: 'Cape Town / Kaapstad',
  Hanoi: 'Hà Nội', Sofia: 'Sofija', 'Abu Dhabi': 'Abu Zabi', Manama: 'Al-Manama', Doha: 'Ad-Dawha',
  Naypyidaw: 'Nay Pyi Taw', Vientiane: 'Viangchan', Bangkok: 'Krung Thep', Astana: 'Astana',
};

// Einfacher Punkt-im-Umriss-Test auf dem SVG-Pfad (nur M, L, Z), gerade-ungerade-Regel
function rings(path) {
  return path
    .split('M')
    .filter(Boolean)
    .map((ring) => ring.replace(/Z/g, '').split('L').map((p) => p.split(',').map(Number)));
}
function inside([x, y], polys) {
  let hit = false;
  for (const ring of polys) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
  }
  return hit;
}
// Großzügig: auch knapp neben der Küste (vereinfachter Umriss) gilt als drin
const nearInside = (p, polys, r = 14) =>
  [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].some(([dx, dy]) => inside([p[0] + dx, p[1] + dy], polys));

const round = (v) => Math.round(v);
const SKIP = new Set(['Scientific station', 'Meteorological Station', 'Historic place']);
const out = {};
const report = [];

for (const c of countries) {
  const [s, tx, ty] = c.frame;
  const projection = geoAzimuthalEqualArea().rotate([-c.center[0], -c.center[1]]).scale(s).translate([tx, ty]);
  const polys = rings(c.path);
  const own = [...places.filter((p) => p.ADM0_A3 === c.code && !SKIP.has(p.FEATURECLA)), ...(EXTRA[c.code] ?? [])];
  const city = (p) => {
    const name = NAME_DE[p.NAME_DE] ?? p.NAME_DE ?? p.NAME;
    const [x, y] = projection(p.lonlat).map(round);
    return { name, ...(ORIG[name] && ORIG[name] !== name ? { orig: ORIG[name] } : {}), x, y };
  };

  const capitalNames = CAPITALS[c.code] ?? (EXTRA[c.code] ? EXTRA[c.code].map((p) => p.NAME) : null);
  const capitalPlaces = capitalNames
    ? capitalNames.map((n) => own.find((p) => p.NAME === n) ?? report.push(`${c.code}: ${n} nicht gefunden`))
    : own.filter((p) => p.FEATURECLA === 'Admin-0 capital');
  if (capitalPlaces.length !== (capitalNames?.length ?? 1)) report.push(`${c.code}: ${capitalPlaces.length} Hauptstädte`);
  const capitals = capitalPlaces.filter((p) => typeof p === 'object').map(city);
  const capitalSet = new Set(capitalPlaces.map((p) => p?.NAME));

  // Größte Städte im gezeigten Umriss (ohne Überseegebiete wie Alaska), ohne die Hauptstädte
  const seen = new Set(capitals.map((x) => x.name));
  const cities = own
    .filter((p) => !capitalSet.has(p.NAME))
    .sort((a, b) => b.POP_MAX - a.POP_MAX)
    .map(city)
    .filter((x) => !seen.has(x.name) && seen.add(x.name) && nearInside([x.x, x.y], polys))
    .slice(0, 20);

  // Freie Punkte im Umriss als Ersatz, falls zu wenige Städte weit genug auseinanderliegen
  const spots = [];
  for (let y = 50; y <= 950; y += 50)
    for (let x = 50; x <= 950; x += 50) if (inside([x, y], polys)) spots.push([x, y]);
  // Höchstens 40, gleichmäßig verteilt, damit die Datei klein bleibt
  const step = Math.ceil(spots.length / 40);
  const fewSpots = spots.filter((_, i) => i % step === 0);

  // Liegt eine Hauptstadt außerhalb des gezeigten Umrisses (z. B. Nassau auf den Bahamas),
  // gibt es dort nur die Namensfrage
  const outside = capitals.some((cap) => !nearInside([cap.x, cap.y], polys, 30));
  if (outside && !c.tiny) report.push(`${c.code}: Hauptstadt außerhalb des Umrisses, nur Namensfrage`);
  out[c.code] = { capitals, cities, spots: fewSpots, ...(outside ? { nameOnly: true } : {}), ...(INFO[c.code] ? { info: INFO[c.code] } : {}) };
}

writeFileSync(new URL('../src/capitals.generated.json', import.meta.url), JSON.stringify(out));
console.log(`${Object.keys(out).length} Länder geschrieben`);
if (report.length) console.log(report.join('\n'));
