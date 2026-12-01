import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'szereg stacjonarny',
    pl: 'szereg stacjonarny',
    en: 'stationary series',
    definition: 'Szereg o stałym poziomie i rozrzucie, który po każdym wychyleniu wraca do tego samego poziomu (nie mylić z rozkładem stacjonarnym łańcucha Markowa).',
    lessons: ['8.G5'],
  },
  {
    id: 'szereg błądzący',
    pl: 'szereg błądzący',
    en: 'unit-root series',
    definition: 'Szereg bez poziomu, do którego wraca: każda zmiana zostaje w nim na stałe, jak w błądzeniu losowym.',
    lessons: ['8.G5'],
  },
  {
    id: 'test adf',
    pl: 'test ADF',
    en: 'augmented Dickey–Fuller test',
    definition: 'Test, czy mamy dowód, że szereg wraca do poziomu; świat bez efektu to szereg, który błądzi.',
    lessons: ['8.G5'],
    symbol: { tex: 'H_0:\\ \\gamma = 0', words: 'gamma równa zero — szereg błądzi' },
  },
  {
    id: 'test kpss',
    pl: 'test KPSS',
    en: 'KPSS test',
    definition: 'Test, czy mamy dowód, że szereg nie ma stałego poziomu; świat bez efektu to szereg o stałym poziomie.',
    lessons: ['8.G5'],
    symbol: { tex: '\\eta = \\dfrac{\\sum_t S_t^2}{n^2\\,\\hat{\\sigma}^2_{LR}}', words: 'eta — suma kwadratów narastających sum podzielona przez liczbę dni do kwadratu i wariancję długookresową' },
  },
];

export default entries;
