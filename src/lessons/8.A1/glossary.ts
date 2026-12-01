import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'wartość odniesienia',
    pl: 'wartość odniesienia',
    en: 'reference value',
    definition: 'Liczba, z którą porównujemy wynik z próby: norma, budżet, wartość ze specyfikacji albo poprzedni stały poziom.',
    lessons: ['8.A1'],
    symbol: { tex: '\\mu_0', words: 'wartość odniesienia' },
  },
  {
    id: 'rozkład zerowy',
    pl: 'rozkład zerowy',
    en: 'null distribution',
    definition: 'Rozkład miary testowej w świecie bez efektu; z niego bierze się wartość p.',
    lessons: ['8.A1'],
  },
  {
    id: 'test z',
    pl: 'test z',
    en: 'z-test',
    definition: 'Test, którego miarą jest różnica średniej od wartości odniesienia podzielona przez błąd standardowy liczony ze znanego odchylenia, porównana z dzwonem standardowym.',
    lessons: ['8.A1'],
  },
];

export default entries;
