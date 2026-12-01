import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'bootstrap dwóch prób',
    pl: 'bootstrap dwóch prób',
    en: 'two-sample bootstrap',
    definition: 'Bootstrap dla porównania dwóch grup: losowanie ze zwracaniem osobno w każdej grupie, w jej liczebności, i liczenie różnicy miary w każdym losowaniu; percentyle tych różnic dają przedział.',
    lessons: ['8.B2'],
  },
  {
    id: 'bootstrap z przesunięciem',
    pl: 'bootstrap z przesunięciem',
    en: 'shifted bootstrap',
    definition: 'Bootstrap dający wartość p: obie grupy przesuwa się do wspólnej wartości miary (świat bez efektu) i sprawdza, jak często losowanie daje różnicę co najmniej tak dużą jak w danych.',
    lessons: ['8.B2'],
  },
];

export default entries;
