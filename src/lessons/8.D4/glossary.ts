import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'porównania po fakcie',
    pl: 'porównania po fakcie',
    en: 'post hoc comparisons',
    definition: 'Porównania wszystkich (albo wybranych) par grup wykonywane po teście ogólnym, z poprawką na to, że par jest wiele.',
    lessons: ['8.D4'],
  },
  {
    id: 'rozkład rozstępu studentyzowanego',
    pl: 'rozkład rozstępu studentyzowanego',
    en: 'studentized range distribution',
    definition: 'Rozkład odległości między największą a najmniejszą z kilku średnich, mierzonej w błędach standardowych średniej, gdy grupy naprawdę się nie różnią.',
    lessons: ['8.D4'],
    symbol: { tex: 'q = \\dfrac{\\bar x_{\\max} - \\bar x_{\\min}}{\\sqrt{MS_W / n}}', words: 'q — rozstęp średnich w błędach standardowych średniej; MS_W — średni kwadrat wewnątrz, n — liczba w grupie' },
  },
  {
    id: 'test Tukeya',
    pl: 'test Tukeya',
    en: "Tukey's HSD",
    definition: 'Porównania wszystkich par średnich z jednym progiem wziętym z rozkładu rozstępu studentyzowanego; zakłada podobne rozrzuty grup.',
    lessons: ['8.D4'],
    symbol: { tex: '\\mathrm{HSD} = q_{\\alpha;\\,k,\\,N-k}\\sqrt{MS_W / n}', words: 'próg Tukeya: mnożnik rozstępu dla k grup razy błąd standardowy średniej' },
  },
  {
    id: 'test Gamesa–Howella',
    pl: 'test Gamesa–Howella',
    en: 'Games–Howell test',
    definition: 'Wersja testu Tukeya, w której każda para grup ma własny szum i własne stopnie swobody Welcha, więc znosi różne rozrzuty i liczebności.',
    lessons: ['8.D4'],
  },
  {
    id: 'test Dunna',
    pl: 'test Dunna',
    en: "Dunn's test",
    definition: 'Porównania par grup na średnich rangach po teście Kruskala–Wallisa, z poprawką na liczbę porównań (zwykle Holma).',
    lessons: ['8.D4'],
  },
];

export default entries;
