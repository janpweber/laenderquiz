// „App installieren“: Chrome meldet mit beforeinstallprompt, dass die App installierbar ist.
// Wir merken uns das Ereignis und zeigen dann am Ende der Startseite ein dezentes Angebot.

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let pending: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

window.addEventListener('beforeinstallprompt', (event) => {
  // Chromes eigenen Hinweis unterdrücken, wir bieten es selbst an
  event.preventDefault();
  pending = event as InstallPromptEvent;
  notify();
});

window.addEventListener('appinstalled', () => {
  pending = null;
  notify();
});

/** Installieren ist gerade möglich (Handy bietet es an, App läuft nicht schon installiert). */
export function canInstall(): boolean {
  return pending !== null && !matchMedia('(display-mode: standalone)').matches;
}

/** Ruft den Installationsdialog des Browsers auf. Danach gibt es kein Angebot mehr. */
export async function install(): Promise<void> {
  const event = pending;
  if (!event) return;
  pending = null;
  await event.prompt();
  notify();
  // Bei Ablehnung schickt Chrome später ggf. ein neues beforeinstallprompt
  await event.userChoice;
}

/** Meldet Änderungen (Angebot kommt oder fällt weg). */
export function onInstallChange(fn: () => void): void {
  listeners.add(fn);
}
