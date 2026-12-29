// Oberfläche des Lernspiels „Große Städte“: Einstellungen, Spiel, Üben und Lernen in
// Fünferpäckchen. Die Landeshauptstädte nutzen die Fragenansicht des Modus „Hauptstädte“
// (Lage und Name, siehe main.ts) und werden über connectStaedte() angebunden.
import germanySvg from './germany.svg?raw';
import { shuffle, type Country } from './game';
import { createCapitalRound, createCapitalRoundFrom, type CapitalRound, type CapitalTable, type City } from './capitals';
import { loadHistory, mistakes, recentCountries, recordAnswer } from './practice';
import { browserStore, submitResult, type RecordEntry } from './record';
import { startQuestionClock } from './timer';
import { card, chips, el, svgEl } from './ui';
import {
  STUFEN,
  STUFEN_NAME,
  abgefragt,
  alsLaender,
  beantworte,
  ladeGewusst,
  ladeSettings,
  landTabelle,
  merkeGewusst,
  neueAbfrage,
  neueStadtRunde,
  paeckchen,
  speichereSettings,
  staedteDerStufe,
  stadtFrage,
  stadtInfo,
  uebungsRunde,
  type Abfrage,
  type StaedteDaten,
  type Stadt,
  type StadtFrage,
  type StadtRunde,
  type StadtSettings,
} from './staedte';

export const STADT_KEY = 'laenderquiz:verlauf-staedte';
export const LAND_KEY = 'laenderquiz:verlauf-landeshauptstaedte';

// Angaben für die Fragen- und Ergebnisansicht der Landeshauptstädte
export interface LandSpiel {
  recordKey: string;
  summary: string;
  again(): void;
  practice(label: string, countries: Country[]): void;
  mistakes(): Country[];
  // Abfrage beim Lernen: eigener Kopf und eigene Fortsetzung statt Runde mit Ergebnis
  learn?: { status: [string, string]; next(correct: boolean): void; leave(): void };
}

interface Anbindung {
  app: HTMLElement;
  showStart(): void;
  showLernspiele(): void;
  alertBox(text: string): void;
  playLand(round: CapitalRound, land: LandSpiel, practice?: { label: string; countries: Country[] }): void;
}
let ui: Anbindung;
export function connectStaedte(a: Anbindung) {
  ui = a;
}

// ---------------------------------------------------------------------------
// Daten (erst laden, wenn jemand das Lernspiel öffnet)
// ---------------------------------------------------------------------------

let daten: StaedteDaten;
let laender: Country[] = [];
let landTable: CapitalTable = {};
let loading: Promise<void> | undefined;
async function ready(): Promise<boolean> {
  loading ??= import('./staedte.generated.json').then((m) => {
    daten = (m.default ?? m) as unknown as StaedteDaten;
    laender = alsLaender(daten.laender);
    landTable = landTabelle(daten.laender);
  });
  try {
    await loading;
    return true;
  } catch {
    loading = undefined; // beim nächsten Tipp neu versuchen
    ui.alertBox('Die Städte konnten nicht geladen werden. Prüfe die Verbindung und versuche es nochmal.');
    return false;
  }
}

const verlauf = (key: string) => loadHistory(browserStore(), key);
const toStaedte = (names: string[]) => names.map((n) => daten.cities.find((c) => c.name === n)).filter((c): c is Stadt => !!c);
const toLaender = (codes: string[]) => codes.map((c) => laender.find((l) => l.code === c)).filter((l): l is Country => !!l);
const stadtFehler = () => toStaedte(mistakes(verlauf(STADT_KEY)));
const landFehler = () => toLaender(mistakes(verlauf(LAND_KEY)));

const anzahl = (n: number, land = false) => (land ? `${n} ${n === 1 ? 'Land' : 'Länder'}` : `${n} ${n === 1 ? 'Stadt' : 'Städte'}`);

// ---------------------------------------------------------------------------
// Einstieg: Stufe, Rundenlänge, dann Lernen, Spielen oder Üben
// ---------------------------------------------------------------------------

const poolSize = (s: StadtSettings) => (s.stufe === 'land' ? laender.length : staedteDerStufe(daten.cities, s.stufe).length);
const rounds = (s: StadtSettings) => (s.length === 'alle' ? poolSize(s) : Math.min(s.length, poolSize(s)));
const summaryText = (s: StadtSettings) => `${anzahl(rounds(s), s.stufe === 'land')} · ${STUFEN_NAME[s.stufe]}`;

const stufenHinweis = (s: StadtSettings) =>
  s.stufe === 'land'
    ? 'Die 13 Flächenländer. Berlin, Hamburg und Bremen sind selbst Bundesländer.'
    : s.stufe === 'alle'
      ? `Alle ${daten.cities.length} Städte ab 100.000 Einwohnern.`
      : `Die ${s.stufe} größten Städte nach Einwohnern.`;

export async function showStaedte() {
  if (!(await ready())) return;
  const s = ladeSettings(browserStore());
  const land = s.stufe === 'land';
  const update = (patch: Partial<StadtSettings>) => {
    speichereSettings(browserStore(), { ...s, ...patch });
    void showStaedte();
  };
  const size = poolSize(s);
  const lengths = ([10, 20] as const).filter((n) => n < size);
  const open = land ? landFehler().length : stadtFehler().length;
  const practice = card(
    'Meine Fehler üben',
    'again',
    () => (land ? startLandUebung('Meine Fehler', landFehler()) : startStadtUebung('Meine Fehler', stadtFehler())),
    'secondary',
    open ? anzahl(open, land) : 'Gerade keine offenen Fehler',
  );
  practice.disabled = open === 0;
  ui.app.replaceChildren(
    el('section', { className: 'screen settings lernspiele' }, [
      el('p', { className: 'kicker' }, ['Große Städte']),
      el('h1', {}, ['Deutschland']),
      el('h2', {}, ['Stufe']),
      chips(STUFEN.map((v) => ({ label: STUFEN_NAME[v], value: v })), (v) => s.stufe === v, (stufe) => update({ stufe })),
      el('p', { className: 'hint' }, [stufenHinweis(s)]),
      el('h2', {}, ['Rundenlänge']),
      chips<StadtSettings['length']>(
        [...lengths.map((n) => ({ label: String(n), value: n })), { label: `Alle ${size}`, value: 'alle' as const }],
        (v) => (v === 'alle' ? s.length === 'alle' || s.length >= size : s.length === v),
        (length) => update({ length }),
      ),
      el('h2', {}, ['Los geht’s']),
      card('Lernen', 'book', () => showPaeckchen(s), 'primary', land ? 'Fünf Länder ansehen, dann abfragen' : 'Fünf Städte ansehen, dann abfragen'),
      card('Freies Spiel', 'play', () => startSpiel(s), 'secondary', summaryText(s)),
      practice,
      el('button', { className: 'text-button', onclick: ui.showLernspiele }, ['Zurück']),
    ]),
  );
}

function startSpiel(s: StadtSettings) {
  if (s.stufe === 'land') ui.playLand(createCapitalRound(laender, landTable, { length: rounds(s) }), landSpiel(s));
  else showRunde(neueStadtRunde(daten.cities, s), { settings: s });
}

function landSpiel(s: StadtSettings): LandSpiel {
  return {
    recordKey: `staedte|land|${rounds(s)}`,
    summary: summaryText(s),
    again: () => startSpiel(s),
    practice: startLandUebung,
    mistakes: landFehler,
  };
}

function startLandUebung(label: string, countries: Country[]) {
  if (countries.length === 0) return;
  ui.playLand(createCapitalRoundFrom(countries, laender, landTable), landSpiel({ stufe: 'land', length: 'alle' }), { label, countries });
}

function startStadtUebung(label: string, staedte: Stadt[]) {
  if (staedte.length === 0) return;
  showRunde(uebungsRunde(staedte, daten.cities), { practice: { label, staedte } });
}

// ---------------------------------------------------------------------------
// Üben-Seite: Abschnitt „Große Städte“, sobald etwas gespielt wurde
// ---------------------------------------------------------------------------

export const stadtFehlerZahl = () => mistakes(verlauf(STADT_KEY)).length + mistakes(verlauf(LAND_KEY)).length;

export function stadtUebungen(): HTMLElement[] {
  const staedte = verlauf(STADT_KEY);
  const land = verlauf(LAND_KEY);
  const option = (label: string, n: number, isLand: boolean, start: () => void) => {
    const c = card(label, 'pin', () => void ready().then((ok) => ok && start()), 'secondary', n ? anzahl(n, isLand) : 'Gerade keine offenen Fehler');
    c.disabled = n === 0;
    return c;
  };
  return [
    ...(staedte.length || land.length ? [el('h2', { className: 'practice-heading' }, ['Große Städte'])] : []),
    ...(staedte.length
      ? [
          option('Meine Städte-Fehler', mistakes(staedte).length, false, () => startStadtUebung('Meine Städte-Fehler', stadtFehler())),
          option('Letzte 20 Städte', recentCountries(staedte, 20).length, false, () =>
            startStadtUebung('Letzte 20 Städte', toStaedte(recentCountries(verlauf(STADT_KEY), 20))),
          ),
        ]
      : []),
    ...(land.length
      ? [option('Meine Landeshauptstadt-Fehler', mistakes(land).length, true, () => startLandUebung('Meine Fehler', landFehler()))]
      : []),
  ];
}

// ---------------------------------------------------------------------------
// Deutschlandkarte
// ---------------------------------------------------------------------------

function deutschlandkarte(big: boolean) {
  const svg = svgEl('svg', {
    class: `outline deutschland${big ? ' big' : ''}`,
    viewBox: `0 0 ${daten.width} ${daten.height}`,
    role: 'img',
    'aria-label': 'Deutschlandkarte mit Bundesländern',
  });
  const layer = svgEl('g', { class: 'markers' });
  svg.append(...daten.states.map((d) => svgEl('path', { class: 'state', d })), layer);
  return { svg, layer };
}

type Marke = 'richtig' | 'falsch' | 'andere' | 'gesucht';
interface Eintrag {
  stadt: Stadt;
  marke: Marke;
  label?: boolean;
}

const at = (s: City, className: string) => svgEl('g', { class: `pt ${className}`, transform: `translate(${s.x} ${s.y})` });

function marke({ stadt, marke }: Eintrag): SVGGElement {
  if (marke === 'gesucht') {
    const g = at(stadt, 'gesucht');
    g.append(svgEl('circle', { class: 'puls', r: 60 }), svgEl('circle', { r: 28 }));
    return g;
  }
  if (marke === 'andere') {
    const g = at(stadt, 'other');
    g.append(svgEl('circle', { r: 24 }));
    return g;
  }
  const g = at(stadt, marke === 'richtig' ? 'capital' : 'wrong');
  g.append(
    svgEl('circle', { r: marke === 'richtig' ? 40 : 34 }),
    svgEl('path', { d: marke === 'richtig' ? 'M-17 0 l12 13 l22 -25' : 'M-13 -13 l26 26 M13 -13 l-26 26' }),
  );
  return g;
}

// Name neben, über oder unter der Marke, wo er am wenigsten verdeckt und im Bild bleibt
type Box = [number, number, number, number];
function beschriften(entries: Eintrag[], size: number): SVGTextElement[] {
  const overlap = (a: Box, b: Box) =>
    Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const taken: Box[] = entries.map(({ stadt: { x, y } }) => [x - 42, y - 42, x + 42, y + 42]);
  return entries
    .filter((e) => e.label)
    .map(({ stadt: { name, x, y }, marke }) => {
      const w = name.length * size * 0.62;
      const h = size / 2;
      const gap = 52;
      // Über und unter der Marke darf der Name seitlich ins Bild rücken
      const cx = Math.max(w / 2, Math.min(daten.width - w / 2, x));
      const options = [
        { x: x + gap, y, anchor: 'start', box: [x + gap, y - h, x + gap + w, y + h] as Box },
        { x: x - gap, y, anchor: 'end', box: [x - gap - w, y - h, x - gap, y + h] as Box },
        { x: cx, y: y - gap - h, anchor: 'middle', box: [cx - w / 2, y - gap - 2 * h, cx + w / 2, y - gap] as Box },
        { x: cx, y: y + gap + h, anchor: 'middle', box: [cx - w / 2, y + gap, cx + w / 2, y + gap + 2 * h] as Box },
      ];
      const cost = ({ box }: (typeof options)[number]) =>
        taken.reduce((sum, t) => sum + overlap(box, t), 0) + (Math.max(0, -box[0]) + Math.max(0, box[2] - daten.width)) * 200;
      const best = options.reduce((a, b) => (cost(b) < cost(a) ? b : a));
      taken.push(best.box);
      return svgEl(
        'text',
        { class: `city-label${marke === 'richtig' ? ' capital' : ''}`, x: best.x, y: best.y + size * 0.35, 'text-anchor': best.anchor, style: `font-size: ${size}px` },
        name,
      );
    });
}

function zeichne(layer: SVGGElement, entries: Eintrag[], big: boolean) {
  layer.replaceChildren(...entries.map(marke), ...beschriften(entries, big ? 40 : 58));
}

// ---------------------------------------------------------------------------
// Eine Frage: Name wählen (A bis D) oder Stadt finden (1 bis 4)
// ---------------------------------------------------------------------------

interface FragenRahmen {
  status: [string, string];
  badge?: string;
  abort: { label: string; onclick(): void };
  // Antwort werten; liefert Text für den Knopf und was danach kommt
  onAnswer(option: number, ms: number): { correct: boolean; points?: boolean; label: string; next(): void };
}

const titel = (small: string, text: string) => el('div', { className: 'country-title' }, [el('span', {}, [el('small', {}, [small]), text])]);

function showFrage(q: StadtFrage, rahmen: FragenRahmen) {
  const finden = q.art === 'finden';
  const clock = startQuestionClock(() => performance.now());
  const { svg, layer } = deutschlandkarte(finden);
  const feedback = el('p', { className: 'feedback', ariaLive: 'polite' });
  const next = card('Weiter', 'arrow', () => {}, 'primary next');
  next.hidden = true;
  const prompt = el('p', { className: 'prompt' }, ['Tippe auf den richtigen Punkt (1–4)']);
  const buttons = finden ? [] : q.options.map((c, i) => card(c.name, 'ABCD'[i], () => answer(i), 'option'));
  const status = rahmen.status.map((t) => el('span', {}, [t]));
  let answered = false;

  function answer(i: number) {
    if (answered) return;
    answered = true;
    const result = rahmen.onAnswer(i, clock.elapsed());
    const chosen = q.options[i];
    const entries = q.options
      .filter((o) => o === q.stadt || o === chosen || finden)
      .map((o): Eintrag => ({ stadt: o, label: true, marke: o === q.stadt ? 'richtig' : o === chosen ? 'falsch' : 'andere' }));
    // Lösung zuerst beschriften, sie bekommt den besten Platz
    entries.sort((a, b) => Number(b.marke === 'richtig') - Number(a.marke === 'richtig'));
    zeichne(layer, entries, finden);
    buttons.forEach((b, j) => {
      b.disabled = true;
      if (q.options[j] === q.stadt) b.classList.add('correct');
      else if (j === i) b.classList.add('wrong');
    });
    prompt.hidden = true;
    feedback.className = `feedback ${result.correct ? 'good' : 'bad'}`;
    feedback.append(result.correct ? `Richtig!${result.points === false ? '' : ' +1'}` : 'Leider falsch.', el('small', {}, [`${q.stadt.name} · ${stadtInfo(q.stadt)}`]));
    next.querySelector('.label')!.textContent = result.label;
    next.onclick = result.next;
    next.hidden = false;
    abort.hidden = true;
    next.focus();
  }

  if (finden) {
    q.options.forEach((o, i) => {
      const g = at(o, 'choice');
      g.setAttribute('role', 'button');
      g.setAttribute('tabindex', '0');
      g.setAttribute('aria-label', `Punkt ${i + 1}`);
      // Größere unsichtbare Tippfläche, damit der Daumen trifft
      g.append(svgEl('circle', { class: 'hit', r: 55 }), svgEl('circle', { r: 46 }), svgEl('text', { y: 18 }, String(i + 1)));
      g.addEventListener('click', () => answer(i));
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          answer(i);
        }
      });
      layer.append(g);
    });
  } else zeichne(layer, [{ stadt: q.stadt, marke: 'gesucht' }], false);

  const abort = el('button', { className: 'text-button abort', onclick: rahmen.abort.onclick }, [rahmen.abort.label]);
  ui.app.replaceChildren(
    el('section', { className: 'screen game capitals staedte' }, [
      ...(rahmen.badge ? [el('p', { className: 'badge' }, [rahmen.badge])] : []),
      el('header', { className: 'status' }, status),
      finden ? titel('Wo liegt', q.stadt.name) : titel('Wie heißt', 'Diese Stadt?'),
      el('div', { className: 'stage' }, [svg]),
      ...(finden ? [prompt] : [el('div', { className: 'options' }, buttons)]),
      feedback,
      next,
      abort,
    ]),
  );
}

// ---------------------------------------------------------------------------
// Freies Spiel und Üben
// ---------------------------------------------------------------------------

interface RundenKontext {
  settings?: StadtSettings;
  practice?: { label: string; staedte: Stadt[] };
}

const punkte = (n: number) => `${n} ${n === 1 ? 'Punkt' : 'Punkte'}`;

function showRunde(round: StadtRunde, ctx: RundenKontext) {
  const q = round.questions[round.index];
  if (!q) return showErgebnis(round, ctx);
  showFrage(q, {
    status: [`Frage ${round.index + 1} von ${round.questions.length}`, punkte(round.score)],
    badge: ctx.practice && `Üben · ${ctx.practice.label}`,
    abort: { label: 'Quiz abbrechen', onclick: ui.showStart },
    onAnswer(option, ms) {
      const result = beantworte(round, option, ms);
      recordAnswer(browserStore(), q.stadt.name, result.correct, STADT_KEY);
      return {
        correct: result.correct,
        label: result.round.index >= round.questions.length ? 'Zum Ergebnis' : 'Weiter',
        next: () => showRunde(result.round, ctx),
      };
    },
  });
}

const recordText = (r: RecordEntry) => `${r.score} von ${r.total}`;

function rekord(round: StadtRunde, s: StadtSettings): HTMLElement {
  const total = round.questions.length;
  const update = submitResult(browserStore(), `staedte|${s.stufe}|${rounds(s)}`, { score: round.score, total, ms: round.totalMs });
  return update.isNew
    ? el('p', { className: 'record new' }, [
        el('span', {}, [update.previous ? 'Neuer Rekord!' : 'Dein erster Rekord']),
        update.previous ? `Bisher: ${recordText(update.previous)}` : summaryText(s),
      ])
    : el('p', { className: 'record' }, [el('span', {}, ['Dein Rekord']), recordText(update.best)]);
}

function deutschlandBild(): HTMLElement {
  const wrap = el('div', { className: 'map region-art small' });
  wrap.innerHTML = germanySvg;
  return wrap;
}

function showErgebnis(round: StadtRunde, { settings, practice }: RundenKontext) {
  const total = round.questions.length;
  const open = stadtFehler();
  const staedte = round.questions.map((q) => q.stadt);
  ui.app.replaceChildren(
    el('section', { className: 'screen result' }, [
      deutschlandBild(),
      el('p', { className: 'kicker' }, [practice ? `Große Städte üben · ${practice.label}` : 'Große Städte']),
      el('h1', {}, ['Geschafft!']),
      el('p', { className: 'score' }, [`${round.score} von ${total}`]),
      el('p', { className: 'lead' }, [round.score === total ? 'Perfekt, alles richtig!' : 'richtig']),
      ...(settings ? [rekord(round, settings)] : []),
      settings
        ? card('Neue Runde', 'again', () => startSpiel(settings), 'primary', summaryText(settings))
        : card('Nochmal dieselben Städte', 'again', () => startStadtUebung(practice!.label, practice!.staedte), 'primary'),
      ...(open.length ? [card('Meine Fehler üben', 'again', () => startStadtUebung('Meine Fehler', open), 'secondary', anzahl(open.length))] : []),
      ...(settings
        ? [card('Diese Städte üben', 'again', () => startStadtUebung('Diese Städte', staedte), 'secondary', 'Gleiche Städte, neue Reihenfolge, zählt nicht')]
        : []),
      card('Zum Start', 'arrow', ui.showStart, 'secondary'),
    ]),
  );
}

// ---------------------------------------------------------------------------
// Lernen in Fünferpäckchen: erst ansehen, dann abfragen
// ---------------------------------------------------------------------------

// Gemeinsame Sicht auf Städte und Landeshauptstädte: was gezeigt und wie gefragt wird
interface LernRahmen {
  status: [string, string];
  next(correct: boolean): void;
  leave(): void;
}
interface Lerninhalt {
  id: string;
  label: string;
  zeigen(vorher: Lerninhalt[]): HTMLElement[];
  fragen(rahmen: LernRahmen, pack: Lerninhalt[]): void;
  stadt?: Stadt;
}

const nurStaedte = (pack: Lerninhalt[]) => pack.flatMap((p) => (p.stadt ? [p.stadt] : []));

function stadtInhalt(stadt: Stadt, index: number, pool: Stadt[]): Lerninhalt {
  return {
    id: stadt.name,
    label: stadt.name,
    stadt,
    zeigen(vorher) {
      const { svg, layer } = deutschlandkarte(true);
      zeichne(layer, [...nurStaedte(vorher).map((v): Eintrag => ({ stadt: v, marke: 'andere' })), { stadt, marke: 'richtig', label: true }], true);
      return [titel('Merke dir', stadt.name), el('div', { className: 'stage' }, [svg]), el('p', { className: 'prompt' }, [stadtInfo(stadt)])];
    },
    fragen(rahmen, pack) {
      // Beide Frageformen im Wechsel, falsche Antworten möglichst aus dem Päckchen
      const q = stadtFrage(stadt, index % 2 ? 'finden' : 'name', pool, daten.cities, Math.random, nurStaedte(pack));
      showFrage(q, {
        status: rahmen.status,
        badge: 'Lernen',
        abort: { label: 'Lernen beenden', onclick: rahmen.leave },
        onAnswer(option) {
          const correct = q.options[option] === stadt;
          return { correct, points: false, label: 'Weiter', next: () => rahmen.next(correct) };
        },
      });
    },
  };
}

function landInhalt(country: Country, s: StadtSettings): Lerninhalt {
  const data = landTable[country.code];
  const [capital] = data.capitals;
  return {
    id: country.code,
    label: country.name,
    zeigen() {
      const svg = svgEl('svg', { class: 'outline', viewBox: '0 0 1000 1000', role: 'img', 'aria-label': `Umriss von ${country.name}` });
      const layer = svgEl('g', { class: 'markers' });
      svg.append(svgEl('path', { d: country.path }), layer);
      const g = at(capital, 'capital');
      g.append(svgEl('circle', { r: 60 }), svgEl('path', { d: 'M-25 0 l18 20 l33 -37' }));
      const above = capital.y > 200;
      const x = Math.max(200, Math.min(800, capital.x));
      layer.append(g, svgEl('text', { class: 'city-label capital', x, y: capital.y + (above ? -84 : 130), 'text-anchor': 'middle', style: 'font-size: 66px' }, capital.name));
      return [titel('Landeshauptstadt von', country.name), el('div', { className: 'stage' }, [svg]), el('p', { className: 'prompt' }, [data.info ?? capital.name])];
    },
    fragen(rahmen) {
      ui.playLand(createCapitalRoundFrom([country], laender, landTable), { ...landSpiel(s), learn: rahmen });
    },
  };
}

function lernPakete(s: StadtSettings): Lerninhalt[][] {
  if (s.stufe === 'land') return paeckchen(laender.map((l) => landInhalt(l, s)));
  const pool = staedteDerStufe(daten.cities, s.stufe);
  return paeckchen(pool.map((c, i) => stadtInhalt(c, i, pool)));
}

function showPaeckchen(s: StadtSettings) {
  const packs = lernPakete(s);
  const gewusst = ladeGewusst(browserStore());
  const known = packs.map((p) => p.filter((x) => gewusst[x.id]).length);
  const nextPack = packs.findIndex((p, i) => known[i] < p.length);
  ui.app.replaceChildren(
    el('section', { className: 'screen settings lernspiele' }, [
      el('p', { className: 'kicker' }, [`Lernen · ${STUFEN_NAME[s.stufe]}`]),
      el('h1', {}, ['Fünf auf einmal']),
      el('p', { className: 'hint' }, ['Erst auf der Karte ansehen, dann abfragen. Was du nicht weißt, kommt am Ende nochmal.']),
      ...packs.map((p, i) => {
        const started = p.some((x) => x.id in gewusst);
        const names = p.map((x) => x.label).join(', ');
        return card(
          `Päckchen ${i + 1}`,
          known[i] === p.length ? 'check' : started ? `${known[i]}/${p.length}` : 'play',
          () => showVorstellen(s, i, 0),
          i === nextPack ? 'primary' : 'secondary',
          started && known[i] < p.length ? `${known[i]} von ${p.length} gewusst · ${names}` : names,
        );
      }),
      el('button', { className: 'text-button', onclick: () => void showStaedte() }, ['Zurück']),
    ]),
  );
  window.scrollTo(0, 0);
}

function showVorstellen(s: StadtSettings, packIndex: number, i: number) {
  const pack = lernPakete(s)[packIndex];
  const last = i === pack.length - 1;
  ui.app.replaceChildren(
    el('section', { className: 'screen game capitals staedte' }, [
      el('header', { className: 'status' }, [
        el('span', {}, [`Ansehen ${i + 1} von ${pack.length}`]),
        el('span', {}, [`Päckchen ${packIndex + 1}`]),
      ]),
      ...pack[i].zeigen(pack.slice(0, i)),
      card(last ? 'Jetzt abfragen' : 'Weiter', 'arrow', () => (last ? startAbfrage(s, packIndex) : showVorstellen(s, packIndex, i + 1)), 'primary next'),
      ...(i ? [el('button', { className: 'text-button', onclick: () => showVorstellen(s, packIndex, i - 1) }, ['Nochmal zurück'])] : []),
      el('button', { className: 'text-button abort', onclick: () => showPaeckchen(s) }, ['Lernen beenden']),
    ]),
  );
  window.scrollTo(0, 0);
}

function startAbfrage(s: StadtSettings, packIndex: number) {
  const pack = lernPakete(s)[packIndex];
  const step = (a: Abfrage<Lerninhalt>) => {
    const [current] = a.queue;
    if (!current) return showGelernt(s, packIndex, a);
    const done = pack.length - a.queue.length;
    current.fragen(
      {
        status: [a.missed.includes(current) ? 'Nochmal' : `Abfrage ${done + 1} von ${pack.length}`, `Päckchen ${packIndex + 1}`],
        next: (correct) => step(abgefragt(a, correct)),
        leave: () => showPaeckchen(s),
      },
      pack,
    );
  };
  step(neueAbfrage(shuffle(pack, Math.random)));
}

function showGelernt(s: StadtSettings, packIndex: number, a: Abfrage<Lerninhalt>) {
  const packs = lernPakete(s);
  const total = a.known.length + a.missed.length;
  merkeGewusst(browserStore(), Object.fromEntries([...a.known.map((x) => [x.id, true]), ...a.missed.map((x) => [x.id, false])]));
  const more = packIndex + 1 < packs.length;
  ui.app.replaceChildren(
    el('section', { className: 'screen result' }, [
      deutschlandBild(),
      el('p', { className: 'kicker' }, [`Lernen · Päckchen ${packIndex + 1}`]),
      el('h1', {}, ['Geschafft!']),
      el('p', { className: 'score' }, [`${a.known.length} von ${total}`]),
      el('p', { className: 'lead' }, [a.missed.length ? `Beim ersten Mal gewusst. Nochmal ansehen: ${a.missed.map((x) => x.label).join(', ')}.` : 'Alles beim ersten Mal gewusst!']),
      ...(more ? [card('Nächstes Päckchen', 'arrow', () => showVorstellen(s, packIndex + 1, 0), a.missed.length ? 'secondary' : 'primary')] : []),
      card('Päckchen wiederholen', 'again', () => showVorstellen(s, packIndex, 0), a.missed.length ? 'primary' : 'secondary'),
      card('Alle Päckchen', 'list', () => showPaeckchen(s), 'secondary'),
      card('Zum Start', 'arrow', ui.showStart, 'secondary'),
    ]),
  );
}
