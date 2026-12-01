/**
 * Słownik: termin po polsku i po angielsku, definicja jednym zdaniem, lekcje, w których występuje,
 * oraz (tam, gdzie jest) symbol z tłumaczeniem na słowa.
 * Klucz `id` to tekst używany w znakowaniu [[termin]] (małe litery).
 *
 * Hasła pochodzą z dwóch miejsc: z listy `baseGlossary` poniżej oraz z plików
 * `src/lessons/<id>/glossary.ts` (eksport domyślny: GlossaryEntry[]), które lekcje dopisują same.
 * Gdy to samo hasło jest w kilku miejscach, zostaje pierwsza definicja (lista bazowa, potem lekcje
 * w kolejności spisu treści), a pola `lessons` są sumowane i ułożone w kolejności spisu (pozycja w registry.ts: 0.5 przed 2.1, 2.9 przed 2.10, 8.B9 przed 8.B10).
 */
import type { GlossaryEntry } from '../engine/types';
import { entries } from '../lessons/registry';

const baseGlossary: GlossaryEntry[] = [
  {
    id: 'częstość',
    pl: 'częstość',
    en: 'relative frequency',
    definition: 'Jaka część wszystkich powtórzeń dała dany wynik: liczba pasujących podzielona przez liczbę wszystkich.',
    lessons: ['2.1', '2.4', '2.7'],
  },
  {
    id: 'prawdopodobieństwo',
    pl: 'prawdopodobieństwo',
    en: 'probability',
    definition: 'Liczba od 0 do 1, do której zmierza częstość zdarzenia, gdy doświadczenie powtarzamy bardzo wiele razy.',
    lessons: ['2.1', '2.4'],
    symbol: { tex: 'P(A)', words: 'szansa zdarzenia A' },
  },
  {
    id: 'prawdopodobieństwo warunkowe',
    pl: 'prawdopodobieństwo warunkowe',
    en: 'conditional probability',
    definition: 'Szansa zdarzenia liczona tylko wśród przypadków, które spełniają podany warunek.',
    lessons: ['2.4', '2.7'],
    symbol: { tex: 'P(A \\mid B)', words: 'szansa A pod warunkiem B' },
  },
  {
    id: 'prawo wielkich liczb',
    pl: 'prawo wielkich liczb',
    en: 'law of large numbers',
    definition: 'Im więcej razy powtarzamy doświadczenie, tym bliżej prawdziwej szansy leży częstość; o pojedynczym powtórzeniu ani o krótkiej serii to prawo nic nie mówi.',
    lessons: ['2.1'],
    symbol: { tex: '\\hat{p}_n \\to p', words: 'częstość z n powtórzeń zmierza do prawdziwej szansy p' },
  },
  {
    id: 'próba',
    pl: 'próba',
    en: 'sample',
    definition: 'Zbiór obserwacji, z których coś liczymy — na przykład wszystkie wejścia do Tunelu z jednego dnia; jedno wejście to nie próba, tylko jedno powtórzenie (trial).',
    lessons: ['2.1'],
  },
  {
    id: 'niezależność',
    pl: 'niezależność',
    en: 'independence',
    definition: 'Dwa zdarzenia są niezależne, gdy wiedza o jednym nie zmienia szansy drugiego — na przykład wynik poprzedniego wejścia nic nie mówi o następnym.',
    lessons: ['2.1', '2.4'],
  },
  {
    id: 'złudzenie gracza',
    pl: 'złudzenie gracza',
    en: "gambler's fallacy",
    definition: 'Błędne przekonanie, że po serii jednakowych wyników przeciwny wynik „już się należy”, choć kolejne powtórzenia są niezależne.',
    lessons: ['2.1'],
  },
  {
    id: 'skala logarytmiczna',
    pl: 'skala logarytmiczna',
    en: 'logarithmic scale',
    definition: 'Oś, na której równe odstępy oznaczają równe krotności (1, 10, 100, 1 000), a nie równe różnice; mieści na jednym wykresie wartości małe i bardzo duże.',
    lessons: ['2.1'],
  },
  {
    id: 'błąd standardowy',
    pl: 'błąd standardowy',
    en: 'standard error',
    definition: 'Typowa odległość wyniku z próby (np. częstości) od środka jego rozkładu z prób, a dla przepisu nieobciążonego, jak średnia z próby losowej, zarazem od prawdziwej wartości; żeby zmniejszyć ją dwa razy, trzeba cztery razy więcej obserwacji.',
    lessons: ['2.1'],
  },
  {
    id: 'ziarno',
    pl: 'ziarno',
    en: 'seed',
    definition: 'Liczba startowa generatora losowego: to samo ziarno daje dokładnie ten sam ciąg „losowych” liczb.',
    lessons: ['2.1', '7.1'],
  },
  {
    // Hasło wspólne dla 2.7 i 7.1. Właściciel: 7.1 (test permutacyjny — tam wartość p jest tematem lekcji);
    // Lista bazowa wygrywa przy scalaniu, więc hasła nie powtarzamy w glossary.ts lekcji.
    id: 'wartość p',
    pl: 'wartość p',
    en: 'p-value',
    definition: 'Jak często, gdyby zmiana nic nie robiła, wychodziłby wynik co najmniej tak skrajny jak zaobserwowany; to nie jest szansa, że zmiana działa.',
    lessons: ['7.1', '2.7'],
    symbol: { tex: 'p', words: 'wartość p' },
  },
];

/** Sprowadza zapis terminu do postaci klucza: małe litery, pojedyncze spacje. */
function normalize(id: string): string {
  return id.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pl');
}

const lessonGlossaries = import.meta.glob<{ default: GlossaryEntry[] }>('../lessons/*/glossary.ts', { eager: true });

/** Pozycja każdej lekcji w spisie treści (src/lessons/registry.ts). */
const ORDER = new Map(entries.map((e, i) => [e.id, i]));

/**
 * Kolejność lekcji jak w spisie treści, czyli według pozycji w `entries` z registry.ts
 * („0.5” przed „2.1”, „2.9” przed „2.10”, „8.B9” przed „8.B10”, część 8 przed 13).
 * Id spoza spisu (np. „_demo”) na końcu, porównane naturalnie (liczby w id liczbowo).
 */
export function compareLessonIds(a: string, b: string): number {
  const x = ORDER.get(a);
  const y = ORDER.get(b);
  if (x !== undefined && y !== undefined) return x - y;
  if (x !== undefined) return -1;
  if (y !== undefined) return 1;
  return a.localeCompare(b, 'pl', { numeric: true });
}

const folderOf = (path: string): string => /lessons\/([^/]+)\//.exec(path)?.[1] ?? path;

function merge(): GlossaryEntry[] {
  const byKey = new Map<string, GlossaryEntry>();
  const add = (entry: GlossaryEntry): void => {
    const key = normalize(entry.id);
    const known = byKey.get(key);
    if (!known) {
      byKey.set(key, { ...entry, lessons: [...entry.lessons] });
      return;
    }
    for (const lesson of entry.lessons) if (!known.lessons.includes(lesson)) known.lessons.push(lesson);
  };
  baseGlossary.forEach(add);
  const paths = Object.keys(lessonGlossaries).sort((a, b) => compareLessonIds(folderOf(a), folderOf(b)));
  for (const path of paths) (lessonGlossaries[path]?.default ?? []).forEach(add);
  // lista lekcji hasła w kolejności spisu treści, niezależnie od tego, skąd pochodzi hasło
  for (const entry of byKey.values()) entry.lessons.sort(compareLessonIds);
  return [...byKey.values()];
}

/** Wszystkie hasła słownika (lista bazowa + hasła dopisane przez lekcje). */
export const glossary: GlossaryEntry[] = merge();

const byId = new Map<string, GlossaryEntry>(glossary.map((e) => [normalize(e.id), e]));

/** Hasło o podanym kluczu (wielkość liter i nadmiarowe spacje nie mają znaczenia). */
export function findTerm(id: string): GlossaryEntry | undefined {
  return byId.get(normalize(id));
}
