import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'obcięta oś', pl: 'obcięta oś', en: 'truncated axis',
    definition: 'Oś wykresu, która nie zaczyna się od zera; na wykresie słupkowym przekłamuje proporcje, bo długość słupka przestaje odpowiadać wartości.',
    lessons: ['13.3'],
  },
  {
    id: 'słupek błędu', pl: 'słupek błędu', en: 'error bar',
    definition: 'Odcinek wokół punktu lub słupka pokazujący rozrzut albo niepewność; musi mieć podpis, czy to odchylenie standardowe, błąd standardowy czy przedział, bo te trzy różnią się nawet kilkadziesiąt razy.',
    lessons: ['13.3'],
  },
  {
    id: 'podwójna oś', pl: 'podwójna oś', en: 'dual axis',
    definition: 'Dwie skale pionowe na jednym wykresie; zakres każdej wybiera autor, więc położenie linii względem siebie nic nie znaczy.',
    lessons: ['13.3'],
  },
];
export default entries;
