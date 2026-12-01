/**
 * Strona startowa: czym jest kompendium, narzędzia przekrojowe (src/shell/toolsPage.ts), wszystkie dostępne
 * (zbudowane) lekcje pogrupowane częściami w kolejności spisu treści (src/lessons/registry.ts) z postępem,
 * krótka instrukcja obsługi i prośba o uwagi.
 */
import type { ProgressStore } from '../engine/types';
import { entriesOfPart, parts, type RegistryEntry } from '../lessons/registry';
import { h } from '../engine/dom';
import { lessonHash, TOOLS_HASH } from './router';
import { toolCards } from './toolsPage';

export interface HomeOptions {
  progress: ProgressStore;
  isAvailable(lessonId: string): boolean;
}

/** Dostępne lekcje pogrupowane częściami, w kolejności spisu treści; części bez dostępnych lekcji pominięte. */
export function availableByPart(isAvailable: (id: string) => boolean): Array<{ part: (typeof parts)[number]; entries: RegistryEntry[] }> {
  return parts.map((part) => ({ part, entries: entriesOfPart(part.id).filter((e) => isAvailable(e.id)) })).filter((g) => g.entries.length > 0);
}

function card(entry: RegistryEntry, opts: HomeOptions): HTMLElement {
  const p = opts.progress.get(entry.id);
  const solved = Object.values(p.tasks).filter((t) => t.correct).length;
  const started = p.maxStep > 0 || solved > 0;
  const status = !started ? 'jeszcze nie zaczęta' : `krok ${p.maxStep} z ${p.stepCount}${solved ? ` · rozwiązane zadania: ${solved}` : ''}`;
  return h(
    'li',
    null,
    h(
      'a',
      { class: 'pilot-card', href: lessonHash(entry.id) },
      h(
        'span',
        { class: 'pilot-main' },
        h('span', { class: 'pilot-id' }, `Lekcja ${entry.id}`, entry.scene3d ? h('span', { class: 'badge badge-3d' }, '3D') : null),
        h('span', { class: 'pilot-title' }, entry.title),
        h('span', { class: 'pilot-status' }, status),
      ),
    ),
  );
}

export function renderHome(root: HTMLElement, opts: HomeOptions): void {
  const groups = availableByPart(opts.isAvailable);
  const lessons = groups.length
    ? groups.flatMap(({ part, entries }) => [
        h('h3', { class: 'home-part' }, `Część ${part.id}. ${part.title}`),
        h('ul', { class: 'pilot-list' }, entries.map((e) => card(e, opts))),
      ])
    : [h('p', { class: 'muted' }, 'Żadna lekcja nie jest jeszcze gotowa.')];

  root.replaceChildren(
    h(
      'div',
      { class: 'page home' },
      h('h1', null, 'Kompendium statystyki dla telemetrii 3D'),
      h(
        'p',
        { class: 'lead' },
        'Prawdopodobieństwo, statystyka, próbkowanie i przyczynowość — na przykładach z wirtualnej przestrzeni „Stacja”. ',
        'Każdy wzór jest najpierw zapisany słowami i od razu z podstawionymi liczbami, a każdy algorytm wykonujesz krok po kroku.',
      ),
      h('p', null, `Spis treści (przycisk ☰ w nagłówku) pokazuje mapę całości: wszystkie ${parts.length} części i ich lekcje.`),

      h('h2', null, 'Narzędzia'),
      h(
        'p',
        null,
        'Pomoce wspólne dla wszystkich lekcji. Z każdej lekcji wracasz do nich przyciskiem ',
        h('strong', null, 'Narzędzia'),
        ' w nagłówku (na telefonie ikona ',
        h('span', { 'aria-hidden': 'true' }, '\u2692\uFE0E'),
        ') albo ze spisu treści. ',
        h('a', { href: TOOLS_HASH }, 'Lista narzędzi →'),
      ),
      toolCards(),

      h('h2', null, 'Dostępne lekcje'),
      lessons,

      h('h2', null, 'Jak z tego korzystać'),
      h(
        'div',
        { class: 'howto' },
        h(
          'section',
          null,
          h('h3', null, 'Kroki'),
          h(
            'p',
            null,
            'Lekcja zaczyna się pytaniem z praktyki. Potem idziesz krok po kroku: scena, a obok niej (na telefonie pod nią) karta z polami ',
            h('strong', null, 'Co robimy'),
            ' i ',
            h('strong', null, 'Po co'),
            ' oraz wzór słowny z żywymi liczbami. Najedź na składnik wzoru — w scenie podświetlą się obiekty, które liczy.',
          ),
          h('p', null, 'Czasem przed krokiem pada pytanie „zgadnij, zanim klikniesz”. Odpowiedz — dopiero wtedy zobaczysz wynik i porównanie.'),
        ),
        h(
          'section',
          null,
          h('h3', null, 'Klawisze'),
          h(
            'ul',
            { class: 'keys' },
            h('li', null, h('kbd', null, '→'), ' następny krok'),
            h('li', null, h('kbd', null, '←'), ' krok wstecz'),
            h('li', null, h('kbd', null, 'spacja'), ' odtwarzaj / zatrzymaj'),
          ),
          h(
            'p',
            null,
            'Na dolnym pasku: prędkość animacji, ',
            h('strong', null, 'ziarno'),
            ' (to samo ziarno = ten sam przebieg, „nowe ziarno” = inny) i powrót do widoku domyślnego po obróceniu sceny.',
          ),
          h(
            'p',
            null,
            'Na telefonie pasek jest przypięty do dołu ekranu: Wstecz, Dalej i Odtwórz, a pod ',
            h('strong', null, '⋯'),
            ' lista kroków, prędkość i ziarno. Scenę 3D obracasz palcem.',
          ),
        ),
        h(
          'section',
          null,
          h('h3', null, 'Zakładki lekcji'),
          h(
            'ul',
            null,
            h('li', null, h('strong', null, 'Kroki'), ' — algorytm po kolei.'),
            h('li', null, h('strong', null, 'Piaskownica'), ' — suwaki: sprawdź sam, co się zmienia.'),
            h('li', null, h('strong', null, 'Pułapki'), ' — kiedy to kłamie.'),
            h('li', null, h('strong', null, 'Zadania'), ' — z odpowiedzią, wyjaśnieniem i trzema podpowiedziami.'),
            h('li', null, h('strong', null, 'Ściąga'), ' — wzory słowne, terminy po angielsku, kod w Pythonie i SQL (w części lekcji także C#).'),
          ),
        ),
      ),

      h('h2', null, 'Uwagi'),
      h(
        'p',
        null,
        'Zapisuj uwagi w pliku ',
        h('code', null, 'docs/FEEDBACK.md'),
        ' (w folderze projektu): tempo, ilość tekstu, przydatność 3D w każdej scenie, trudność zadań, czego brakowało.',
      ),
    ),
  );
}
