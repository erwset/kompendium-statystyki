/**
 * Lekcja 7.3 — hasła słownika. „moc testu” ma definicję z 7.1 (identyczną co do znaku); 7.3 dopisuje się do listy lekcji.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'błąd pierwszego rodzaju',
    pl: 'błąd pierwszego rodzaju',
    en: 'type I error',
    definition: 'Alarm testu, gdy efektu naprawdę nie ma, czyli fałszywy alarm; jego szansę ustala poziom istotności.',
    lessons: ['7.3'],
    symbol: { tex: '\\alpha', words: 'szansa błędu pierwszego rodzaju' },
  },
  {
    id: 'błąd drugiego rodzaju',
    pl: 'błąd drugiego rodzaju',
    en: 'type II error',
    definition: 'Brak alarmu testu, gdy efekt naprawdę jest, czyli przeoczenie; jego szansa to 1 − moc testu.',
    lessons: ['7.3'],
    symbol: { tex: '\\beta', words: 'szansa błędu drugiego rodzaju' },
  },
  {
    id: 'hipoteza alternatywna',
    pl: 'hipoteza alternatywna',
    en: 'alternative hypothesis',
    definition: 'Świat, w którym zmiana działa; do liczenia mocy podaje się w nim konkretną wielkość efektu.',
    lessons: ['7.3'],
    symbol: { tex: 'H_1', words: 'hipoteza alternatywna' },
  },
  {
    id: 'miara testowa',
    pl: 'miara testowa',
    en: 'test statistic',
    definition: 'Jedna liczba z danych, którą test porównuje ze światem bez efektu, na przykład różnica średnich podzielona przez błąd standardowy różnicy.',
    lessons: ['7.3'],
  },
  {
    id: 'granica odrzucenia',
    pl: 'granica odrzucenia',
    en: 'rejection threshold',
    definition: 'Wartość miary testowej albo różnicy, za którą test ogłasza alarm; przy poziomie istotności 0,05 dwustronnie to 1,96 błędu standardowego od zera.',
    lessons: ['7.3'],
  },
  {
    id: 'moc testu',
    pl: 'moc testu',
    en: 'statistical power',
    definition: 'Szansa, że test wykryje efekt danej wielkości przy danej liczbie obserwacji; zależy od wielkości efektu, rozrzutu i liczebności.',
    lessons: ['7.3'],
  },
];

export default entries;
