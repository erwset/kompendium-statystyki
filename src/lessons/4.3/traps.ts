/**
 * Lekcja 4.3 — trzy pułapki ze specyfikacji:
 *   1. „Reszta z liczby ujemnej jest wszędzie taka sama” — Python, BigQuery i JavaScript na tarczy doby;
 *   2. „Reszta z identyfikatora rozkłada równo” — identyfikatory co 4 na 16 serwerach;
 *   3. „Iloczyn policzę, a resztę wezmę na końcu” — jedno mnożenie w trzech środowiskach (BigInt).
 */
import { fmtCount, fmtInt, fmtList, fmtNum, krotnie } from '../../engine/format';
import type { ActorSpec, BlockItem, Demo, LabelItem, Readout, SceneSpec, Trap } from '../../engine/types';
import { DAY, INT64_MAX, PCG_MULT, PCG_STATE, SHARD, TWO64, TZ, fmtClockTime, gcd, mod, pcgProduct, pcgWrapped, safeMod, shardCounts, truncMod } from './model';
import { CAM_TRAP, dialActors, label, type DialGeo } from './scene';

const n = fmtInt;
/** Liczba w kodzie: bez spacji w tysiącach, zwykły minus. */
const c = (v: number): string => String(v);
/** Pułapka 2: tyle węzłów nadaje identyfikatory, każdy co tyle. */
const NODES = 4;

/** Duża liczba całkowita (BigInt) z separatorem tysięcy jak fmtInt. */
export function fmtBig(x: bigint): string {
  const neg = x < 0n;
  const digits = (neg ? -x : x).toString();
  const groups: string[] = [];
  for (let i = digits.length; i > 0; i -= 3) groups.unshift(digits.slice(Math.max(0, i - 3), i));
  return `${neg ? '−' : ''}${groups.join(n(1000).charAt(1))}`;
}

// ───────────────────────────── pułapka 1: reszta z liczby ujemnej ─────────────────────────────

interface TzState {
  safe: boolean;
  x: number;
  rows: Array<{ name: string; value: number }>;
}

const HOURS = 24;
const TZ_GEO: DialGeo = { c: [-6.0, -0.8], R: 3.9, block: 0.75 };
const RAW = TZ.utcMin - TZ.offset;

const tzDemo: Demo<TzState> = {
  intro: `Zdarzenie o ${fmtClockTime(TZ.utcMin)} UTC, czyli minuta ${n(TZ.utcMin)}. Na czas lokalny: odejmujemy ${n(TZ.offset)} minut i bierzemy resztę z ${n(DAY.minutes)}.`,
  params: [{ id: 'bezpieczny', label: 'Bezpieczny wzór MOD(MOD(x, m) + m, m)', kind: 'toggle', default: false }],
  init(env) {
    const safe = env.params.bezpieczny === true;
    const m = DAY.minutes;
    return {
      safe,
      x: RAW,
      rows: [
        { name: 'Python %', value: mod(RAW, m) },
        { name: safe ? 'BigQuery, wzór bezpieczny' : 'BigQuery MOD', value: safe ? safeMod(RAW, m) : truncMod(RAW, m) },
        { name: safe ? 'JS, wzór bezpieczny' : 'JavaScript %', value: safe ? safeMod(RAW, m) : truncMod(RAW, m) },
      ],
    };
  },
  view(s): SceneSpec {
    const ok = s.rows.filter((r) => r.value >= 0);
    const hand = ok.length > 0 ? ok[0].value / 60 : null;
    const actors: ActorSpec[] = [
      ...dialActors({ m: HOURS, kind: (p) => (hand !== null && p === Math.floor(hand) ? 'biezacy' : 'pusty'), hand, arcs: [], info: (p) => `godzina ${n(p).padStart(2, '0')}:00` }, TZ_GEO),
    ];
    const labels: LabelItem[] = [
      label('tytul', [0, 7.2, 0.3], `minuta lokalna: ${n(TZ.utcMin)} − ${n(TZ.offset)} = ${n(RAW)}; reszta z ${n(DAY.minutes)}`, { style: 'title', keepLit: true }),
      label('srodek', [TZ_GEO.c[0], TZ_GEO.c[1] - 1.6, 0.3], 'doba: godziny', { style: 'muted' }),
    ];
    s.rows.forEach((r, i) => {
      const bad = r.value < 0;
      labels.push(label(`r${i}`, [0.6, 3.2 - i * 1.5, 0.3], `${r.name}: ${n(r.value)} → ${bad ? 'minuta nie istnieje' : fmtClockTime(r.value)}`, { anchor: 'left', color: bad ? 'orange' : 'blue', tags: [bad ? 'zle' : 'dobrze'] }));
    });
    actors.push({ kind: 'labels', id: 'podpisy', items: labels });
    const bad = s.rows.filter((r) => r.value < 0).length;
    return {
      camera: CAM_TRAP,
      actors,
      caption: bad > 0 ? `Pomarańczowe wiersze: wynik ${n(RAW)}, a minuty ${n(RAW)} na tarczy doby nie ma. Wskazówka pokazuje wynik Pythona.` : `Bezpieczny wzór daje we wszystkich trzech wierszach ${n(mod(RAW, DAY.minutes))}, czyli ${fmtClockTime(mod(RAW, DAY.minutes))} poprzedniego dnia.`,
    };
  },
  readouts(s): Readout[] {
    return s.rows.map((r) => ({ label: r.name, text: n(r.value), value: r.value, tag: r.value < 0 ? 'zle' : 'dobrze', strong: r.value < 0 }));
  },
};

// ───────────────────────────── pułapka 2: reszta z identyfikatora ─────────────────────────────

interface ShardState {
  stride: number;
  counts: number[];
}

const MAX_COUNT = Math.max(...SHARD.strides.map((k) => Math.max(...shardCounts(k))));
const H = { x0: -10, x1: 10, y0: -4.6, h: 9.4 };

const shardDemo: Demo<ShardState> = {
  intro: `${n(SHARD.ids)} identyfikatorów sesji, rozdzielanych na ${n(SHARD.servers)} serwerów wzorem „identyfikator modulo ${n(SHARD.servers)}”. Zmień krok, co który numer system nadaje sesjom.`,
  params: [{ id: 'krok', label: 'Krok numeracji', kind: 'choice', default: '4', options: SHARD.strides.map((k) => ({ value: String(k), label: `co ${n(k)}` })) }],
  init(env) {
    const k = Number(env.params.krok);
    const stride = SHARD.strides.includes(k) ? k : 4;
    return { stride, counts: shardCounts(stride) };
  },
  view(s): SceneSpec {
    const pitch = (H.x1 - H.x0) / SHARD.servers;
    const X = (i: number): number => H.x0 + (i + 0.5) * pitch;
    const Y = (c: number): number => (c / MAX_COUNT) * H.h;
    const blocks: BlockItem[] = s.counts.map((c, i) =>
      c > 0
        ? { key: `b${i}`, pos: [X(i), H.y0 + Y(c) / 2, 0], size: [pitch * 0.8, Y(c), 0.2], color: 'blue', tags: ['pelne'], info: `serwer ${n(i)}: ${n(c)} identyfikatorów` }
        : { key: `b${i}`, pos: [X(i), H.y0 + 0.1, 0], size: [pitch * 0.8, 0.2, 0.2], color: 'orange', tags: ['puste'], info: `serwer ${n(i)}: pusty` },
    );
    const labels: LabelItem[] = s.counts.flatMap((c, i) => (c > 0 ? [label(`c${i}`, [X(i), H.y0 + Y(c) + 0.45, 0.3], n(c), { tags: ['pelne'] })] : []));
    const used = s.counts.filter((c) => c > 0).length;
    labels.push(label('tytul', [0, 7.3, 0.3], `identyfikatory 0, ${n(s.stride)}, ${n(2 * s.stride)}, … modulo ${n(SHARD.servers)}: zajęte ${n(used)} z ${n(SHARD.servers)}`, { style: 'title', keepLit: true }));
    const ticks = s.counts.map((_, i) => ({ t: (i + 0.5) / SHARD.servers, label: n(i) }));
    return {
      camera: CAM_TRAP,
      actors: [
        { kind: 'axis', id: 'os-x', from: [H.x0, H.y0, 0], to: [H.x1, H.y0, 0], ticks, title: `serwer = identyfikator modulo ${n(SHARD.servers)}` },
        { kind: 'blocks', id: 'slupki', shape: 'box', items: blocks },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: used < SHARD.servers ? `Pomarańczowe kreski: serwery, na które nie trafia żaden identyfikator. Wspólny dzielnik kroku i liczby serwerów zostawia je puste.` : 'Wszystkie serwery dostają po równo: krok i liczba serwerów nie mają wspólnego dzielnika poza 1.',
    };
  },
  readouts(s): Readout[] {
    const g = gcd(s.stride, SHARD.servers);
    const used = s.counts.filter((c) => c > 0).length;
    return [
      { label: 'zajęte serwery', text: n(used), value: used, tag: 'pelne', strong: true },
      { label: `NWD(${n(s.stride)}, ${n(SHARD.servers)})`, text: n(g), value: g },
      { label: 'najwięcej na jednym serwerze', text: n(Math.max(...s.counts)), value: Math.max(...s.counts), tag: 'pelne' },
    ];
  },
};

// ───────────────────────────── pułapka 3: iloczyn przed resztą ─────────────────────────────

const productDemo: Demo<Record<string, never>> = {
  intro: `Jedno mnożenie z generatora PCG: stan ${fmtBig(PCG_STATE)} razy mnożnik ${fmtBig(PCG_MULT)}.`,
  params: [],
  init: () => ({}),
  view(): SceneSpec {
    return {
      camera: CAM_TRAP,
      actors: [],
      overlays: [
        {
          kind: 'table',
          id: 'srodowiska',
          placement: 'full',
          title: `stan × mnożnik = ${fmtBig(PCG_STATE)} × ${fmtBig(PCG_MULT)}`,
          columns: ['wynik', 'kiedy tego chcesz'],
          rows: [
            { header: 'BigQuery, INT64', cells: [{ text: `błąd przepełnienia (zakres do ${fmtBig(INT64_MAX)})`, tag: 'zle', strong: true }, { text: 'nigdy w środku rachunku — zapytanie się nie wykona' }] },
            { header: 'numpy, typ uint64', cells: [{ text: `${fmtBig(pcgWrapped())} (zawinięte modulo 2^64)`, tag: 'zegar' }, { text: 'generator 64-bitowy: zawinięcie to właśnie „modulo 2^64”' }] },
            { header: 'Python, int', cells: [{ text: `${fmtBig(pcgProduct())} (dokładnie)`, tag: 'dokladnie' }, { text: 'rachunek kontrolny; resztę bierzesz sam: % 2**64' }] },
          ],
        },
      ],
      caption: 'Ten sam iloczyn: jedno środowisko przerywa zapytanie, drugie zawija po cichu, trzecie liczy dokładnie.',
    };
  },
  readouts(): Readout[] {
    const digits = pcgProduct().toString().length;
    return [
      { label: 'cyfr w dokładnym iloczynie', text: n(digits), value: digits, strong: true },
      { label: 'cyfr w największej liczbie INT64', text: n(INT64_MAX.toString().length), value: INT64_MAX.toString().length },
      { label: 'cyfr w zegarze 2^64', text: n(TWO64.toString().length), value: TWO64.toString().length },
    ];
  },
};

// ───────────────────────────── lista ─────────────────────────────

export const traps: Trap[] = [
  {
    id: '4.3-t-ujemna',
    title: 'Reszta z liczby ujemnej',
    claim: `„Przesunięcie strefy czasowej: minuta lokalna = minuta UTC − ${n(TZ.offset)}, modulo ${n(DAY.minutes)}. Tak samo w Pythonie i w BigQuery.”`,
    body: `Python daje resztę zawsze z zakresu od 0 do ${n(DAY.minutes - 1)} (dzielnik minus 1): \`(${c(TZ.utcMin)} - ${c(TZ.offset)}) % ${c(DAY.minutes)}\` to ${n(mod(RAW, DAY.minutes))}, czyli ${fmtClockTime(mod(RAW, DAY.minutes))}. \`MOD\` w BigQuery i \`%\` w JavaScripcie zachowują znak dzielonej liczby: \`MOD(${c(RAW)}, ${c(DAY.minutes)})\` daje ${n(truncMod(RAW, DAY.minutes))}. Takiej minuty na tarczy doby nie ma, więc filtr po godzinie zdarzenia po cichu je gubi.\n\nNaprawa działa w każdym języku: dodaj zegar i weź resztę jeszcze raz — \`MOD(MOD(x, m) + m, m)\`. Tu x to minuta, a m to zegar ${n(DAY.minutes)}. Pierwsza reszta jest między −${n(DAY.minutes - 1)} a ${n(DAY.minutes - 1)}, po dodaniu ${n(DAY.minutes)} robi się nieujemna, a druga reszta sprowadza ją na tarczę.`,
    watch: 'Porównaj trzy wiersze przy wyłączonym bezpiecznym wzorze, potem go włącz.',
    demo: tzDemo,
    fix: { lessonId: '4.12', text: 'ta sama pułapka przy reszcie z ujemnego skrótu w BigQuery' },
  },
  {
    id: '4.3-t-identyfikator',
    title: 'Reszta z identyfikatora',
    claim: `„Sesje rozdzielę na ${n(SHARD.servers)} serwerów przez \`id_sesji modulo ${c(SHARD.servers)}\` — wyjdzie po równo.”`,
    body: `Reszta rozkłada równo tylko wtedy, gdy identyfikatory przechodzą przez wszystkie reszty. Jeśli system nadaje sesjom tylko numery podzielne przez ${n(NODES)} (${[0, NODES, 2 * NODES].map(n).join(', ')}, …), bo pozostałe rezerwuje na inne obiekty, to NWD(${n(NODES)}, ${n(SHARD.servers)}) = ${n(gcd(NODES, SHARD.servers))}. Identyfikatory trafiają więc tylko w ${fmtCount(SHARD.servers / gcd(NODES, SHARD.servers), 'serwer', 'serwery', 'serwerów')} — to ta sama reguła „zegar / NWD” co przy wskazówce. Pozostałe serwery stoją puste, a zajęte dostają ${krotnie(gcd(NODES, SHARD.servers), 0)} więcej sesji.\n\nTo samo grozi każdemu identyfikatorowi z ukrytą regularnością, na przykład znacznikom czasu zapisywanym co stałą liczbę milisekund. Dlatego zanim weźmiesz resztę, identyfikator się miesza skrótem (lekcja 4.12); próba sesji po skrócie wraca w lekcji 5.5.`,
    watch: `Przełącz krok numeracji: ${fmtList(SHARD.strides.map((k) => `co ${n(k)}`))}. Policz pomarańczowe, puste serwery.`,
    demo: shardDemo,
    fix: { lessonId: '4.12', text: 'skrót miesza identyfikator, zanim weźmiemy resztę' },
  },
  {
    id: '4.3-t-iloczyn',
    title: 'Iloczyn przed resztą',
    claim: '„W BigQuery zrobię `MOD(stan * 6364136223846793005, 18446744073709551616)` jak w generatorze.”',
    body: `Liczba całkowita w BigQuery (\`INT64\`) mieści najwyżej ${fmtBig(INT64_MAX)}, czyli ok. ${fmtNum(Number(INT64_MAX) / 1e18, 1)} tryliona. Iloczyn stanu i takiego mnożnika jest dużo większy, więc zapytanie kończy się błędem przepełnienia — zanim \`MOD\` w ogóle się wykona. Sam zegar 2^64 też się w \`INT64\` nie mieści.\n\nnumpy na typie \`uint64\` zawija po cichu: to akurat działa jak zegar 2^64 i tego chce generator. Python liczy liczby całkowite dokładnie, dowolnie duże, więc resztę trzeba wziąć samemu (\`% 2**64\`). Reguła „(pierwsza × druga) modulo zegar = ((pierwsza modulo zegar) × (druga modulo zegar)) modulo zegar” pozwala zawijać po drodze, ale tylko gdy sam iloczyn reszt mieści się w typie.`,
    watch: 'Porównaj trzy wiersze tabeli: kiedy zawinięcie jest błędem, a kiedy jest dokładnie tym, czego chcemy.',
    demo: productDemo,
    fix: { lessonId: '4.11', text: 'PCG liczy stan modulo 2^64 właśnie przez zawinięcie' },
  },
];
