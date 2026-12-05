import allCountries from './countries.generated.json';
import {
  CONTINENTS,
  answerQuestion,
  clampLength,
  createRound,
  currentQuestion,
  endRound,
  filterCountries,
  isFinished,
  createRoundFrom,
  type Country,
  type Question,
  type Round,
} from './game';
import germanySvg from './germany.svg?raw';
import { contextMap, enableGestures, preloadWorld, sizeComparison, zoomOut } from './context-map';
import { formatTime, startQuestionClock } from './timer';
import { formatEntryDate } from './datum';
import { browserStore, loadRecords, recordKey, submitResult, type RecordEntry } from './record';
import { RANKED, rankedLabel, rankedSettings, type RankedMode } from './ranked';
import { LeaderboardError, fetchTop, loadBlockedWords, plausible, submitEntry } from './leaderboard';
import { NAME_MAX, checkName } from './name';
import { flagUrl } from './flags';
import {
  CHALLENGE_ATTEMPTS,
  CHALLENGE_LENGTHS,
  TITLE_MAX,
  attemptsUsed,
  challengeRound,
  challengeSettings,
  conditions,
  createChallenge,
  fetchChallenge,
  fetchChallengeResults,
  fixQuestions,
  playerId,
  submitChallengeResult,
  useAttempt,
  type Challenge,
  type ChallengeSetup,
  type ChallengeStatus,
  type KnownChallenge,
  fetchAllResults,
  fetchChallenges,
  idsFromAttemptKeys,
  knownChallenges,
  overview,
  playedChallengeIds,
  rememberChallenge,
} from './challenge';
import { CAPITAL_KEY, loadHistory, mistakes, recentCountries, recordAnswer } from './practice';
import {
  answerCapital,
  capitalFinished,
  createCapitalRound,
  createCapitalRoundFrom,
  endCapitalRound,
  fullyCorrect,
  type CapitalQuestion,
  type CapitalRound,
  type CapitalTable,
  type City,
} from './capitals';
import { CAPITAL_SETTINGS_KEY, TEMPOS, loadSettings, normalize, saveSettings, summary, type Settings } from './settings';
import { canInstall, install, onInstallChange } from './install';
import {
  claimChallenge,
  fetchNeuigkeiten,
  isUnread,
  loadGelesen,
  markAllRead,
  markRead,
  relativeTime,
  unread,
  unreadByChallenge,
  type Neuigkeit,
} from './neuigkeiten';
import { disablePush, enablePush, pushState, refreshPush, type PushState } from './push';

const app = document.querySelector<HTMLElement>('#app')!;
const pool = (s: Settings) => filterCountries(allCountries, s);
let freeSettings: Settings = normalize(loadSettings(), allCountries.length);
freeSettings = normalize(freeSettings, pool(freeSettings).length);
let capitalSettings: Settings = { ...normalize(loadSettings(CAPITAL_SETTINGS_KEY), allCountries.length), tempo: 0 };
capitalSettings = { ...normalize(capitalSettings, pool(capitalSettings).length), tempo: 0 };
const SVG_NS = 'http://www.w3.org/2000/svg';

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// Kleine Strich-Icons im Kreis, wie auf havaslifeberlin.de
const ICONS = {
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
  bell: 'M6 16 V11 A6 6 0 0 1 18 11 V16 L19.5 17.5 H4.5 Z M10 19.5 A2 2 0 0 0 14 19.5',
  pin: 'M12 21 C9 17 6 13.5 6 10 A6 6 0 0 1 18 10 C18 13.5 15 17 12 21 Z M12 7.5 A2.5 2.5 0 1 1 12 12.5 A2.5 2.5 0 1 1 12 7.5',
};

function icon(content: keyof typeof ICONS | string): HTMLSpanElement {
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

function card(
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
function chips<T>(options: { label: string; value: T }[], selected: (v: T) => boolean, onpick: (v: T) => void) {
  return el(
    'div',
    { className: 'chips', role: 'group' },
    options.map((o) =>
      el('button', { className: selected(o.value) ? 'chip selected' : 'chip', onclick: () => onpick(o.value) }, [o.label]),
    ),
  );
}

// Kleiner gestrichelter Deutschland-Umriss als Symbol für den Größenvergleich
const germanyPath = allCountries.find((c) => c.code === 'DEU')?.path ?? '';
function germanyIcon(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '150 0 700 1000');
  svg.setAttribute('class', 'icon-de');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', germanyPath);
  svg.append(path);
  return svg;
}

// Deutschland aus Dreiecken, Berlin und Freiburg schwarz markiert
// Inline eingebunden, damit die Animation bei jedem Anzeigen neu startet
function map(): HTMLDivElement {
  const wrap = el('div', { className: 'map' });
  wrap.innerHTML = germanySvg;
  return wrap;
}

// Bild der Region (Welt oder Kontinent) aus Dreiecken. Auf „Geschafft“ fliegen die Dreiecke
// wie Konfetti und setzen sich zur Karte zusammen; als Logo (still) ohne Animation.
// Die Bilder werden erst bei Bedarf geladen.
const REGION_ART = import.meta.glob<string>('./regions/*.svg', { query: '?raw', import: 'default' });
function regionArt(region: string, still = false): HTMLDivElement {
  const wrap = el('div', { className: still ? 'map region-logo still' : 'map region-art' });
  const load = REGION_ART[`./regions/${region}.svg`];
  if (load) load().then((svg) => (wrap.innerHTML = svg)).catch(() => wrap.remove());
  return wrap;
}

function withClass<T extends Element>(node: T, className: string): T {
  if (className) node.classList.add(className);
  return node;
}

function outline(country: Country): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 1000 1000');
  // Winzige Staaten bekommen eine dicke Kontur, damit sie überhaupt sichtbar sind
  svg.setAttribute('class', country.tiny ? 'outline tiny' : 'outline');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Umriss eines Landes');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', country.path);
  svg.append(path);
  return svg;
}

// Einstellungen der laufenden Runde. Für die Bestenliste zählt nur, was über
// „Rangliste“ gestartet wurde, freies Spiel nie (auch nicht mit gleichen Einstellungen).
let active: Settings = freeSettings;
let activeRanked: RankedMode | undefined;
// Laufende Challenge-Runde: welche Challenge, welcher Versuch, unter welchem Namen
let activeChallenge: { challenge: Challenge; attempt: number; name: string } | undefined;
// Laufende Übungsrunde: welche Länder unter welchem Namen (zählt für nichts)
let activePractice: { label: string; countries: Country[] } | undefined;
function startRound(s: Settings, ranked?: RankedMode) {
  active = s;
  activeRanked = ranked;
  activeChallenge = undefined;
  activePractice = undefined;
  showQuestion(createRound(pool(s), { length: s.length }));
}
function startRanked(mode: RankedMode) {
  startRound(rankedSettings(mode), mode);
}
const newRound = () => startRound(active, activeRanked);

// Einstellungen für das freie Spiel oder den Modus „Hauptstädte“ (dort ohne Tempo)
function showSettings(capitals = false) {
  const settings = capitals ? capitalSettings : freeSettings;
  const available = pool(settings).length;
  const isCustom = typeof settings.length === 'number' && settings.length !== 10 && settings.length !== 20;
  const update = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch };
    // Bei weniger verfügbaren Ländern die eigene Zahl mitkürzen
    const fixed = typeof next.length === 'number' ? { ...next, length: clampLength(next.length, pool(next).length) } : next;
    if (capitals) {
      capitalSettings = { ...fixed, tempo: 0 };
      saveSettings(capitalSettings, CAPITAL_SETTINGS_KEY);
    } else {
      freeSettings = fixed;
      saveSettings(freeSettings);
    }
    showSettings(capitals);
  };

  const custom = el('input', {
    type: 'number',
    min: '1',
    max: String(available),
    value: String(isCustom ? settings.length : Math.min(15, available)),
    inputMode: 'numeric',
    ariaLabel: `Anzahl Länder, 1 bis ${available}`,
  });
  custom.onchange = () => update({ length: clampLength(Number(custom.value), available) });

  // Schieberegler zusätzlich zur Zahl: beim Ziehen läuft die Zahl mit,
  // gespeichert wird beim Loslassen
  const slider = el('input', {
    type: 'range',
    min: '1',
    max: String(available),
    step: '1',
    value: custom.value,
    ariaLabel: 'Anzahl Länder',
  });
  slider.oninput = () => (custom.value = slider.value);
  slider.onchange = () => update({ length: clampLength(Number(slider.value), available) });
  custom.oninput = () => (slider.value = custom.value);

  app.replaceChildren(
    el('section', { className: 'screen settings' }, [
      el('p', { className: 'kicker' }, [capitals ? 'Hauptstädte' : 'Freies Spiel']),
      el('h1', {}, ['Einstellungen']),
      el('h2', {}, ['Rundenlänge']),
      chips<string>(
        [
          { label: '10', value: '10' },
          { label: '20', value: '20' },
          { label: 'Endlos', value: 'endlos' },
          { label: 'Eigene', value: 'eigene' },
        ],
        (v) => (v === 'eigene' ? isCustom : String(settings.length) === v && !isCustom),
        (v) =>
          update({
            length: v === 'endlos' ? 'endlos' : v === 'eigene' ? clampLength(Number(custom.value), available) : Number(v),
          }),
      ),
      el('div', { className: 'custom', hidden: !isCustom }, [
        el('label', { className: 'custom-row' }, [custom, el('span', {}, [`von 1 bis ${available} Ländern`])]),
        slider,
      ]),
      el('h2', {}, ['Kontinent']),
      chips(
        CONTINENTS.map((c) => ({ label: c === 'Welt' ? 'Ganze Welt' : c, value: c })),
        (v) => settings.continent === v,
        (v) => update({ continent: v }),
      ),
      el('h2', {}, ['Schwierigkeit']),
      chips(
        [
          { label: 'Normal', value: 'normal' as const },
          { label: 'Schwer', value: 'schwer' as const },
        ],
        (v) => settings.difficulty === v,
        (v) => update({ difficulty: v }),
      ),
      el('p', { className: 'hint' }, [
        capitals
          ? '„Schwer“ enthält auch 24 winzige Staaten wie Monaco oder Tuvalu. Dort fragen wir nur nach dem Namen.'
          : '„Schwer“ enthält auch 24 winzige Staaten wie Monaco oder Tuvalu.',
      ]),
      ...(capitals
        ? []
        : [
            el('h2', {}, ['Tempo']),
            chips(
              TEMPOS.map((t) => ({ label: t === 0 ? 'Ohne Limit' : `${t} s`, value: t })),
              (v) => (settings.tempo ?? 0) === v,
              (v) => update({ tempo: v }),
            ),
            el('p', { className: 'hint' }, ['Mit Limit hast du so viele Sekunden pro Land, danach kommt das nächste.']),
          ]),
      card(
        'Los geht’s',
        'play',
        () => (capitals ? startCapitalRound(settings) : startRound(settings)),
        'primary',
        summary(settings, available),
      ),
      el('button', { className: 'text-button', onclick: showStart }, ['Zurück']),
    ]),
  );
}

function recordText(entry: RecordEntry, endless: boolean): string {
  const score = endless ? `${entry.score} richtig` : `${entry.score} von ${entry.total}`;
  return `${score} · ${formatTime(entry.ms)}`;
}

function showStart() {
  const mine = myKnownChallenges();
  const best = loadRecords(browserStore())[recordKey(rankedSettings(RANKED[0]))];
  const bell = bellButton(mine.length > 0);
  app.replaceChildren(
    el('section', { className: 'screen start' }, [
      el('p', { className: 'kicker' }, ['Länderquiz']),
      el('h1', {}, ['Welches Land ist das?']),
      el('p', { className: 'lead' }, ['Erkennst du die Länder an ihrem Umriss?']),
      ...(best
        ? [el('p', { className: 'record' }, [el('span', {}, ['Dein Rekord · Rangliste Welt']), recordText(best, false)])]
        : []),
      map(),
      card('Rangliste', 'trophy', showRanked, 'primary highlight', 'Welt oder Kontinent · mit Bestenliste'),
      card('Freies Spiel', 'play', () => showSettings(), 'secondary', summary(freeSettings, pool(freeSettings).length)),
      card('Hauptstädte', 'pin', () => showSettings(true), 'secondary', summary(capitalSettings, pool(capitalSettings).length)),
      card('Üben', 'again', showPractice, 'secondary', practiceSummary()),
      card('Freunde herausfordern', 'flag', () => showChallengeCreate(), 'secondary', 'Challenge per Link'),
      ...(mine.length
        ? [card('Meine Challenges', 'list', showMyChallenges, 'secondary', mine.length === 1 ? '1 Challenge' : `${mine.length} Challenges`)]
        : []),
      card('Bestenliste', 'list', () => showLeaderboard(), 'secondary'),
      ...installOffer(),
      bell,
    ]),
  );
  void loadNews().then(() => updateBell(bell));
}

// ---------------------------------------------------------------------------
// Glocke: Neuigkeiten zu eigenen und mitgespielten Challenges und zur Bestenliste
// ---------------------------------------------------------------------------

let news: Neuigkeit[] = [];
let newsLoaded = false;

async function loadNews(): Promise<Neuigkeit[]> {
  try {
    news = await fetchNeuigkeiten(playerId(browserStore()));
    newsLoaded = true;
  } catch {
    // offline: die Glocke zeigt, was zuletzt geladen wurde
  }
  return news;
}

// Sichtbar, sobald es etwas zu melden geben kann (eigene/gespielte Challenges oder Neuigkeiten)
function bellButton(visible: boolean): HTMLButtonElement {
  const button = el('button', { className: 'bell-btn', ariaLabel: 'Neuigkeiten', onclick: () => void showNewsPanel(button) }, [
    icon('bell'),
  ]);
  button.hidden = !visible;
  updateBell(button);
  return button;
}

function updateBell(button: HTMLElement) {
  const count = unread(news, loadGelesen(browserStore())).length;
  if (news.length) button.hidden = false;
  button.querySelector('.count')?.remove();
  if (count) button.append(el('span', { className: 'count' }, [count > 9 ? '9+' : String(count)]));
  button.ariaLabel = count ? `Neuigkeiten, ${count} ungelesen` : 'Neuigkeiten';
}

function closeNewsPanel() {
  document.querySelectorAll('.bell-shade, .bell-panel').forEach((n) => n.remove());
  app.querySelector('.bell-btn')?.classList.remove('open');
}

function openNews(n: Neuigkeit) {
  markRead(browserStore(), [n.id]);
  closeNewsPanel();
  if (n.challenge_id) return void openChallengeBoard(n.challenge_id);
  void showLeaderboard(RANKED.find((m) => m.modus === n.modus));
}

async function showNewsPanel(button: HTMLElement) {
  if (document.querySelector('.bell-panel')) return closeNewsPanel();
  button.classList.add('open');
  const list = el('div', { className: 'news-list' });
  const pushRow = el('div', { className: 'push-row' });
  const panel = el('div', { className: 'bell-panel', role: 'dialog', ariaLabel: 'Neuigkeiten' }, [
    el('p', { className: 'kicker' }, ['Neuigkeiten']),
    list,
    pushRow,
  ]);
  const render = () => {
    const g = loadGelesen(browserStore());
    const items = news.map((n) =>
      el('button', { className: `news-item${isUnread(n, g) ? ' unread' : ''}`, onclick: () => openNews(n) }, [
        el('b', {}, [n.titel]),
        el('span', {}, [n.text]),
        el('em', {}, [relativeTime(n.created_at)]),
        el('i', { ariaHidden: 'true' }, ['›']),
      ]),
    );
    const markAll = el('button', {
      className: 'text-button small',
      onclick: () => {
        markAllRead(browserStore(), news);
        render();
        updateBell(button);
      },
    }, ['Alle als gelesen markieren']);
    list.replaceChildren(
      ...(items.length
        ? items
        : [
            el('p', { className: 'hint' }, [
              newsLoaded ? 'Noch nichts Neues. Hier steht, wenn jemand bei deinen Challenges mitspielt oder dich überholt.' : 'Lädt …',
            ]),
          ]),
      ...(unread(news, g).length ? [markAll] : []),
    );
  };
  render();
  document.body.append(el('div', { className: 'bell-shade', onclick: closeNewsPanel }), panel);
  void renderPushRow(pushRow);
  if (!newsLoaded) {
    await loadNews();
    render();
    updateBell(button);
  }
}

// Push an/aus unten in der Glocke
async function renderPushRow(row: HTMLElement) {
  const state = await pushState();
  const toggle = (label: string, action: () => Promise<unknown>) =>
    el('button', {
      className: 'text-button small',
      onclick: async () => {
        row.replaceChildren(el('p', { className: 'hint' }, ['Einen Moment …']));
        try {
          await action();
        } catch {
          // Zustand wird unten neu angezeigt
        }
        void renderPushRow(row);
      },
    }, [label]);
  const texts: Partial<Record<PushState, (HTMLElement | string)[]>> = {
    on: ['Push-Benachrichtigungen sind an.', toggle('Ausschalten', disablePush)],
    off: ['Push-Benachrichtigungen sind aus.', toggle('Einschalten', () => enablePush(playerId(browserStore())))],
    'ios-install': [IOS_INSTALL_TEXT],
    denied: ['Push-Benachrichtigungen sind in den Browser-Einstellungen blockiert.'],
  };
  const content = texts[state];
  row.replaceChildren(...(content ? [el('p', { className: 'hint' }, content)] : []));
}

const IOS_INSTALL_TEXT =
  'Auf dem iPhone gibt es Push nur in der installierten App: In Safari auf Teilen tippen, dann „Zum Home-Bildschirm“, und das Länderquiz von dort öffnen. Gemeldet werden dann Challenges, die du in der App spielst oder erstellst.';

// Kachel nach dem Erstellen oder Spielen einer Challenge, solange Push noch aus ist
function pushInvite(): HTMLElement {
  const slot = el('div', { className: 'push-slot' });
  void pushState().then((state) => {
    if (state !== 'off' && state !== 'ios-install') return;
    const tile = card(
      'Benachrichtigen, wenn sich was tut',
      'bell',
      async () => {
        if (state === 'ios-install') {
          tile.querySelector('small')!.textContent = IOS_INSTALL_TEXT;
          return;
        }
        try {
          const result = await enablePush(playerId(browserStore()));
          slot.replaceChildren(
            el('p', { className: 'form-message center' }, [
              result === 'on' ? 'Benachrichtigungen sind an.' : 'Benachrichtigungen wurden nicht erlaubt.',
            ]),
          );
        } catch {
          slot.replaceChildren(el('p', { className: 'form-message center' }, ['Das hat leider nicht geklappt.']));
        }
      },
      'secondary push-invite',
      state === 'ios-install' ? 'Als App installieren, dann meldet sie neue Mitspieler' : 'Neue Mitspieler und wenn dich jemand überholt',
    );
    slot.replaceChildren(tile);
  });
  return slot;
}

// Aus einer Neuigkeit oder Push-Nachricht direkt zur Rangliste der Challenge
async function openChallengeBoard(id: string) {
  app.replaceChildren(el('section', { className: 'screen challenge' }, [el('p', { className: 'lead center' }, ['Lädt …'])]));
  try {
    const challenge = await fetchChallenge(id);
    if (challenge) return void showChallengeBoard(challenge, leaveChallenge);
  } catch {
    // dann wie ein normaler Challenge-Link
  }
  void openChallenge(id);
}

// Dezentes Angebot am Ende der Startseite, nur wenn das Handy die Installation anbietet
function installOffer(): HTMLElement[] {
  if (!canInstall()) return [];
  const button = el('button', { className: 'install-link', onclick: () => void install() }, [icon('download'), 'App installieren']);
  return [el('div', { className: 'install-bar' }, [button])];
}

// Das Angebot kann erst nach dem Start kommen (oder nach der Installation wegfallen)
onInstallChange(() => {
  const start = app.querySelector('.screen.start');
  if (!start) return;
  start.querySelector('.install-bar')?.remove();
  start.append(...installOffer());
});

// Auswahl der Ranglisten-Runden
function showRanked() {
  const records = loadRecords(browserStore());
  app.replaceChildren(
    el('section', { className: 'screen ranked' }, [
      el('p', { className: 'kicker' }, ['Rangliste']),
      el('h1', {}, ['Wähle deine Rangliste']),
      el('p', { className: 'lead' }, ['Feste Runden im Modus Normal. Danach kannst du dich in die Bestenliste eintragen.']),
      ...RANKED.map((mode, i) => {
        const best = records[recordKey(rankedSettings(mode))];
        const sub = `${mode.length} Länder${best ? ` · Dein Rekord ${best.score}/${best.total}` : ''}`;
        return card(rankedLabel(mode), 'play', () => startRanked(mode), i === 0 ? 'primary' : 'secondary', sub);
      }),
      el('button', { className: 'text-button', onclick: showStart }, ['Zurück']),
    ]),
  );
}

const NAME_KEY = 'laenderquiz:name';

function rememberedName(): string {
  try {
    return browserStore()?.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

// Eintrag in die Bestenliste, nur nach einer Ranglisten-Runde
function leaderboardEntry(round: Round): HTMLElement {
  const mode = round.endless ? undefined : activeRanked;
  if (mode && round.hints > 0)
    return el('p', { className: 'hint center' }, ['Mit Hinweis gespielt, kein Eintrag in die Bestenliste.']);
  if (!mode || round.questions.length !== mode.length)
    return el('p', { className: 'hint center' }, ['In die Bestenliste kommen nur Ranglisten-Runden (Start → Rangliste).']);
  if (!plausible(round.score, round.totalMs, mode.length))
    return el('p', { className: 'hint center' }, ['Diese Runde war zu schnell für die Bestenliste.']);

  loadBlockedWords();
  const input = el('input', {
    type: 'text',
    value: rememberedName(),
    maxLength: NAME_MAX * 2,
    placeholder: 'Dein Name',
    autocomplete: 'nickname' as AutoFill,
    ariaLabel: 'Name für die Bestenliste',
  });
  const message = el('p', { className: 'form-message', ariaLive: 'polite' });
  const box = el('div', { className: 'entry' });
  let sending = false;
  const send = async () => {
    if (sending) return;
    const check = checkName(input.value);
    if (!check.ok) {
      message.textContent = check.message;
      return;
    }
    sending = true;
    submit.disabled = true;
    message.textContent = 'Wird eingetragen …';
    try {
      const place = await submitEntry(
        { modus: mode.modus, name: check.name, richtige: round.score, zeit_ms: round.totalMs, spieler: playerId(browserStore()) },
        mode.length,
      );
      try {
        browserStore()?.setItem(NAME_KEY, check.name);
      } catch {
        // ohne Speicher eben nicht merken
      }
      box.replaceChildren(
        el('p', { className: 'entry-done' }, [place > 0 ? `Eingetragen auf Platz ${place}!` : 'Eingetragen!']),
        card('Bestenliste ansehen', 'list', () => showLeaderboard(mode, check.name), 'secondary'),
      );
    } catch (e) {
      message.textContent = e instanceof LeaderboardError ? e.message : 'Das hat leider nicht geklappt.';
      submit.disabled = false;
      sending = false;
    }
  };
  const submit = card('Eintragen', 'check', send, 'secondary');
  input.onkeydown = (ev) => {
    if (ev.key === 'Enter') send();
  };
  box.append(el('label', { className: 'entry-label' }, ['In die Bestenliste eintragen', input]), message, submit);
  return box;
}

// Name mit Zeitpunkt des Eintrags darunter (Bestenliste und Challenge-Rangliste)
function nameWithDate(name: string, createdAt?: string) {
  const date = formatEntryDate(createdAt);
  return el('span', { className: 'who' }, [
    el('span', { className: 'name' }, [name]),
    ...(date ? [el('span', { className: 'date' }, [date])] : []),
  ]);
}

async function showLeaderboard(mode: RankedMode = RANKED[0], highlight?: string) {
  const list = el('ol', { className: 'board' });
  const status = el('p', { className: 'lead center' }, ['Lädt …']);
  app.replaceChildren(
    el('section', { className: 'screen leaderboard' }, [
      el('p', { className: 'kicker' }, ['Rangliste']),
      el('h1', {}, ['Bestenliste']),
      regionArt(mode.modus, true),
      chips(
        RANKED.map((m) => ({ label: m.modus, value: m })),
        (m) => m === mode,
        (m) => showLeaderboard(m),
      ),
      el('p', { className: 'hint center' }, [`${rankedLabel(mode)} · ${mode.length} Länder · Normal`]),
      status,
      list,
      card(`${rankedLabel(mode)} spielen`, 'play', () => startRanked(mode), 'primary', `${mode.length} Länder · Normal`),
      card('Zurück zum Start', 'arrow', showStart, 'secondary'),
    ]),
  );
  try {
    const entries = await fetchTop(mode.modus, 20);
    if (!list.isConnected) return; // inzwischen anderer Reiter gewählt
    status.remove();
    if (entries.length === 0) {
      list.replaceWith(el('p', { className: 'lead center' }, ['Noch niemand eingetragen. Sei die oder der Erste!']));
      return;
    }
    let marked = false;
    list.append(
      ...entries.map((entry, i) => {
        const mine = !marked && entry.name === highlight;
        if (mine) marked = true;
        return el('li', { className: mine ? 'mine' : '' }, [
          el('span', { className: 'rank' }, [`${i + 1}.`]),
          nameWithDate(entry.name, entry.created_at),
          el('span', { className: 'points' }, [`${entry.richtige}/${mode.length}`]),
          el('span', { className: 'ms' }, [formatTime(entry.zeit_ms)]),
        ]);
      }),
    );
  } catch (e) {
    status.textContent = e instanceof LeaderboardError ? e.message : 'Die Bestenliste konnte nicht geladen werden.';
  }
}

// Nach der Antwort: Umriss durch die Karte ersetzen (Land rot, falsche Wahl dunkel),
// dazu Größenvergleich mit Deutschland. Ohne Netz bleibt der Umriss stehen.
async function mountContext(stage: HTMLElement, shape: Element, question: Question, chosen: string | null, animate: boolean) {
  const c = question.country;
  if (!c.id || !c.center || c.radius === undefined) return;
  const picked = question.options.find((o) => o.code === chosen && o.code !== c.code);
  const wrong = picked ? { id: picked.id, center: picked.center, tiny: picked.tiny } : undefined;
  try {
    const map = await contextMap({ id: c.id, center: c.center, radius: c.radius, tiny: c.tiny, frame: c.frame, wrong });
    if (!shape.isConnected) return; // inzwischen weitergeklickt
    if (animate) map.classList.add('reveal');
    shape.replaceWith(map);
    if (animate) zoomOut(map, 500, 150);
    else map.querySelectorAll('.marker').forEach((m) => m.classList.remove('away'));
    enableGestures(map);
    if (map.dataset.ratio) {
      // Zahl immer, Deutschland-Silhouette nur auf Tipp, damit die Karte ruhig bleibt
      const compare = el('button', { className: 'size-compare', ariaLabel: 'Deutschland zum Vergleich einblenden' }, [
        germanyIcon(),
        sizeComparison(Number(map.dataset.ratio)),
      ]);
      compare.setAttribute('aria-pressed', 'false');
      compare.onclick = () => {
        const on = map.classList.toggle('compare');
        compare.setAttribute('aria-pressed', String(on));
      };
      stage.append(compare);
    }
  } catch {
    // ohne Netz bleibt einfach der Umriss stehen
  }
}

// Pause nach der Antwort im Tempo-Modus
const AUTO_NEXT_MS = 1500;

// setTimeout, das sich anhalten lässt (Rückfrage beim Abbrechen einer Challenge)
function pausableTimeout(fn: () => void, ms: number) {
  let remaining = ms;
  let startedAt = performance.now();
  let id: ReturnType<typeof setTimeout> | undefined = setTimeout(fn, remaining);
  return {
    pause() {
      if (id === undefined) return;
      clearTimeout(id);
      id = undefined;
      remaining -= performance.now() - startedAt;
    },
    resume() {
      if (id !== undefined) return;
      startedAt = performance.now();
      id = setTimeout(fn, Math.max(0, remaining));
    },
    clear() {
      clearTimeout(id);
      id = undefined;
      remaining = Infinity;
    },
  };
}

function showQuestion(round: Round) {
  if (isFinished(round)) return showResult(round);
  const question = currentQuestion(round)!;
  const feedback = el('p', { className: 'feedback', ariaLive: 'polite' });
  const shape = outline(question.country);
  // Nach der Antwort zoomt das Bild aus dem Umriss heraus auf die Region (Kontext zum Lernen).
  // Die Weltkarte wird schon jetzt im Hintergrund geladen.
  preloadWorld();
  const showContext = (chosen: string | null) => mountContext(stage, shape, question, chosen, true);
  const next = card('Weiter', 'arrow', () => {}, 'primary next');
  next.hidden = true;

  const buttons = question.options.map((option, i) =>
    card(option.name, 'ABCD'[i], () => choose(option.code), 'option'),
  );

  // Stand nach der Antwort, damit „Runde beenden“ die aktuelle Antwort mitzählt
  let latest = round;

  // Antwortzeit: läuft ab Anzeige der Frage bis zur Antwort, die Rückmeldung zählt nicht
  const clock = startQuestionClock(() => performance.now());

  // Hinweis: Flagge oben rechts in der Umriss-Karte. In Ranglisten-Runden erlaubt,
  // dann zählt die Runde aber nicht mehr für die Bestenliste.
  const ranked = round.endless ? undefined : activeRanked;
  let usedHint = false;
  const challenge = activeChallenge;
  const badge = el('p', { className: 'badge' }, [
    ranked
      ? `Rangliste · ${rankedLabel(ranked)}`
      : challenge
        ? `Challenge · ${challenge.challenge.titel}`
        : activePractice
          ? `Üben · ${activePractice.label}`
          : '',
  ]);
  const hintNote = el('p', { className: 'hint-note' }, ['Mit Hinweis, zählt nicht für die Bestenliste']);
  const showRankedState = (disqualified: boolean) => {
    // Platz behalten, damit beim Aufdecken nichts springt
    badge.hidden = !ranked && !challenge && !activePractice;
    badge.style.visibility = disqualified ? 'hidden' : '';
    hintNote.hidden = !ranked || !disqualified;
  };
  showRankedState(round.hints > 0);
  const flagButton = el('button', { className: 'flag-hint', ariaLabel: 'Flagge als Hinweis zeigen' }, [
    icon('flag'),
    'Flagge zeigen',
  ]);
  let flagShown = false;
  const showFlag = () => {
    const url = flagUrl(question.country.code);
    if (!url || flagShown) return;
    flagShown = true;
    const image = el('img', { className: 'flag-hint-image', src: url, alt: `Flagge von ${question.country.name}` });
    if (flagButton.isConnected) flagButton.replaceWith(image);
    else stage.append(image);
  };
  flagButton.onclick = () => {
    usedHint = true;
    showFlag();
    showRankedState(true);
  };
  // In Challenges gibt es keinen Hinweis, damit alle die gleichen Bedingungen haben
  const stage = el('div', { className: 'stage' }, challenge ? [shape] : [shape, flagButton]);

  // Tempo: Balken läuft ab, danach zählt die Frage als falsch
  const limitMs = (round.endless || activeRanked ? 0 : (active.tempo ?? 0)) * 1000;
  const countdown = el('div', { className: 'countdown', hidden: !limitMs });
  const countdownBar = el('div', { className: 'countdown-bar' });
  countdown.append(countdownBar);
  if (limitMs) countdownBar.style.animationDuration = `${limitMs}ms`;
  const timeout = limitMs ? pausableTimeout(() => stage.isConnected && choose(null), limitMs) : undefined;
  let autoNext: ReturnType<typeof pausableTimeout> | undefined;

  // Abbrechen: außer im Endlosmodus (dort gibt es „Runde beenden“) und nach der letzten Antwort
  const abort = el('button', { className: 'text-button abort', onclick: () => (challenge ? confirmAbort() : showStart()) }, [
    'Quiz abbrechen',
  ]);
  abort.hidden = !!round.endless;

  // Challenge: schwarzer Bildschirm mit Rückfrage, die Zeit steht solange still
  function confirmAbort() {
    clock.pause();
    timeout?.pause();
    autoNext?.pause();
    countdown.classList.add('paused');
    const resume = () => {
      overlay.remove();
      clock.resume();
      timeout?.resume();
      autoNext?.resume();
      countdown.classList.remove('paused');
    };
    const stay = el('button', { className: 'card primary', onclick: resume }, [
      icon('play'),
      el('span', { className: 'label' }, ['Weiterspielen']),
    ]);
    const overlay = el('div', { className: 'abort-overlay', role: 'dialog', ariaModal: 'true', ariaLabel: 'Challenge beenden?' }, [
      el('p', { className: 'abort-question' }, ['Challenge wirklich beenden?']),
      el('p', { className: 'abort-detail' }, ['Dein Versuch ist dann verbraucht.']),
      stay,
      el('button', { className: 'text-button', onclick: () => showChallengeInvite(challenge!.challenge) }, ['Beenden']),
    ]);
    app.append(overlay);
    stay.focus();
  }

  function choose(code: string | null) {
    timeout?.clear();
    countdown.classList.add('stopped');
    if (!usedHint) flagButton.remove();
    const elapsed = code === null ? limitMs : Math.min(clock.elapsed(), limitMs || Infinity);
    const result = answerQuestion(round, code, elapsed, usedHint);
    // Verlauf fürs Üben (nur auf diesem Gerät)
    recordAnswer(browserStore(), question.country.code, result.correct);
    latest = result.round;
    buttons.forEach((button, i) => {
      button.disabled = true;
      const optionCode = question.options[i].code;
      if (optionCode === result.correctCountry.code) button.classList.add('correct');
      else if (optionCode === code) button.classList.add('wrong');
    });
    feedback.textContent = result.correct
      ? 'Richtig!'
      : code === null
        ? `Zeit abgelaufen. Das war ${result.correctCountry.name}.`
        : `Leider falsch. Das war ${result.correctCountry.name}.`;
    feedback.className = `feedback ${result.correct ? 'good' : 'bad'}`;
    next.querySelector('.label')!.textContent = isFinished(result.round) ? 'Zum Ergebnis' : 'Weiter';
    next.onclick = () => showQuestion(result.round);
    next.hidden = false;
    // Die Runde ist fertig gespielt, das Ergebnis soll nicht mehr verloren gehen
    if (isFinished(result.round)) abort.hidden = true;
    showFlag();
    showContext(code);
    next.focus();
    // Mit Zeitlimit geht es nach kurzer Pause von selbst weiter
    if (limitMs) autoNext = pausableTimeout(() => next.isConnected && next.click(), AUTO_NEXT_MS);
  }

  app.replaceChildren(
    el('section', { className: 'screen game' }, [
      badge,
      el('header', { className: 'status' }, [
        el('span', {}, [round.endless ? `Frage ${round.index + 1}` : `Frage ${round.index + 1} von ${round.questions.length}`]),
        el('span', {}, [`${round.score} richtig`]),
      ]),
      stage,
      countdown,
      hintNote,
      el('div', { className: 'options' }, buttons),
      feedback,
      next,
      abort,
      ...(round.endless
        ? [el('button', { className: 'text-button', onclick: () => finish(endRound(latest)) }, ['Runde beenden'])]
        : []),
    ]),
  );
}

function finish(round: Round) {
  // Im Endlosmodus ohne beantwortete Frage zurück zum Start
  if (round.questions.length === 0) return showStart();
  showResult(round);
}

function showResult(round: Round) {
  if (activeChallenge) return showChallengeResult(round, activeChallenge);
  if (activePractice) return showPracticeResult(round, activePractice);
  const total = round.questions.length;
  const endless = round.endless === true;
  // Runden mit Hinweis verbessern den Rekord nicht, damit er vergleichbar bleibt
  let record: HTMLElement;
  if (round.hints > 0) {
    const best = loadRecords(browserStore())[recordKey(active)];
    record = el('p', { className: 'record' }, [
      el('span', {}, ['Mit Hinweis, zählt nicht als Rekord']),
      best ? `Dein Rekord: ${recordText(best, endless)}` : 'Noch kein Rekord',
    ]);
  } else {
    const update = submitResult(browserStore(), recordKey(active), { score: round.score, total, ms: round.totalMs });
    record = update.isNew
      ? el('p', { className: 'record new' }, [
          el('span', {}, [update.previous ? 'Neuer Rekord!' : 'Dein erster Rekord']),
          update.previous ? `Bisher: ${recordText(update.previous, endless)}` : summary(active, pool(active).length),
        ])
      : el('p', { className: 'record' }, [el('span', {}, ['Dein Rekord']), recordText(update.best, endless)]);
  }
  const entry = leaderboardEntry(round);
  // Durchsicht kehrt zu genau diesem Bildschirm zurück (Rekord wird nicht erneut gewertet)
  // Zurück aus der Durchsicht: Bild nur zusammensetzen, ohne erneute Explosion
  const back = () => {
    screen.querySelector('.region-art')?.classList.add('assemble');
    app.replaceChildren(screen);
  };
  const screen = el('section', { className: 'screen result' }, [
    // Regionen-Bild oben; neben dem Eintragsfeld kleiner, damit alles auf den Bildschirm passt
    withClass(regionArt(active.continent), entry.classList.contains('entry') ? 'small' : ''),
    el('p', { className: 'kicker' }, ['Ergebnis']),
    el('h1', {}, ['Geschafft!']),
    el('p', { className: 'score' }, [`${round.score} von ${total}`]),
    el('p', { className: 'lead' }, [
      (round.score === total ? 'Perfekt, alle richtig!' : 'Länder richtig erkannt') +
        (round.hints > 0 ? ` · ${round.hints} mit Hinweis` : ''),
    ]),
    el('p', { className: 'time' }, [`Zeit: ${formatTime(round.totalMs)}`]),
    record,
    entry,
    card('Neue Runde', 'again', newRound, 'primary', summary(active, pool(active).length)),
    ...(round.answers.length > 0
      ? [card('Antworten durchgehen', 'list', () => showReview(round, 0, back), 'secondary', 'Karte, Flagge und deine Antwort')]
      : []),
    // Freies Spiel: kein Weg zu den Einstellungen mehr, die liegen vom Start einen Tipp entfernt
    ...(activeRanked ? [card('Andere Rangliste', 'trophy', showRanked, 'secondary')] : []),
    practiceCard(round),
    card('Freunde herausfordern', 'flag', () => showChallengeCreate(active), 'secondary', 'Challenge mit diesen Einstellungen'),
    card('Zum Start', 'arrow', showStart, 'secondary'),
  ]);
  app.replaceChildren(screen);
}

// Durchsicht: jede Frage noch einmal mit Karte, Flagge und eigener Antwort, in Ruhe
function showReview(round: Round, i: number, back: () => void) {
  const question = round.questions[i];
  const chosen = round.answers[i] ?? null;
  const correct = chosen === question.country.code;
  const total = round.answers.length;
  const shape = outline(question.country);
  const url = flagUrl(question.country.code);
  const stage = el('div', { className: 'stage' }, [
    shape,
    ...(url ? [el('img', { className: 'flag-hint-image', src: url, alt: `Flagge von ${question.country.name}` })] : []),
  ]);
  mountContext(stage, shape, question, chosen, false);
  const picked = question.options.find((o) => o.code === chosen);
  const yours = chosen === null ? 'Zeit abgelaufen' : (picked?.name ?? '');
  // Vor und zurück gleichwertig nebeneinander
  const prev = el('button', { className: 'review-step', disabled: i === 0, onclick: () => showReview(round, i - 1, back) }, [
    '‹ Vorheriges Land',
  ]);
  const next =
    i + 1 < total
      ? el('button', { className: 'review-step', onclick: () => showReview(round, i + 1, back) }, ['Nächstes Land ›'])
      : el('button', { className: 'review-step', onclick: back }, ['Zum Ergebnis ›']);
  app.replaceChildren(
    el('section', { className: 'screen game review' }, [
      el('header', { className: 'status' }, [
        el('span', {}, [`Durchsicht · ${i + 1} von ${total}`]),
        el('span', { className: correct ? 'good' : 'bad' }, [correct ? 'Richtig' : 'Falsch']),
      ]),
      stage,
      el('div', { className: 'review-answer' }, [
        el('p', { className: 'review-country' }, [question.country.name]),
        ...(correct
          ? []
          : [el('p', { className: 'review-yours' }, chosen === null ? [yours] : ['Deine Antwort: ', el('s', {}, [yours])])]),
      ]),
      el('div', { className: 'review-nav' }, [prev, next]),
      ...(i + 1 < total ? [el('button', { className: 'text-button', onclick: back }, ['Zum Ergebnis'])] : []),
    ]),
  );
}

// ---------------------------------------------------------------------------
// Üben: eigene Fehler, zuletzt gespielte Länder, Länder der letzten Runde
// ---------------------------------------------------------------------------

const byCode = new Map(allCountries.map((c) => [c.code, c as Country]));
const toCountries = (codes: string[]) => codes.map((c) => byCode.get(c)).filter((c): c is Country => !!c);

function practiceSummary(): string {
  const open = mistakes(loadHistory(browserStore())).length + mistakes(loadHistory(browserStore(), CAPITAL_KEY)).length;
  return open ? `${open} Fehler zum Wiederholen` : 'Fehler und zuletzt gespielte Länder';
}

function startPractice(label: string, countries: Country[]) {
  if (countries.length === 0) return;
  active = { length: countries.length, continent: 'Welt', difficulty: 'schwer', tempo: 0 };
  activeRanked = undefined;
  activeChallenge = undefined;
  activePractice = { label, countries };
  showQuestion(createRoundFrom(countries, allCountries));
}

function practiceCard(round: Round) {
  const countries = round.questions.slice(0, round.answers.length).map((q) => q.country);
  return card('Diese Länder üben', 'again', () => startPractice('Diese Länder', countries), 'secondary', 'Gleiche Länder, neue Reihenfolge, zählt nicht');
}

function showPractice() {
  const history = loadHistory(browserStore());
  const open = toCountries(mistakes(history));
  const last20 = toCountries(recentCountries(history, 20));
  const last50 = toCountries(recentCountries(history, 50));
  const option = (label: string, countries: Country[], className: string, empty: string) =>
    countries.length
      ? card(label, 'play', () => startPractice(label, countries), className, `${countries.length} ${countries.length === 1 ? 'Land' : 'Länder'}`)
      : card(label, 'play', () => {}, `${className} disabled`, empty);
  const cards = [
    option('Meine Fehler', open, 'primary', history.length ? 'Gerade keine offenen Fehler' : 'Noch nichts gespielt'),
    option('Letzte 20 Länder', last20, 'secondary', 'Noch nichts gespielt'),
    option('Letzte 50 Länder', last50, 'secondary', 'Noch nichts gespielt'),
  ];
  // Hauptstädte mit eigenem Verlauf
  const capitalHistory = loadHistory(browserStore(), CAPITAL_KEY);
  const capitalOpen = toCountries(mistakes(capitalHistory));
  const capitalLast20 = toCountries(recentCountries(capitalHistory, 20));
  const capitalOption = (label: string, countries: Country[], className: string, empty: string) =>
    countries.length
      ? card(label, 'pin', () => startCapitalPractice(label, countries), className, `${countries.length} ${countries.length === 1 ? 'Land' : 'Länder'}`)
      : card(label, 'pin', () => {}, `${className} disabled`, empty);
  const capitalCards = capitalHistory.length
    ? [
        capitalOption('Meine Hauptstadt-Fehler', capitalOpen, 'secondary', 'Gerade keine offenen Fehler'),
        capitalOption('Letzte 20 Hauptstädte', capitalLast20, 'secondary', 'Noch nichts gespielt'),
      ]
    : [];
  [...cards, ...capitalCards].forEach((c) => c.classList.contains('disabled') && (c.disabled = true));
  app.replaceChildren(
    el('section', { className: 'screen practice' }, [
      el('p', { className: 'kicker' }, ['Üben']),
      el('h1', {}, ['Wiederholen hilft']),
      el('p', { className: 'lead' }, [
        'Übungsrunden zählen nicht für Rekord und Bestenliste. Ein Fehler gilt als gelernt, wenn du das Land zweimal hintereinander richtig hattest.',
      ]),
      ...cards,
      ...(capitalCards.length ? [el('h2', { className: 'practice-heading' }, ['Hauptstädte']), ...capitalCards] : []),
      el('button', { className: 'text-button', onclick: showStart }, ['Zurück']),
    ]),
  );
}

function showPracticeResult(round: Round, current: NonNullable<typeof activePractice>) {
  const total = round.questions.length;
  const open = mistakes(loadHistory(browserStore()));
  const back = () => {
    screen.querySelector('.region-art')?.classList.add('assemble');
    app.replaceChildren(screen);
  };
  const screen = el('section', { className: 'screen result' }, [
    withClass(regionArt('Welt'), 'small'),
    el('p', { className: 'kicker' }, [`Üben · ${current.label}`]),
    el('h1', {}, ['Geschafft!']),
    el('p', { className: 'score' }, [`${round.score} von ${total}`]),
    el('p', { className: 'lead' }, [open.length
        ? `Noch ${open.length} Fehler offen. Zweimal hintereinander richtig, dann gilt ein Land als gelernt.`
        : 'Keine offenen Fehler mehr!']),
    card('Antworten durchgehen', 'list', () => showReview(round, 0, back), 'secondary', 'Karte, Flagge und deine Antwort'),
    ...(open.length
      ? [card('Meine Fehler üben', 'again', () => startPractice('Meine Fehler', toCountries(open)), 'primary', `${open.length} Länder`)]
      : []),
    card('Nochmal dieselben Länder', 'again', () => startPractice(current.label, current.countries), 'secondary'),
    card('Zum Start', 'arrow', showStart, 'secondary'),
  ]);
  app.replaceChildren(screen);
}

// ---------------------------------------------------------------------------
// Hauptstädte: Lage auf der Karte (1 bis 4) und Name (A bis D)
// ---------------------------------------------------------------------------

// Hauptstadt-Daten (ca. 45 KB) erst laden, wenn jemand den Modus startet
let capitalTable: CapitalTable = {};
let capitalsLoading: Promise<void> | undefined;
function loadCapitals(): Promise<void> {
  capitalsLoading ??= import('./capitals.generated.json').then(
    (m) => void (capitalTable = (m.default ?? m) as unknown as CapitalTable),
    (e) => {
      capitalsLoading = undefined; // beim nächsten Tipp neu versuchen
      throw e;
    },
  );
  return capitalsLoading;
}
// Laufende Hauptstadt-Runde: mit welchen Einstellungen, beim Üben welche Länder
let activeCapital: { settings: Settings; practice?: { label: string; countries: Country[] } } = { settings: capitalSettings };
const capitalRecordKey = (s: Settings) => `hauptstadt|${recordKey(s)}`;

async function startCapitalRound(s: Settings) {
  if (!(await capitalsReady())) return;
  activeCapital = { settings: s };
  showCapitalQuestion(createCapitalRound(pool(s), capitalTable, { length: s.length }));
}

async function startCapitalPractice(label: string, countries: Country[]) {
  if (countries.length === 0 || !(await capitalsReady())) return;
  activeCapital = { settings: capitalSettings, practice: { label, countries } };
  showCapitalQuestion(createCapitalRoundFrom(countries, allCountries, capitalTable));
}

// Ohne Netz (Daten noch nicht im Cache) freundlich melden statt nichts zu tun
async function capitalsReady(): Promise<boolean> {
  try {
    await loadCapitals();
    return true;
  } catch {
    alertBox('Die Hauptstädte konnten nicht geladen werden. Prüfe die Verbindung und versuche es nochmal.');
    return false;
  }
}

function alertBox(text: string) {
  const box = el('p', { className: 'load-error', role: 'alert' }, [text]);
  app.querySelector('.load-error')?.remove();
  app.querySelector('.screen')?.append(box);
}

const inView = (c: City) => c.x >= 0 && c.x <= 1000 && c.y >= 0 && c.y <= 1000;

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, text?: string) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (text !== undefined) node.textContent = text;
  return node;
}

// Städtenamen neben den Punkten: je Name die Seite (rechts, links, oben, unten),
// die am wenigsten mit Punkten, schon gesetzten Namen und dem Bildrand kollidiert
type Box = [number, number, number, number];
const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
function placeLabels(items: { city: City; bold: boolean }[], dots: City[]): SVGTextElement[] {
  const R = 70;
  const taken: Box[] = dots.map((d) => [d.x - R, d.y - R, d.x + R, d.y + R]);
  return items.map(({ city: c, bold }) => {
    const w = c.name.length * (bold ? 36 : 33);
    const options: { x: number; y: number; anchor: string; box: Box }[] = [
      { x: c.x + 80, y: c.y + 22, anchor: 'start', box: [c.x + 76, c.y - 32, c.x + 80 + w, c.y + 40] },
      { x: c.x - 80, y: c.y + 22, anchor: 'end', box: [c.x - 80 - w, c.y - 32, c.x - 76, c.y + 40] },
      { x: c.x, y: c.y - 84, anchor: 'middle', box: [c.x - w / 2, c.y - 136, c.x + w / 2, c.y - 66] },
      { x: c.x, y: c.y + 126, anchor: 'middle', box: [c.x - w / 2, c.y + 74, c.x + w / 2, c.y + 144] },
    ];
    const cost = (o: (typeof options)[number]) =>
      taken.reduce((sum, t) => sum + overlap(o.box, t), 0) +
      (Math.max(0, -o.box[0]) + Math.max(0, o.box[2] - 1000) + Math.max(0, -o.box[1]) + Math.max(0, o.box[3] - 1000)) * 80;
    const best = options.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    // etwas Luft um jeden Namen, damit Nachbarn sich nicht berühren
    const [x0, y0, x1, y1] = best.box;
    taken.push([x0 - 14, y0 - 16, x1 + 14, y1 + 16]);
    return svgEl('text', { class: bold ? 'city-label capital' : 'city-label', x: best.x, y: best.y, 'text-anchor': best.anchor }, c.name);
  });
}

function checkMark(c: City): SVGGElement {
  const g = svgEl('g', { class: 'pt capital', transform: `translate(${c.x} ${c.y})` });
  g.append(svgEl('circle', { r: 68 }), svgEl('path', { d: 'M-28 0 l20 22 l38 -42' }));
  return g;
}

// Karte mit den vier Punkten. Vor der Antwort antippbar, danach mit Auflösung.
function drawCapitalMarkers(
  layer: SVGGElement,
  q: CapitalQuestion,
  state: { selected: number | null; reveal?: boolean },
  onpick?: (i: number) => void,
) {
  layer.replaceChildren();
  const isCapital = (c: City) => q.capitals.some((k) => k.name === c.name);
  if (!state.reveal) {
    q.points.forEach((p, i) => {
      const g = svgEl('g', {
        class: `pt choice${state.selected === i ? ' selected' : ''}`,
        transform: `translate(${p.x} ${p.y})`,
        role: 'button',
        tabindex: 0,
        'aria-label': `Punkt ${i + 1}`,
        'aria-pressed': String(state.selected === i),
      });
      // Größere unsichtbare Tippfläche, damit der Daumen trifft
      g.append(svgEl('circle', { class: 'hit', r: 100 }), svgEl('circle', { r: 68 }), svgEl('text', { y: 27 }, String(i + 1)));
      g.addEventListener('click', () => onpick?.(i));
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onpick?.(i);
        }
      });
      layer.append(g);
    });
    return;
  }
  const named: { city: City; bold: boolean }[] = [];
  q.points.forEach((p, i) => {
    if (isCapital(p)) return;
    const chosen = state.selected === i;
    const g = svgEl('g', { class: `pt${chosen ? ' wrong' : ' other'}`, transform: `translate(${p.x} ${p.y})` });
    g.append(svgEl('circle', { r: chosen ? 62 : 50 }));
    if (chosen) g.append(svgEl('path', { d: 'M-22 -22 l44 44 M22 -22 l-44 44' }));
    layer.append(g);
    if (p.name) named.push({ city: p, bold: false });
  });
  // Alle Hauptstädte mit Haken, auch eine zweite, die nicht zur Wahl stand
  const capitals = q.capitals.filter(inView);
  for (const c of capitals) layer.append(checkMark(c));
  layer.append(...placeLabels([...capitals.map((city) => ({ city, bold: true })), ...named], [...q.points, ...capitals]));
}

function showCapitalQuestion(round: CapitalRound) {
  if (capitalFinished(round)) return showCapitalResult(round);
  const q = round.questions[round.index];
  const practice = activeCapital.practice;
  const placeAsked = q.points.length > 0;
  let selectedPoint: number | null = null;
  let selectedName: number | null = null;
  let latest = round;
  const clock = startQuestionClock(() => performance.now());

  const shape = outline(q.country);
  shape.setAttribute('aria-label', `Umriss von ${q.country.name}`);
  const layer = svgEl('g', { class: 'markers' });
  shape.append(layer);
  const stage = el('div', { className: 'stage' }, [shape]);
  const url = flagUrl(q.country.code);

  const prompt = el('p', { className: placeAsked ? 'prompt' : 'prompt muted' }, [
    placeAsked ? 'Tippe auf die Hauptstadt (1–4) und wähle ihren Namen' : 'Kleiner Staat: nur den Namen wählen · 1 Punkt',
  ]);
  const feedback = el('p', { className: 'feedback', ariaLive: 'polite' });
  const info = el('p', { className: 'capital-info', hidden: true });
  const next = card('Weiter', 'arrow', () => {}, 'primary next');
  next.hidden = true;

  const buttons = q.names.map((c, i) =>
    card(c.name, 'ABCD'[i], () => pickName(i), 'option'),
  );

  const redraw = () => drawCapitalMarkers(layer, q, { selected: selectedPoint }, pickPoint);
  function pickPoint(i: number) {
    selectedPoint = i;
    redraw();
    if (selectedName !== null) evaluate();
  }
  function pickName(i: number) {
    selectedName = i;
    buttons.forEach((b, j) => b.classList.toggle('picked', j === i));
    if (!placeAsked || selectedPoint !== null) evaluate();
  }

  function evaluate() {
    const result = answerCapital(round, { point: selectedPoint, name: selectedName! }, clock.elapsed());
    latest = result.round;
    recordAnswer(browserStore(), q.country.code, fullyCorrect(result), CAPITAL_KEY);
    drawCapitalMarkers(layer, q, { selected: selectedPoint, reveal: true });
    prompt.hidden = true;
    buttons.forEach((button, i) => {
      button.disabled = true;
      button.classList.remove('picked');
      const c = q.names[i];
      if (q.capitals.some((k) => k.name === c.name)) button.classList.add('correct');
      else if (i === selectedName) button.classList.add('wrong');
      if (c.orig) button.querySelector('.label')!.append(el('small', { className: 'orig' }, [c.orig]));
    });
    const { placeCorrect, nameCorrect } = result;
    const all = nameCorrect && placeCorrect !== false;
    feedback.textContent = !placeAsked
      ? nameCorrect
        ? 'Richtig! +1'
        : 'Leider falsch.'
      : placeCorrect && nameCorrect
        ? 'Beides richtig! +2'
        : placeCorrect
          ? 'Lage richtig, Name falsch · +1'
          : nameCorrect
            ? 'Lage falsch, Name richtig · +1'
            : 'Leider beides falsch.';
    feedback.className = `feedback ${all ? 'good' : 'bad'}`;
    if (!all && !q.info) feedback.append(el('small', {}, [`Die Hauptstadt ist ${q.capital.name}.`]));
    if (q.info) {
      info.textContent = q.info;
      info.hidden = false;
    }
    const done = capitalFinished(result.round);
    next.querySelector('.label')!.textContent = done ? 'Zum Ergebnis' : 'Weiter';
    next.onclick = () => showCapitalQuestion(result.round);
    next.hidden = false;
    if (done) abort.hidden = true;
    next.focus();
  }

  const abort = el('button', { className: 'text-button abort', onclick: showStart }, ['Quiz abbrechen']);
  abort.hidden = !!round.endless;
  redraw();

  app.replaceChildren(
    el('section', { className: 'screen game capitals' }, [
      ...(practice ? [el('p', { className: 'badge' }, [`Üben · ${practice.label}`])] : []),
      el('header', { className: 'status' }, [
        el('span', {}, [round.endless ? `Frage ${round.index + 1}` : `Frage ${round.index + 1} von ${round.questions.length}`]),
        el('span', {}, [`${round.score} ${round.score === 1 ? 'Punkt' : 'Punkte'}`]),
      ]),
      el('div', { className: 'country-title' }, [
        ...(url ? [el('img', { src: url, alt: `Flagge von ${q.country.name}` })] : []),
        el('span', {}, [q.country.name]),
      ]),
      stage,
      prompt,
      el('div', { className: 'options' }, buttons),
      feedback,
      info,
      next,
      abort,
      ...(round.endless
        ? [el('button', { className: 'text-button', onclick: () => finishCapital(endCapitalRound(latest)) }, ['Runde beenden'])]
        : []),
    ]),
  );
}

function finishCapital(round: CapitalRound) {
  if (round.questions.length === 0) return showStart();
  showCapitalResult(round);
}

function capitalRecordText(entry: RecordEntry): string {
  return `${entry.score} von ${entry.total} Punkten`;
}

const capitalMistakes = () => toCountries(mistakes(loadHistory(browserStore(), CAPITAL_KEY)));

function showCapitalResult(round: CapitalRound) {
  const { settings: s, practice } = activeCapital;
  const asked = round.questions.length;
  const open = capitalMistakes();
  let record: HTMLElement | undefined;
  if (!practice) {
    const update = submitResult(browserStore(), capitalRecordKey(s), { score: round.score, total: round.possible, ms: round.totalMs });
    record = update.isNew
      ? el('p', { className: 'record new' }, [
          el('span', {}, [update.previous ? 'Neuer Rekord!' : 'Dein erster Rekord']),
          update.previous ? `Bisher: ${capitalRecordText(update.previous)}` : summary(s, pool(s).length),
        ])
      : el('p', { className: 'record' }, [el('span', {}, ['Dein Rekord']), capitalRecordText(update.best)]);
  }
  const parts = [
    ...(round.placeAsked ? [`Lage ${round.placeRight} von ${round.placeAsked}`] : []),
    `Name ${round.nameRight} von ${asked}`,
  ];
  const countries = round.questions.slice(0, round.answers.length).map((q) => q.country);
  app.replaceChildren(
    el('section', { className: 'screen result' }, [
      withClass(regionArt(practice ? 'Welt' : s.continent), 'small'),
      el('p', { className: 'kicker' }, [practice ? `Hauptstädte üben · ${practice.label}` : 'Hauptstädte']),
      el('h1', {}, ['Geschafft!']),
      el('p', { className: 'score' }, [`${round.score} von ${round.possible}`]),
      el('p', { className: 'lead' }, [round.score === round.possible ? 'Perfekt, alles richtig!' : 'Punkte']),
      el('p', { className: 'time' }, [parts.join(' · ')]),
      ...(record ? [record] : []),
      practice
        ? card('Nochmal dieselben Länder', 'again', () => startCapitalPractice(practice.label, practice.countries), 'primary')
        : card('Neue Runde', 'again', () => startCapitalRound(s), 'primary', summary(s, pool(s).length)),
      ...(open.length
        ? [card('Meine Hauptstadt-Fehler üben', 'again', () => startCapitalPractice('Meine Fehler', open), 'secondary', `${open.length} ${open.length === 1 ? 'Land' : 'Länder'}`)]
        : []),
      ...(practice
        ? []
        : [card('Diese Länder üben', 'again', () => startCapitalPractice('Diese Länder', countries), 'secondary', 'Gleiche Länder, neue Reihenfolge, zählt nicht')]),
      card('Zum Start', 'arrow', showStart, 'secondary'),
    ]),
  );
}

// ---------------------------------------------------------------------------
// Challenges per Link
// ---------------------------------------------------------------------------

const challengeLink = (id: string) => `${location.origin}${location.pathname}?c=${id}`;

function rememberName(name: string) {
  try {
    browserStore()?.setItem(NAME_KEY, name);
  } catch {
    // ohne Speicher eben nicht merken
  }
}

function textInput(value: string, placeholder: string, label: string, max: number) {
  return el('input', { type: 'text', value, maxLength: max * 2, placeholder, ariaLabel: label });
}

// Challenge anlegen, optional mit den Einstellungen der gerade gespielten Runde
function showChallengeCreate(from?: Settings) {
  const setup = {
    region: from?.continent ?? 'Welt',
    laender: CHALLENGE_LENGTHS.reduce((best, n) =>
      typeof from?.length === 'number' && Math.abs(n - from.length) < Math.abs(best - from.length) ? n : best,
    10 as number),
    tempo: from?.tempo ?? 0,
    gleich: true,
    versuche: 1 as number,
  };
  loadBlockedWords();
  const title = textInput('Länder-Challenge', 'Name der Challenge', 'Name der Challenge', TITLE_MAX);
  const name = textInput(rememberedName(), 'Dein Name', 'Dein Name', NAME_MAX);
  const message = el('p', { className: 'form-message', ariaLive: 'polite' });
  const choices = el('div', { className: 'challenge-choices' });
  const render = () =>
    choices.replaceChildren(
      el('h2', {}, ['Region']),
      chips(
        CONTINENTS.map((c) => ({ label: c === 'Welt' ? 'Ganze Welt' : c, value: c })),
        (v) => setup.region === v,
        (v) => ((setup.region = v), render()),
      ),
      el('h2', {}, ['Anzahl Länder']),
      chips(
        CHALLENGE_LENGTHS.map((n) => ({ label: String(n), value: n as number })),
        (v) => setup.laender === v,
        (v) => ((setup.laender = v), render()),
      ),
      el('h2', {}, ['Tempo']),
      chips(
        TEMPOS.map((t) => ({ label: t === 0 ? 'Ohne Limit' : `${t} s`, value: t })),
        (v) => setup.tempo === v,
        (v) => ((setup.tempo = v), render()),
      ),
      el('h2', {}, ['Länder']),
      chips(
        [
          { label: 'Gleich für alle', value: true },
          { label: 'Zufällig', value: false },
        ],
        (v) => setup.gleich === v,
        (v) => ((setup.gleich = v), render()),
      ),
      el('h2', {}, ['Versuche']),
      chips(
        CHALLENGE_ATTEMPTS.map((n) => ({ label: String(n), value: n as number })),
        (v) => setup.versuche === v,
        (v) => ((setup.versuche = v), render()),
      ),
      el('p', { className: 'hint' }, [
        setup.gleich
          ? 'Alle bekommen dieselben Länder und Antworten, nur in anderer Reihenfolge. Bei mehreren Versuchen hat jeder Versuch eigene Länder, für alle gleich.'
          : 'Jede Runde zieht die Länder neu aus der Region.',
      ]),
    );
  render();

  let sending = false;
  const create = async () => {
    if (sending) return;
    const t = checkName(title.value, TITLE_MAX, 'Namen für die Challenge');
    const n = checkName(name.value);
    if (!t.ok) return void (message.textContent = t.message);
    if (!n.ok) return void (message.textContent = n.message);
    sending = true;
    message.textContent = 'Wird angelegt …';
    const challengeSetup: ChallengeSetup = {
      titel: t.name,
      ersteller: n.name,
      region: setup.region,
      laender: setup.laender,
      tempo: setup.tempo,
      versuche: setup.versuche,
      fragen: setup.gleich
        ? fixQuestions(pool(challengeSettings({ region: setup.region, laender: setup.laender, tempo: setup.tempo })), setup.laender, setup.versuche)
        : null,
    };
    try {
      const challenge = await createChallenge(challengeSetup, playerId(browserStore()));
      rememberChallenge(browserStore(), challenge.id, true);
      rememberName(n.name);
      showChallengeCreated(challenge);
    } catch (e) {
      message.textContent = e instanceof LeaderboardError ? e.message : 'Das hat leider nicht geklappt.';
      sending = false;
    }
  };

  app.replaceChildren(
    el('section', { className: 'screen settings challenge-create' }, [
      el('p', { className: 'kicker' }, ['Challenge']),
      el('h1', {}, ['Freunde herausfordern']),
      el('div', { className: 'entry' }, [
        el('label', { className: 'entry-label' }, ['Name der Challenge', title]),
        el('label', { className: 'entry-label' }, ['Dein Name', name]),
      ]),
      choices,
      message,
      card('Challenge erstellen', 'flag', create, 'primary', 'Danach bekommst du den Link'),
      el('button', { className: 'text-button', onclick: showStart }, ['Zurück']),
    ]),
  );
}

async function shareChallenge(challenge: Challenge, status: HTMLElement) {
  const url = challengeLink(challenge.id);
  const text = `${challenge.ersteller} fordert dich heraus: ${challenge.titel} im Länderquiz. Erkennst du die Länder am Umriss?`;
  try {
    if (navigator.share) {
      await navigator.share({ title: challenge.titel, text, url });
      return;
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return; // Teilen abgebrochen
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    status.textContent = 'Link kopiert. Füge ihn in WhatsApp oder eine Mail ein.';
  } catch {
    status.textContent = 'Kopieren ging nicht. Markiere den Link oben und kopiere ihn.';
  }
}

function showChallengeCreated(challenge: Challenge) {
  const status = el('p', { className: 'form-message center', ariaLive: 'polite' });
  const link = el('input', { type: 'text', value: challengeLink(challenge.id), readOnly: true, ariaLabel: 'Link zur Challenge' });
  link.onfocus = () => link.select();
  history.replaceState(null, '', `?c=${challenge.id}`);
  app.replaceChildren(
    el('section', { className: 'screen challenge' }, [
      el('p', { className: 'kicker' }, ['Challenge erstellt']),
      el('h1', {}, [challenge.titel]),
      el('ul', { className: 'conditions' }, conditions(challenge).map((c) => el('li', {}, [c]))),
      el('div', { className: 'entry' }, [link]),
      card('Link teilen', 'arrow', () => shareChallenge(challenge, status), 'primary', 'WhatsApp, Mail oder kopieren'),
      status,
      card('Selbst spielen', 'play', () => showChallengeInvite(challenge), 'secondary'),
      pushInvite(),
      el('button', { className: 'text-button', onclick: leaveChallenge }, ['Zum Start']),
    ]),
  );
}

function leaveChallenge() {
  history.replaceState(null, '', location.pathname);
  showStart();
}

async function openChallenge(id: string) {
  app.replaceChildren(el('section', { className: 'screen challenge' }, [el('p', { className: 'lead center' }, ['Challenge wird geladen …'])]));
  try {
    const challenge = await fetchChallenge(id);
    if (challenge) return showChallengeInvite(challenge);
    app.replaceChildren(
      el('section', { className: 'screen challenge' }, [
        el('h1', {}, ['Challenge nicht gefunden']),
        el('p', { className: 'lead' }, ['Der Link ist unvollständig oder die Challenge wurde gelöscht.']),
        card('Zum Start', 'arrow', leaveChallenge, 'primary'),
      ]),
    );
  } catch (e) {
    app.replaceChildren(
      el('section', { className: 'screen challenge' }, [
        el('h1', {}, ['Gerade nicht erreichbar']),
        el('p', { className: 'lead' }, [e instanceof LeaderboardError ? e.message : 'Die Challenge konnte nicht geladen werden.']),
        card('Nochmal versuchen', 'again', () => openChallenge(id), 'primary'),
        el('button', { className: 'text-button', onclick: leaveChallenge }, ['Zum Start']),
      ]),
    );
  }
}

// Einladung: wer fordert heraus, unter welchen Bedingungen, wie viele Versuche sind übrig
function showChallengeInvite(challenge: Challenge) {
  history.replaceState(null, '', `?c=${challenge.id}`);
  rememberChallenge(browserStore(), challenge.id);
  const used = attemptsUsed(browserStore(), challenge.id);
  const left = challenge.versuche - used;
  loadBlockedWords();
  const name = textInput(rememberedName(), 'Dein Name', 'Dein Name für die Rangliste', NAME_MAX);
  const message = el('p', { className: 'form-message', ariaLive: 'polite' });
  const start = () => {
    const n = checkName(name.value);
    if (!n.ok) return void (message.textContent = n.message);
    rememberName(n.name);
    startChallenge(challenge, n.name);
  };
  name.onkeydown = (ev) => {
    if (ev.key === 'Enter') start();
  };
  app.replaceChildren(
    el('section', { className: 'screen challenge' }, [
      el('p', { className: 'kicker' }, ['Challenge']),
      el('h1', {}, [`${challenge.ersteller} fordert dich heraus`]),
      el('p', { className: 'lead' }, [challenge.titel]),
      el('ul', { className: 'conditions' }, conditions(challenge).map((c) => el('li', {}, [c]))),
      ...(left > 0
        ? [
            el('div', { className: 'entry' }, [el('label', { className: 'entry-label' }, ['Dein Name', name]), message]),
            card(
              used === 0 ? 'Los geht’s' : `Versuch ${used + 1} von ${challenge.versuche}`,
              'play',
              start,
              'primary',
              left === 1 ? 'Dein letzter Versuch' : `Noch ${left} Versuche`,
            ),
          ]
        : [el('p', { className: 'hint center' }, ['Du hast alle Versuche gespielt.'])]),
      card('Rangliste ansehen', 'list', () => showChallengeBoard(challenge), 'secondary'),
      el('button', { className: 'text-button', onclick: leaveChallenge }, ['Zum Start']),
    ]),
  );
}

function startChallenge(challenge: Challenge, name: string) {
  const attempt = useAttempt(browserStore(), challenge.id);
  active = challengeSettings(challenge);
  activeRanked = undefined;
  activeChallenge = { challenge, attempt, name };
  showQuestion(challengeRound(challenge, attempt, allCountries));
}

function showChallengeResult(round: Round, current: NonNullable<typeof activeChallenge>) {
  const { challenge, attempt, name } = current;
  const total = round.questions.length;
  const left = challenge.versuche - attemptsUsed(browserStore(), challenge.id);
  const status = el('p', { className: 'form-message center', ariaLive: 'polite' }, ['Ergebnis wird eingetragen …']);
  // Zurück aus der Durchsicht: Bild nur zusammensetzen, ohne erneute Explosion
  const back = () => {
    screen.querySelector('.region-art')?.classList.add('assemble');
    app.replaceChildren(screen);
  };
  const screen = el('section', { className: 'screen result' }, [
    withClass(regionArt(challenge.region), 'small'),
    el('p', { className: 'kicker' }, [`Challenge · ${challenge.titel}`]),
    el('h1', {}, ['Geschafft!']),
    el('p', { className: 'score' }, [`${round.score} von ${total}`]),
    el('p', { className: 'time' }, [`Zeit: ${formatTime(round.totalMs)}`]),
    status,
    card('Rangliste der Challenge', 'list', () => showChallengeBoard(challenge, back), 'primary'),
    card('Antworten durchgehen', 'list', () => showReview(round, 0, back), 'secondary', 'Karte, Flagge und deine Antwort'),
    ...(left > 0
      ? [card('Nächster Versuch', 'again', () => startChallenge(challenge, name), 'secondary', left === 1 ? 'Dein letzter Versuch' : `Noch ${left} Versuche`)]
      : []),
    practiceCard(round),
    card('Challenge teilen', 'flag', () => shareChallenge(challenge, status), 'secondary'),
    pushInvite(),
    // Zum Start, eigene Einstellungen fürs freie Spiel bleiben unverändert
    card('Zum Start', 'arrow', leaveChallenge, 'secondary'),
  ]);
  app.replaceChildren(screen);
  submitChallengeResult({
    challenge_id: challenge.id,
    spieler: playerId(browserStore()),
    name,
    versuch: attempt,
    richtige: round.score,
    zeit_ms: round.totalMs,
  })
    .then(() => (status.textContent = 'Eingetragen!'))
    .catch((e) => (status.textContent = e instanceof LeaderboardError ? e.message : 'Eintragen hat nicht geklappt.'));
}

async function showChallengeBoard(challenge: Challenge, back?: () => void) {
  const list = el('ol', { className: 'board' });
  const status = el('p', { className: 'lead center' }, ['Lädt …']);
  const me = playerId(browserStore());
  app.replaceChildren(
    el('section', { className: 'screen leaderboard' }, [
      el('p', { className: 'kicker' }, ['Challenge']),
      el('h1', {}, [challenge.titel]),
      regionArt(challenge.region, true),
      el('p', { className: 'lead' }, [`von ${challenge.ersteller} · ${conditions(challenge).slice(0, 2).join(' · ')}`]),
      status,
      list,
      card('Challenge teilen', 'flag', () => shareChallenge(challenge, status), 'secondary'),
      back
        ? el('button', { className: 'text-button', onclick: back }, ['Zurück'])
        : el('button', { className: 'text-button', onclick: () => showChallengeInvite(challenge) }, ['Zurück']),
    ]),
  );
  try {
    const entries = await fetchChallengeResults(challenge.id);
    status.remove();
    if (entries.length === 0) {
      list.replaceWith(el('p', { className: 'lead center' }, ['Noch niemand hat gespielt.']));
      return;
    }
    list.append(
      ...entries.map((entry, i) =>
        el('li', { className: entry.spieler === me ? 'mine' : '' }, [
          el('span', { className: 'rank' }, [`${i + 1}.`]),
          nameWithDate(entry.name, entry.created_at),
          el('span', { className: 'points' }, [`${entry.richtige}/${challenge.laender}`]),
          el('span', { className: 'ms' }, [formatTime(entry.zeit_ms)]),
        ]),
      ),
    );
  } catch (e) {
    status.textContent = e instanceof LeaderboardError ? e.message : 'Die Rangliste konnte nicht geladen werden.';
  }
}

// ---------------------------------------------------------------------------
// Meine Challenges: alles, was dieses Gerät erstellt, geöffnet oder gespielt hat
// ---------------------------------------------------------------------------

// Gemerkte Challenges plus solche, die vor dieser Liste schon gespielt wurden
function myKnownChallenges(extraIds: string[] = []): KnownChallenge[] {
  const known = knownChallenges(browserStore());
  let keys: string[] = [];
  try {
    keys = Object.keys(localStorage);
  } catch {
    // ohne Speicher nur, was der Server kennt
  }
  const ids = new Set(known.map((k) => k.id));
  const extra = [...idsFromAttemptKeys(keys), ...extraIds].filter((id) => !ids.has(id) && ids.add(id));
  return [...known, ...extra.map((id) => ({ id, eigene: false, at: 0 }))];
}

const attemptsText = (n: number) => (n === 1 ? '1 Versuch' : `${n} Versuche`);

function myChallengeCard(s: ChallengeStatus, open: boolean, fresh: Neuigkeit[] = []) {
  const c = s.challenge;
  const by = s.eigene ? 'von dir' : `von ${c.ersteller}`;
  const place = s.rank ? `Platz ${s.rank} von ${s.players} · ${s.best!.richtige}/${c.laender}` : '';
  const sub = open
    ? [by, place, s.rank ? `noch ${attemptsText(s.left)}` : `${attemptsText(s.left)} offen`]
    : [by, place || 'kein Ergebnis eingetragen'];
  const result = card(
    c.titel,
    open ? 'play' : 'trophy',
    () => {
      // Angesehen: die Neuigkeiten dazu gelten als gelesen
      if (fresh.length) markRead(browserStore(), fresh.map((n) => n.id));
      return open ? showChallengeInvite(c) : showChallengeBoard(c, showMyChallenges);
    },
    `secondary${fresh.length ? ' has-news' : ''}`,
    sub.filter(Boolean).join(' · '),
  );
  // Rot markiert: neueste ungelesene Neuigkeit
  if (fresh.length) {
    result.querySelector('.icon')!.append(el('span', { className: 'count dot' }));
    result.querySelector('.label')!.append(el('small', { className: 'news-text' }, [fresh[0].text]));
  }
  return result;
}

// Ältere eigene Challenges einmal pro Besuch diesem Gerät zuordnen (sonst kämen keine Neuigkeiten)
const claimed = new Set<string>();
function claimOwnChallenges(known: KnownChallenge[], me: string) {
  for (const k of known) {
    if (!k.eigene || claimed.has(k.id)) continue;
    claimed.add(k.id);
    claimChallenge(k.id, me).catch(() => claimed.delete(k.id));
  }
}

async function showMyChallenges() {
  history.replaceState(null, '', location.pathname);
  const content = el('div', { className: 'my-challenges' }, [el('p', { className: 'lead center' }, ['Lädt …'])]);
  app.replaceChildren(
    el('section', { className: 'screen my-challenges-screen' }, [
      el('p', { className: 'kicker' }, ['Challenges']),
      el('h1', {}, ['Meine Challenges']),
      content,
      card('Neue Challenge', 'flag', () => showChallengeCreate(), 'secondary', 'Freunde herausfordern'),
      el('button', { className: 'text-button', onclick: showStart }, ['Zurück']),
    ]),
  );
  const store = browserStore();
  const me = playerId(store);
  try {
    const played = await playedChallengeIds(me).catch(() => []);
    const known = myKnownChallenges(played);
    const ids = known.map((k) => k.id);
    claimOwnChallenges(known, me);
    const [challenges, results] = await Promise.all([fetchChallenges(ids), fetchAllResults(ids), newsLoaded ? news : loadNews()]);
    const { offen, gespielt } = overview(known, challenges, results, me, (id) => attemptsUsed(store, id));
    const fresh = unreadByChallenge(news, loadGelesen(store));
    const section = (title: string, list: ChallengeStatus[], open: boolean, empty: string) => [
      el('h2', { className: 'section-title' }, [title]),
      ...(list.length
        ? list.map((s) => myChallengeCard(s, open, fresh.get(s.challenge.id)))
        : [el('p', { className: 'hint' }, [empty])]),
    ];
    content.replaceChildren(
      ...section('Offen', offen, true, 'Gerade keine offene Challenge.'),
      ...section('Gespielt', gespielt, false, 'Noch keine Challenge zu Ende gespielt.'),
      el('p', { className: 'hint' }, ['Die Liste gilt für dieses Gerät und diesen Browser.']),
    );
  } catch (e) {
    content.replaceChildren(
      el('p', { className: 'lead center' }, [e instanceof LeaderboardError ? e.message : 'Die Challenges konnten nicht geladen werden.']),
      card('Nochmal versuchen', 'again', showMyChallenges, 'primary'),
    );
  }
}

// Einstieg: mit ?c=… direkt zur Challenge, sonst Startbildschirm.
// Aus Push-Nachrichten: ?c=…&rangliste (Rangliste der Challenge), ?bestenliste=Welt, ?neuigkeiten (Glocke)
const params = new URLSearchParams(location.search);
const challengeId = params.get('c');
const boardMode = RANKED.find((m) => m.modus === params.get('bestenliste'));
if (challengeId && params.has('rangliste')) {
  history.replaceState(null, '', `?c=${challengeId}`);
  void openChallengeBoard(challengeId);
} else if (challengeId) openChallenge(challengeId);
else if (boardMode) {
  history.replaceState(null, '', location.pathname);
  void showLeaderboard(boardMode);
} else {
  if (params.has('neuigkeiten')) history.replaceState(null, '', location.pathname);
  showStart();
  const bell = app.querySelector<HTMLElement>('.bell-btn');
  if (params.has('neuigkeiten') && bell) {
    bell.hidden = false;
    void showNewsPanel(bell);
  }
}
// Bestehendes Push-Abo auffrischen (Endpunkte können sich ändern)
void refreshPush(playerId(browserStore()));
