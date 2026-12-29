// Lernspiele „Region“ und „Nachbarländer“: Einstellungen, Spiel, Ergebnis und Üben
import allCountries from './countries.generated.json';
import neighbourTable from './neighbours.generated.json';
import { shuffle, type Country } from './game';
import {
  MAP_CONTINENTS,
  NEIGHBOUR_SETTINGS_KEY,
  REGION_SETTINGS_KEY,
  SUBREGION_NAMES,
  answerMap,
  centers,
  createMapRound,
  currentCountry,
  isRepeat,
  mapFinished,
  mapOptions,
  neighboursOf,
  normalizeNeighbours,
  normalizeRegion,
  randomCenter,
  regionCountries,
  regionName,
  subregions,
  type MapMode,
  type MapRound,
  type NeighbourSettings,
  type NeighbourTable,
  type RegionSettings,
} from './landkarte';
import { MAP_KEY, loadHistory, mistakes, recentCountries, recordAnswer } from './practice';
import { browserStore, submitResult } from './record';
import { regionMap, type MapState, type RegionMap } from './region-map';
import { loadSettings } from './settings';
import { formatTime, startQuestionClock } from './timer';
import { card, chips, el } from './ui';

const countries = allCountries as Country[];
const table = neighbourTable as NeighbourTable;
const byCode = new Map(countries.map((c) => [c.code, c]));
const app = document.querySelector<HTMLElement>('#app')!;
const plural = (n: number) => `${n} ${n === 1 ? 'Land' : 'Länder'}`;
// Unter dieser Größe (Pixel) fährt die Karte auch bei Nachbarländern heran
const SMALL_NEIGHBOUR = 45;

// Wohin „Zurück“ und „Zum Start“ führen, setzt main.ts
let nav = { back: () => {}, start: () => {} };
export function initLandkarte(n: typeof nav): void {
  nav = n;
}

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ohne Speicher gelten die Einstellungen nur bis zum Neuladen
  }
}
let region: RegionSettings = normalizeRegion(loadSettings(REGION_SETTINGS_KEY), countries);
let neighbours: NeighbourSettings = normalizeNeighbours(loadSettings(NEIGHBOUR_SETTINGS_KEY), countries, table);

const MODES: { label: string; value: MapMode }[] = [
  { label: 'Name wählen', value: 'name' },
  { label: 'Land antippen', value: 'tippen' },
];
const DIFFICULTIES = [
  { label: 'Normal', value: 'normal' as const },
  { label: 'Schwer', value: 'schwer' as const },
];
const modeLabel = (m: MapMode) => MODES.find((x) => x.value === m)!.label;
const regionSummary = (s: RegionSettings) => `${plural(regionCountries(countries, s).length)} · ${regionName(s)} · ${modeLabel(s.mode)}`;

// ---------------------------------------------------------------------------
// Einstellungen
// ---------------------------------------------------------------------------
export function showRegionSettings() {
  const update = (patch: Partial<RegionSettings>) => {
    region = normalizeRegion({ ...region, ...patch }, countries);
    save(REGION_SETTINGS_KEY, region);
    showRegionSettings();
  };
  const subs = subregions(countries, region.continent, region.difficulty);
  app.replaceChildren(
    el('section', { className: 'screen settings' }, [
      el('p', { className: 'kicker' }, ['Region']),
      el('h1', {}, ['Einstellungen']),
      el('h2', {}, ['Spielart']),
      chips(MODES, (v) => region.mode === v, (mode) => update({ mode })),
      el('h2', {}, ['Kontinent']),
      chips(
        MAP_CONTINENTS.map((c) => ({ label: c, value: c })),
        (v) => region.continent === v,
        (continent) => update({ continent, sub: null }),
      ),
      ...(subs.length
        ? [
            el('h2', {}, ['Teilregion']),
            chips<string | null>(
              [{ label: `Ganz ${region.continent}`, value: null }, ...subs.map((s) => ({ label: SUBREGION_NAMES[s], value: s }))],
              (v) => region.sub === v,
              (sub) => update({ sub }),
            ),
          ]
        : []),
      el('h2', {}, ['Schwierigkeit']),
      chips(DIFFICULTIES, (v) => region.difficulty === v, (difficulty) => update({ difficulty })),
      el('p', { className: 'hint' }, ['„Schwer“ enthält auch winzige Staaten wie Monaco oder Tuvalu.']),
      card('Los geht’s', 'play', () => void startRegion(region), 'primary', regionSummary(region)),
      el('button', { className: 'text-button', onclick: nav.back }, ['Zurück']),
    ]),
  );
}

export function showNeighbourSettings() {
  const update = (patch: Partial<NeighbourSettings>) => {
    neighbours = normalizeNeighbours({ ...neighbours, ...patch }, countries, table);
    save(NEIGHBOUR_SETTINGS_KEY, neighbours);
    showNeighbourSettings();
  };
  const options = centers(countries, table, neighbours.difficulty);
  const select = el(
    'select',
    { className: 'country-select', ariaLabel: 'Land auswählen' },
    options.map((c) => el('option', { value: c.code, selected: c.code === neighbours.country }, [c.name])),
  );
  select.onchange = () => update({ country: select.value });
  const chosen = neighbours.country ? byCode.get(neighbours.country) : undefined;
  app.replaceChildren(
    el('section', { className: 'screen settings' }, [
      el('p', { className: 'kicker' }, ['Nachbarländer']),
      el('h1', {}, ['Einstellungen']),
      el('h2', {}, ['Land in der Mitte']),
      chips(
        [
          { label: 'Zufall', value: false },
          { label: 'Selbst wählen', value: true },
        ],
        (v) => v === !!chosen,
        (own) => update({ country: own ? (neighbours.country ?? 'DEU') : null }),
      ),
      ...(chosen ? [select] : []),
      el('h2', {}, ['Schwierigkeit']),
      chips(DIFFICULTIES, (v) => neighbours.difficulty === v, (difficulty) => update({ difficulty })),
      el('p', { className: 'hint' }, ['Winzige Nachbarn wie Liechtenstein zählen nur bei „Schwer“ mit. Es gelten nur Landgrenzen.']),
      card(
        'Los geht’s',
        'play',
        () => void startNeighbours(),
        'primary',
        chosen ? `Nachbarn von ${chosen.name}` : 'Zufälliges Land, dann das nächste',
      ),
      el('button', { className: 'text-button', onclick: nav.back }, ['Zurück']),
    ]),
  );
}

// ---------------------------------------------------------------------------
// Runde starten
// ---------------------------------------------------------------------------
interface Session {
  kind: 'region' | 'nachbarn' | 'ueben';
  mode: MapMode;
  title: string;
  // Länder, aus denen die falschen Namen kommen
  pool: Country[];
  center?: Country;
  // Karte zum Land; beim Üben wechselt sie mit dem Kontinent
  mapFor(country: Country): RegionMap;
  // Länder, die auf dieser Karte zur Auswahl stehen (hellgrau)
  onMap(country: Country): Country[];
  again(): void;
}

// Ohne Netz (Weltkarte noch nicht im Cache) melden statt nichts zu tun
async function withMap(run: () => Promise<void>) {
  const screen = app.firstElementChild;
  try {
    await run();
  } catch {
    if (app.firstElementChild !== screen) return;
    app.querySelector('.load-error')?.remove();
    screen?.append(
      el('p', { className: 'load-error', role: 'alert' }, ['Die Karte konnte nicht geladen werden. Prüfe die Verbindung und versuche es nochmal.']),
    );
  }
}

function startRegion(s: RegionSettings) {
  return withMap(async () => {
    const list = regionCountries(countries, s);
    const map = await regionMap(countries, list, { rings: s.mode === 'tippen' });
    showQuestion(
      {
        kind: 'region',
        mode: s.mode,
        title: regionName(s),
        pool: countries.filter((c) => s.difficulty === 'schwer' || !c.tiny),
        mapFor: () => map,
        onMap: () => list,
        again: () => void startRegion(s),
      },
      createMapRound(list, Math.random),
    );
  });
}

// Zufällige Länder dieser Sitzung, damit nicht gleich wieder dasselbe kommt
const seen: string[] = [];
function startNeighbours() {
  return withMap(async () => {
    const s = neighbours;
    const center = s.country ? byCode.get(s.country)! : randomCenter(countries, table, s.difficulty, seen);
    seen.push(center.code);
    const list = neighboursOf(center.code, countries, table, s.difficulty);
    const map = await regionMap(countries, list, { around: center });
    showQuestion(
      {
        kind: 'nachbarn',
        mode: 'name',
        title: `Nachbarn von ${center.name}`,
        pool: countries.filter((c) => s.difficulty === 'schwer' || !c.tiny),
        center,
        mapFor: () => map,
        onMap: () => list,
        again: () => void startNeighbours(),
      },
      createMapRound(list),
    );
  });
}

export function startMapPractice(label: string, selected: Country[]) {
  return withMap(async () => {
    if (!selected.length) return;
    const maps = new Map<string, RegionMap>();
    const onContinent = (c: Country) => countries.filter((x) => x.continent === c.continent);
    // Nach Kontinent sortiert, damit die Karte nicht ständig springt
    const order = MAP_CONTINENTS.flatMap((k) => shuffle(selected.filter((c) => c.continent === k), Math.random));
    for (const c of order)
      if (!maps.has(c.continent!)) maps.set(c.continent!, await regionMap(countries, onContinent(c).filter((x) => !x.tiny || x.code === c.code)));
    showQuestion(
      {
        kind: 'ueben',
        mode: 'name',
        title: label,
        pool: countries,
        mapFor: (c) => maps.get(c.continent!)!,
        onMap: onContinent,
        again: () => void startMapPractice(label, selected),
      },
      createMapRound(order),
    );
  });
}

// ---------------------------------------------------------------------------
// Frage
// ---------------------------------------------------------------------------
function showQuestion(session: Session, round: MapRound) {
  const target = currentCountry(round);
  if (!target) return showResult(session, round);
  const { mode, center } = session;
  const map = session.mapFor(target);
  const clock = startQuestionClock(() => performance.now());
  const repeat = isRepeat(round);
  let answered = false;

  const states = new Map<string, MapState>(session.onMap(target).map((c) => [c.code, 'open']));
  round.done.forEach((c) => states.set(c, 'done'));
  if (center) states.set(center.code, 'center');
  if (mode === 'name') states.set(target.code, 'target');
  const names = [...round.done, ...(center ? [center.code] : [])];

  const feedback = el('p', { className: 'feedback', ariaLive: 'polite' });
  if (mode === 'tippen') feedback.append(el('small', { className: 'tap-hint' }, ['Ein Tipp zählt sofort. Mit zwei Fingern zoomen.']));
  const next = card('Weiter', 'arrow', () => {}, 'primary next');
  const wait = (hidden: boolean) => {
    // Beim Antippen Platz freihalten, sonst ändert die Karte nach dem Tipp ihre Größe
    if (mode === 'tippen') next.style.visibility = hidden ? 'hidden' : '';
    else next.hidden = hidden;
  };
  wait(true);
  const options = mode === 'name' ? mapOptions(target, session.pool, [...round.done, ...(center ? [center.code] : [])]) : [];
  const buttons = options.map((o, i) => card(o.name, 'ABCD'[i], () => choose(o.code), 'option'));

  function choose(code: string) {
    if (answered) return;
    answered = true;
    map.onTap = undefined;
    const result = answerMap(round, code, clock.elapsed());
    if (result.first) recordAnswer(browserStore(), target!.code, result.correct, MAP_KEY);
    const after = new Map(states);
    if (!result.correct && !(center && code === center.code)) after.set(code, 'wrong');
    after.set(target!.code, 'target');
    map.paint(after, [...names, target!.code, ...(result.correct ? [] : [code])]);
    if (!result.correct) map.include([target!.code, code]);
    else if (mode === 'tippen') map.include([target!.code]);
    buttons.forEach((b, i) => {
      b.disabled = true;
      if (options[i].code === target!.code) b.classList.add('correct');
      else if (options[i].code === code) b.classList.add('wrong');
    });
    feedback.className = `feedback ${result.correct ? 'good' : 'bad'}`;
    feedback.textContent = result.correct
      ? 'Richtig!'
      : mode === 'tippen'
        ? `Leider falsch. Das ist ${byCode.get(code)!.name}.`
        : `Leider falsch. Das ist ${target!.name}.`;
    if (!result.correct) feedback.append(el('small', {}, [`${mode === 'tippen' ? `${target!.name} ist rot. ` : ''}Kommt am Ende nochmal dran.`]));
    const finished = mapFinished(result.round);
    next.querySelector('.label')!.textContent = finished ? 'Zum Ergebnis' : 'Weiter';
    next.onclick = () => showQuestion(session, result.round);
    wait(false);
    if (finished) abort.hidden = true;
    next.focus({ preventScroll: true });
  }

  const abort = el('button', { className: 'text-button abort', onclick: nav.start }, ['Quiz abbrechen']);
  const what = center ? 'Nachbar' : 'Land';
  const progress = repeat ? `Wiederholung · noch ${round.queue.length}` : `${what} ${round.tried.length + 1} von ${round.countries.length}`;
  app.replaceChildren(
    el('section', { className: `screen game landkarte ${mode === 'tippen' ? 'tap' : 'pick'}` }, [
      ...(session.kind === 'ueben' ? [el('p', { className: 'badge' }, [`Üben · ${session.title}`])] : []),
      el('header', { className: 'status' }, [el('span', {}, [progress]), el('span', {}, [`${round.score} richtig`])]),
      ...(center ? [el('p', { className: 'country-title' }, [session.title])] : []),
      ...(mode === 'tippen' ? [el('p', { className: 'ask' }, ['Tippe auf ', el('b', {}, [target.name])])] : []),
      el('div', { className: 'stage' }, [map.svg]),
      ...(mode === 'name' ? [el('div', { className: 'options' }, buttons)] : []),
      feedback,
      next,
      abort,
    ]),
  );
  window.scrollTo(0, 0);
  map.paint(states, names);
  if (mode === 'tippen') {
    map.onTap = choose;
    map.overview(round.tried.length > 0);
  } else if (center && map.overviewSize(target.code) >= SMALL_NEIGHBOUR) map.overview(round.tried.length > 0);
  else map.flyTo(target.code);
}

// ---------------------------------------------------------------------------
// Ergebnis
// ---------------------------------------------------------------------------
const mapMistakes = () => mistakes(loadHistory(browserStore(), MAP_KEY)).map((c) => byCode.get(c)).filter((c): c is Country => !!c);

function showResult(session: Session, round: MapRound) {
  const total = round.countries.length;
  const perfect = round.score === total;
  const open = mapMistakes();
  const { kind } = session;
  let record: HTMLElement[] = [];
  if (kind === 'region') {
    const key = ['landkarte', session.mode, region.sub ?? region.continent, region.difficulty].join('|');
    const update = submitResult(browserStore(), key, { score: round.score, total, ms: round.totalMs });
    const text = (r: { score: number; total: number; ms: number }) => `${r.score} von ${r.total} · ${formatTime(r.ms)}`;
    record = [
      update.isNew
        ? el('p', { className: 'record new' }, [
            el('span', {}, [update.previous ? 'Neuer Rekord!' : 'Dein erster Rekord']),
            update.previous ? `Bisher: ${text(update.previous)}` : text(update.best),
          ])
        : el('p', { className: 'record' }, [el('span', {}, ['Dein Rekord']), text(update.best)]),
    ];
  }
  // Die gefüllte Karte: rot beim ersten Mal gewusst, dunkel erst später
  const map = kind === 'ueben' ? undefined : session.mapFor(round.countries[0]);
  const random = kind === 'nachbarn' && !neighbours.country;
  app.replaceChildren(
    el('section', { className: 'screen result landkarte' }, [
      el('p', { className: 'kicker' }, [kind === 'ueben' ? `Landkarte üben · ${session.title}` : session.title]),
      el('h1', {}, ['Geschafft!']),
      el('p', { className: 'score' }, [`${round.score} von ${total}`]),
      el('p', { className: 'lead' }, [perfect ? 'Perfekt, alles beim ersten Mal richtig!' : 'beim ersten Versuch richtig']),
      ...(map ? [el('div', { className: 'stage' }, [map.svg])] : []),
      ...(map && !perfect ? [el('p', { className: 'hint' }, ['Dunkel: erst im zweiten Anlauf gewusst'])] : []),
      ...record,
      random
        ? card('Nächstes Land', 'arrow', session.again, 'primary')
        : card('Nochmal', 'again', session.again, 'primary', session.title),
      ...(kind === 'region' ? [card('Andere Region', 'settings', showRegionSettings, 'secondary')] : []),
      ...(kind === 'nachbarn' ? [card('Land selbst wählen', 'settings', showNeighbourSettings, 'secondary')] : []),
      ...(open.length
        ? [card('Meine Landkarten-Fehler üben', 'again', () => void startMapPractice('Meine Fehler', open), 'secondary', plural(open.length))]
        : []),
      card('Zum Start', 'arrow', nav.start, 'secondary'),
    ]),
  );
  window.scrollTo(0, 0);
  if (map) {
    map.onTap = undefined;
    const states = new Map<string, MapState>(
      round.countries.map((c) => [c.code, round.missed.includes(c.code) ? 'missed' : 'done']),
    );
    if (session.center) states.set(session.center.code, 'center');
    map.paint(states, [...states.keys()]);
    map.overview(false);
  }
}

// ---------------------------------------------------------------------------
// Üben (Abschnitt auf der Üben-Seite)
// ---------------------------------------------------------------------------
export const openMapMistakes = () => mapMistakes().length;

export function mapPracticeCards(): HTMLElement[] {
  const history = loadHistory(browserStore(), MAP_KEY);
  if (!history.length) return [];
  const recent = recentCountries(history, 20).map((c) => byCode.get(c)).filter((c): c is Country => !!c);
  const option = (label: string, list: Country[]) => {
    const c = card(label, 'pin', () => void startMapPractice(label, list), 'secondary', list.length ? plural(list.length) : 'Gerade keine offenen Fehler');
    c.disabled = !list.length;
    return c;
  };
  return [el('h2', { className: 'practice-heading' }, ['Landkarte']), option('Meine Landkarten-Fehler', mapMistakes()), option('Letzte 20 auf der Karte', recent)];
}
