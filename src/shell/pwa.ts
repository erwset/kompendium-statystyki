/**
 * Aplikacja offline (PWA): rejestracja service workera (dist/sw.js z build/swPlugin.ts) i mały pasek
 * na dole ekranu z postępem pobierania, informacją o nowej wersji i przyciskiem instalacji.
 * Działa tylko w zbudowanej wersji (w trybie deweloperskim service worker przeszkadzałby w pracy).
 * DOM tylko przez h() i textContent.
 */
import { h } from '../engine/dom';
import { fmtInt } from '../engine/format';

/** Zapamiętane „kompendium działa offline” — komunikat „Gotowe” pokazuje się raz. */
const OFFLINE_KEY = 'kompendium.offline';
/** Zapamiętana odmowa instalacji — przycisk „Zainstaluj aplikację” więcej się nie pokazuje. */
const INSTALL_KEY = 'kompendium.instalacja.odmowa';
/** Jak długo widać komunikat „Gotowe”. */
const DONE_MS = 5000;
/** Jak długo widać komunikat o nieudanym pobieraniu. */
const FAIL_MS = 8000;
/** Najrzadziej co tyle sprawdzamy nową wersję po powrocie do karty (aplikacja z # nie przeładowuje strony). */
const UPDATE_CHECK_MS = 60 * 60 * 1000;

/** Wiadomości od service workera (treść sw.js w build/swCore.ts). */
export type SwMessage = { type: 'postep'; zrobione: number; wszystkie: number } | { type: 'gotowe' };

/** Sprawdza kształt wiadomości; wszystko inne odrzuca (null). */
export function parseSwMessage(data: unknown): SwMessage | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  if (d.type === 'gotowe') return { type: 'gotowe' };
  if (d.type !== 'postep') return null;
  const done = d.zrobione;
  const all = d.wszystkie;
  if (typeof done !== 'number' || typeof all !== 'number') return null;
  if (!Number.isInteger(done) || !Number.isInteger(all) || done < 0 || all < 1 || done > all) return null;
  return { type: 'postep', zrobione: done, wszystkie: all };
}

/** „z 1 pliku”, „z 412 plików” — po „z” dopełniacz: liczba pojedyncza tylko dla 1. */
function filesWord(n: number): string {
  return n === 1 ? 'pliku' : 'plików';
}

/** Tekst postępu: „Pobieram do offline: 120 z 412 plików”; przy aktualizacji „Pobieram nową wersję: …”. */
export function progressText(done: number, all: number, update = false): string {
  const head = update ? 'Pobieram nową wersję' : 'Pobieram do offline';
  return `${head}: ${fmtInt(done)} z ${fmtInt(all)} ${filesWord(all)}`;
}

export const DONE_TEXT = 'Gotowe: kompendium działa bez internetu ✓';

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // magazyn zablokowany: komunikat może pokazać się ponownie, nic poza tym
  }
}

/** Zdarzenie Chrome przed instalacją aplikacji (nie ma go w typach DOM). */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** Pojemnik na paski przy dolnej krawędzi; pusty jest niewidoczny (CSS :empty). */
class Dock {
  private el: HTMLElement | null = null;

  private root(): HTMLElement {
    if (!this.el) {
      this.el = h('div', { class: 'pwa-dock' });
      document.body.appendChild(this.el);
    }
    return this.el;
  }

  add(row: HTMLElement): void {
    if (!row.isConnected) this.root().appendChild(row);
  }

  remove(row: HTMLElement | null): void {
    row?.remove();
  }
}

export function initPwa(): void {
  if (!import.meta.env.PROD) return;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const dock = new Dock();
  setupInstallPrompt(dock);
  const start = (): void => {
    void setupServiceWorker(dock);
  };
  // rejestracja po załadowaniu strony: pobieranie całości nie konkuruje z pierwszym wyświetleniem
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
}

async function setupServiceWorker(dock: Dock): Promise<void> {
  const sw = navigator.serviceWorker;
  const swUrl = new URL('./sw.js', window.location.href).href;
  let reloading = false;

  // --- pasek postępu / „Gotowe” ---
  const statusText = h('span', { class: 'pwa-text' });
  const statusBar = h('progress', { class: 'pwa-progress', max: 1, value: 0 });
  const statusRow = h('div', { class: 'pwa-row', role: 'status', 'aria-live': 'polite' }, statusText, statusBar);
  let hideTimer = 0;

  const hideStatusLater = (ms: number): void => {
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => dock.remove(statusRow), ms);
  };

  const onMessage = (ev: MessageEvent): void => {
    // ten sam adres (np. github.io) może mieć workery innych aplikacji — słuchamy tylko własnego
    const source = ev.source;
    if (!(source instanceof ServiceWorker) || source.scriptURL !== swUrl) return;
    const msg = parseSwMessage(ev.data);
    if (!msg) return;
    const update = read(OFFLINE_KEY) === '1';
    if (msg.type === 'postep') {
      window.clearTimeout(hideTimer);
      statusText.textContent = progressText(msg.zrobione, msg.wszystkie, update);
      statusBar.max = msg.wszystkie;
      statusBar.value = msg.zrobione;
      statusBar.hidden = false;
      dock.add(statusRow);
      return;
    }
    if (update) {
      dock.remove(statusRow); // nowa wersja pobrana; o odświeżeniu mówi osobny pasek
      return;
    }
    write(OFFLINE_KEY, '1');
    statusText.textContent = DONE_TEXT;
    statusBar.hidden = true;
    dock.add(statusRow);
    hideStatusLater(DONE_MS);
  };
  sw.addEventListener('message', onMessage);
  sw.startMessages();

  // --- pasek „Jest nowa wersja” ---
  const updateButton = h('button', { type: 'button', class: 'pwa-btn' }, 'Odśwież');
  const updateRow = h(
    'div',
    { class: 'pwa-row pwa-row--update', role: 'status', 'aria-live': 'polite' },
    h('span', { class: 'pwa-text' }, 'Jest nowa wersja —'),
    updateButton,
  );
  let waitingWorker: ServiceWorker | null = null;
  updateButton.addEventListener('click', () => {
    if (!waitingWorker) return;
    reloading = true;
    updateButton.disabled = true;
    updateButton.textContent = 'Odświeżam…';
    waitingWorker.postMessage({ type: 'aktualizuj' });
  });
  const showUpdate = (worker: ServiceWorker): void => {
    waitingWorker = worker;
    dock.add(updateRow);
  };
  sw.addEventListener('controllerchange', () => {
    // przy pierwszej instalacji worker przejmuje stronę sam (clients.claim) — wtedy bez przeładowania
    if (reloading) window.location.reload();
  });

  const track = (worker: ServiceWorker): void => {
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && sw.controller) showUpdate(worker);
      if (worker.state === 'redundant' && statusRow.isConnected && !statusBar.hidden) {
        statusText.textContent = 'Nie udało się pobrać wszystkiego — spróbuję przy następnym otwarciu.';
        statusBar.hidden = true;
        hideStatusLater(FAIL_MS);
      }
    });
  };

  let reg: ServiceWorkerRegistration;
  try {
    reg = await sw.register('./sw.js', { scope: './' });
  } catch (err) {
    console.warn('Nie udało się włączyć trybu offline:', err);
    return;
  }

  // strona już pod kontrolą workera, a znacznik nie zapisany (np. instalacja skończyła się w tle) — zapisujemy po cichu
  if (sw.controller && read(OFFLINE_KEY) !== '1') write(OFFLINE_KEY, '1');

  if (reg.waiting && sw.controller) showUpdate(reg.waiting);
  if (reg.installing) track(reg.installing);
  reg.addEventListener('updatefound', () => {
    if (reg.installing) track(reg.installing);
  });

  let lastCheck = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - lastCheck < UPDATE_CHECK_MS) return;
    lastCheck = Date.now();
    reg.update().catch(() => {
      // bez internetu sprawdzimy następnym razem
    });
  });
}

function setupInstallPrompt(dock: Dock): void {
  let deferred: BeforeInstallPromptEvent | null = null;

  const installButton = h('button', { type: 'button', class: 'pwa-btn' }, 'Zainstaluj aplikację');
  const closeButton = h(
    'button',
    { type: 'button', class: 'pwa-btn pwa-btn--close', 'aria-label': 'Nie pokazuj więcej', title: 'Nie pokazuj więcej' },
    '✕',
  );
  const installRow = h(
    'div',
    { class: 'pwa-row', role: 'region', 'aria-label': 'Instalacja aplikacji' },
    h('span', { class: 'pwa-text' }, 'Kompendium jako aplikacja, także bez internetu.'),
    installButton,
    closeButton,
  );

  installButton.addEventListener('click', () => {
    const ev = deferred;
    deferred = null;
    dock.remove(installRow);
    if (!ev) return;
    void ev
      .prompt()
      .then(() => ev.userChoice)
      .then((choice) => {
        if (choice.outcome === 'dismissed') write(INSTALL_KEY, '1');
      })
      .catch(() => {
        // okno instalacji nie otworzyło się — przycisk wróci przy następnym zdarzeniu
      });
  });
  closeButton.addEventListener('click', () => {
    write(INSTALL_KEY, '1');
    deferred = null;
    dock.remove(installRow);
  });

  window.addEventListener('beforeinstallprompt', (ev) => {
    ev.preventDefault();
    if (read(INSTALL_KEY) === '1') return;
    deferred = ev as BeforeInstallPromptEvent;
    dock.add(installRow);
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    dock.remove(installRow);
  });
}
