/**
 * Scena: jedyne miejsce, które dotyka Three.js.
 *
 * Dostaje deklaratywny opis obrazu (SceneSpec) i sama dochodzi do niego z poprzedniego:
 *   render(opis, {animate})  — porównuje z poprzednim obrazem po id aktora i kluczu elementu,
 *   play(klatka, czas)       — odtwarza animację kroku: co klatkę rysuje wprost opis z klatka(t),
 *   setHighlight(etykiety)   — przygasza wszystko, co nie ma podanych etykiet logicznych.
 *
 * Rysowanie odbywa się NA ŻĄDANIE: klatka powstaje tylko po zmianie stanu, w trakcie animacji
 * albo ruchu kamery. Nie ma stałej pętli.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import type { CameraSpec, SceneSpec } from './types';
import { type ActorView, createActorView, Palette, type PickHit, type Timing, type ViewContext } from './actors';
import { easeInOutCubic, Timeline, type Tween } from './timeline';
import { buildOverlay, highlightOverlays } from './overlays';
import { h } from './dom';
import { declutterLabels, labelZoom } from './labelFit';

export interface StageOptions {
  /** Etykiety logiczne elementu pod wskaźnikiem (klocek, komórka panelu) albo null, gdy nic. */
  onHover?(tags: string[] | null): void;
  /** Zmieniło się to, czy kamerę można obracać (do włączania przycisku „widok domyślny"). */
  onOrbitChange?(orbitable: boolean): void;
}

export interface RenderOptions {
  /** Płynne przejście z poprzedniego obrazu (domyślnie tak). */
  animate?: boolean;
  /** Górne ograniczenie czasu przejścia w sekundach (np. krótkie przejście przy kroku wstecz). */
  maxDuration?: number;
}

const DEFAULT_DURATION = 0.6;
const DEFAULT_FOV = 40;

// ───────────────────────────── telefon i tablet (czyste decyzje, testowane bez przeglądarki) ─────────────────────────────

/**
 * Najwyższa gęstość pikseli płótna. Ekrany telefonów mają 2,5–3 piksela na punkt CSS, ale powyżej 2
 * różnicy prawie nie widać, a karta graficzna liczy 1,5–2 razy więcej pikseli (tablet ma średnią kartę).
 */
export const MAX_PIXEL_RATIO = 2;

/** Gęstość pikseli dla renderera: gęstość ekranu przycięta do MAX_PIXEL_RATIO; brak lub bzdura → 1. */
export function stagePixelRatio(devicePixelRatio: number | undefined): number {
  const dpr = typeof devicePixelRatio === 'number' && Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.min(dpr, MAX_PIXEL_RATIO);
}

/**
 * Jak płótno ma reagować na palec (CSS touch-action):
 *   scena z obracaniem kamery → 'none': przeciąganie obraca, dwa palce przybliżają, strona stoi;
 *   scena bez sterowania kamerą → 'pan-y pinch-zoom': palec przewija stronę w pionie (na telefonie scena
 *   zajmuje pół ekranu, więc bez tego nie dałoby się przewinąć do tekstu), a dwa palce powiększają stronę.
 */
export function stageTouchAction(orbit: boolean): string {
  return orbit ? 'none' : 'pan-y pinch-zoom';
}

/** Największe przesunięcie palca (px) i najdłuższy czas (ms), przy których dotyk jest jeszcze stuknięciem. */
export const TAP_MAX_MOVE = 10;
export const TAP_MAX_MS = 600;

/** Czy dotyk od `down` do `up` był stuknięciem (a nie przeciągnięciem ani przytrzymaniem). */
export function isTap(down: { x: number; y: number; t: number }, up: { x: number; y: number; t: number }): boolean {
  return Math.hypot(up.x - down.x, up.y - down.y) <= TAP_MAX_MOVE && up.t - down.t <= TAP_MAX_MS;
}

/**
 * Czy rysować klatkę na karcie graficznej. Nie rysujemy, gdy scena jest poza ekranem (przewinięta albo
 * w ukrytej zakładce), gdy karta przeglądarki jest w tle albo gdy przeglądarka odebrała kontekst WebGL.
 * Zegar animacji chodzi dalej, więc po powrocie scena pokazuje właściwy stan.
 */
export function stageShouldDraw(s: { offscreen: boolean; pageHidden: boolean; contextLost: boolean }): boolean {
  return !s.offscreen && !s.pageHidden && !s.contextLost;
}

/** Po tylu ms bez odzyskania kontekstu WebGL prosimy o odświeżenie strony. */
export const CONTEXT_RESTORE_WAIT_MS = 4000;
export const STAGE_LOST_TEXT = 'Scena chwilowo nie działa: przeglądarka zabrała jej kartę graficzną (WebGL). Próbuję ją przywrócić…';
export const STAGE_REFRESH_TEXT = 'Nie udało się przywrócić sceny. Odśwież stronę.';

interface CamState {
  mode: 'ortho' | 'persp';
  pos: THREE.Vector3;
  target: THREE.Vector3;
  /** Wysokość widocznego obszaru (kamera ortograficzna). */
  vh: number;
  fov: number;
}

function deg(rad: number): number {
  return (rad * 180) / Math.PI;
}

function rad(d: number): number {
  return (d * Math.PI) / 180;
}

function distance(c: CameraSpec): number {
  return Math.hypot(c.position[0] - c.target[0], c.position[1] - c.target[1], c.position[2] - c.target[2]);
}

/** Wysokość widocznego obszaru na głębokości celu kamery. */
function viewSizeOf(c: CameraSpec): number {
  if (c.mode === 'ortho') return c.viewHeight ?? 12;
  return 2 * distance(c) * Math.tan(rad(c.fov ?? DEFAULT_FOV) / 2);
}

/** 12 krawędzi sześcianu jednostkowego — ramka klocka pod wskaźnikiem. */
function boxEdges(): number[] {
  const p: number[] = [];
  const s = [-0.5, 0.5];
  for (const a of s) {
    for (const b of s) {
      p.push(-0.5, a, b, 0.5, a, b);
      p.push(a, -0.5, b, a, 0.5, b);
      p.push(a, b, -0.5, a, b, 0.5);
    }
  }
  return p;
}

export class Stage {
  /** Korzeń sceny w DOM (obszar rysunku + podpis pod spodem). */
  readonly element: HTMLDivElement;
  private readonly viewEl: HTMLDivElement;
  private readonly overlayEl: HTMLDivElement;
  private readonly overlayLeftEl: HTMLDivElement;
  private readonly overlayBottomEl: HTMLDivElement;
  private readonly fullEl: HTMLDivElement;
  private readonly tipEl: HTMLDivElement;
  private readonly lostEl: HTMLDivElement;
  private readonly captionEl: HTMLParagraphElement;
  /** Na wąskim ekranie panele zasłaniałyby scenę: są zwinięte pod tym przyciskiem (CSS: max-width 600px). */
  private readonly ovToggle: HTMLButtonElement;
  private ovOpen = false;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly labelRenderer: CSS2DRenderer;
  private readonly scene = new THREE.Scene();
  private readonly ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -500, 2000);
  private readonly persp = new THREE.PerspectiveCamera(DEFAULT_FOV, 1, 0.05, 2000);
  private camera: THREE.Camera = this.ortho;
  private readonly controls: OrbitControls;
  private readonly palette = new Palette(document.documentElement);
  private readonly timeline = new Timeline(() => this.invalidate());
  private readonly raycaster = new THREE.Raycaster();
  private readonly resizeObserver: ResizeObserver;
  private readonly intersectionObserver: IntersectionObserver | null = null;

  private readonly hoverBox: LineSegments2;
  private readonly hoverMat: LineMaterial;

  private views = new Map<string, ActorView>();
  private dying: ActorView[] = [];
  private lastSpec: SceneSpec | null = null;
  private overlaySig = '';

  private cameraKey = '';
  private cameraSpec: CameraSpec | null = null;
  private vh = 12;
  private orbitAllowed = false;
  private camMoving = false;
  /** Użytkownik obrócił lub przybliżył kamerę od ostatniego ustawienia widoku domyślnego. */
  private userMoved = false;

  private sceneTween: Tween | null = null;
  private camTween: Tween | null = null;
  private playTween: Tween | null = null;
  private userInstant = false;

  private externalTags: string[] | null = null;
  private overlayTags: string[] | null = null;
  private highlightKey = '';
  private hoverKey = '';

  private width = 0;
  private height = 0;
  private frameHandle = 0;
  private pickHandle = 0;
  private pointer: { x: number; y: number } | null = null;
  private pointerDown = false;
  /** Początek dotyku palcem lub rysikiem (do rozpoznania stuknięcia); null przy myszy. */
  private touchStart: { x: number; y: number; t: number } | null = null;
  private overPanel = false;
  /** Płótno jest poza ekranem (IntersectionObserver). */
  private offscreen = false;
  private contextLost = false;
  private restoreTimer = 0;
  /** Klatka została pominięta podczas wstrzymania — po powrocie trzeba ją narysować. */
  private missedFrame = false;
  /** Przerzedzanie nachodzących podpisów: najwyżej co 100 ms, z dogrywką po ostatniej klatce. */
  private declutterAt = 0;
  private declutterTimer = 0;
  private destroyed = false;
  private readonly cleanups: Array<() => void> = [];

  constructor(
    container: HTMLElement,
    private readonly opts: StageOptions = {},
  ) {
    this.viewEl = h('div', { class: 'stage-view' });
    this.overlayEl = h('div', { class: 'stage-overlays' });
    this.overlayLeftEl = h('div', { class: 'stage-overlays stage-overlays-left' });
    this.overlayBottomEl = h('div', { class: 'stage-overlays stage-overlays-bottom' });
    this.fullEl = h('div', { class: 'stage-full', hidden: true });
    this.tipEl = h('div', { class: 'stage-tip', role: 'tooltip', hidden: true });
    // komunikat o utracie kontekstu WebGL: wygląd jak pełny panel sceny, ale nad panelami w rogach
    this.lostEl = h('div', { class: 'stage-full stage-lost', role: 'status', hidden: true });
    this.lostEl.style.zIndex = '6';
    this.captionEl = h('p', { class: 'stage-caption', 'aria-live': 'polite' });
    this.ovToggle = h('button', { type: 'button', class: 'btn btn-small stage-ov-toggle', 'aria-expanded': 'false' });
    this.ovToggle.addEventListener('click', () => {
      this.ovOpen = !this.ovOpen;
      this.ovToggle.classList.remove('is-new');
      this.syncOverlayToggle();
    });
    this.element = h('div', { class: 'stage' }, this.viewEl, this.captionEl);
    container.appendChild(this.element);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(stagePixelRatio(window.devicePixelRatio));
    const canvas = this.renderer.domElement;
    canvas.className = 'stage-canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Scena lekcji');
    this.labelRenderer = new CSS2DRenderer();
    this.labelRenderer.domElement.className = 'stage-labels';
    this.viewEl.append(
      canvas,
      this.labelRenderer.domElement,
      this.fullEl,
      this.overlayEl,
      this.overlayLeftEl,
      this.overlayBottomEl,
      this.ovToggle,
      this.tipEl,
      this.lostEl,
    );

    // Proste, czytelne światło: jasne tło rozproszone + jedno kierunkowe z lewej-góry-przodu.
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xb8c0cc, 1.9));
    const sun = new THREE.DirectionalLight(0xffffff, 1.75);
    sun.position.set(-6, 14, 9);
    this.scene.add(sun);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.14;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.enabled = false;
    // OrbitControls ustawia touch-action: none; dopóki scena nie pozwala obracać, palec przewija stronę
    canvas.style.touchAction = stageTouchAction(false);
    const onControlsChange = (): void => this.invalidate();
    const onControlsStart = (): void => {
      this.userMoved = true;
    };
    this.controls.addEventListener('change', onControlsChange);
    this.controls.addEventListener('start', onControlsStart);
    this.cleanups.push(() => {
      this.controls.removeEventListener('change', onControlsChange);
      this.controls.removeEventListener('start', onControlsStart);
    });

    this.hoverMat = new LineMaterial({ color: 0x000000, linewidth: 2, transparent: true, depthTest: false });
    const hoverGeo = new LineSegmentsGeometry();
    hoverGeo.setPositions(boxEdges());
    this.hoverBox = new LineSegments2(hoverGeo, this.hoverMat);
    this.hoverBox.visible = false;
    this.hoverBox.frustumCulled = false;
    this.hoverBox.renderOrder = 10;
    this.scene.add(this.hoverBox);

    this.applyTheme();
    this.timeline.instant = this.reducedMotion();

    this.listen(window, 'themechange', () => this.onThemeChange());
    this.listen(window, 'motionchange', () => {
      this.timeline.instant = this.userInstant || this.reducedMotion();
    });
    this.listen(this.viewEl, 'pointermove', (ev: PointerEvent) => this.onPointerMove(ev));
    this.listen(this.viewEl, 'pointerleave', (ev: PointerEvent) => {
      // palec „opuszcza" scenę zaraz po każdym stuknięciu — dymek ze stuknięcia ma zostać
      if (ev.pointerType === 'mouse') this.onPointerLeave();
    });
    this.listen(this.viewEl, 'pointerdown', (ev: PointerEvent) => {
      this.pointerDown = true;
      this.touchStart = ev.pointerType === 'mouse' ? null : { x: ev.clientX, y: ev.clientY, t: ev.timeStamp };
      this.hideTip();
    });
    // dotyk: stuknięcie w klocek pokazuje jego dymek i wyróżnienie (zamiast najechania myszą)
    this.listen(this.viewEl, 'pointerup', (ev: PointerEvent) => this.onTouchUp(ev));
    this.listen(window, 'pointerup', () => {
      this.pointerDown = false;
    });
    // przewinięcie strony palcem przerywa dotyk zdarzeniem pointercancel (bez pointerup)
    this.listen(window, 'pointercancel', () => {
      this.pointerDown = false;
      this.touchStart = null;
    });
    this.listen(document, 'visibilitychange', () => this.onVisibilityChange());
    this.listen(canvas, 'webglcontextlost', (ev: Event) => this.onContextLost(ev));
    this.listen(canvas, 'webglcontextrestored', () => this.onContextRestored());
    this.listen(this.viewEl, 'pointerover', (ev: PointerEvent) => this.onOverlayHover(ev.target));
    this.listen(this.viewEl, 'focusin', (ev: FocusEvent) => this.onOverlayHover(ev.target));
    this.listen(this.viewEl, 'focusout', () => this.onOverlayHover(null));

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.viewEl);
    if (typeof IntersectionObserver !== 'undefined') {
      // zapas 200 px: rysowanie wraca chwilę przed wjechaniem sceny na ekran
      this.intersectionObserver = new IntersectionObserver((entries) => this.onIntersect(entries), { rootMargin: '200px 0px' });
      this.intersectionObserver.observe(this.viewEl);
    }
    this.resize();
  }

  // ───────────────────────────── API ─────────────────────────────

  /** Rysuje opis sceny. Wspólne elementy płynnie przechodzą, nowe wyrastają, usunięte znikają. */
  render(spec: SceneSpec, opts: RenderOptions = {}): void {
    if (this.destroyed) return;
    this.stopPlay(false);
    const animate = (opts.animate ?? true) && !this.timeline.instant && this.lastSpec !== null;
    let duration = animate ? (spec.transition?.duration ?? DEFAULT_DURATION) : 0;
    if (opts.maxDuration !== undefined) duration = Math.min(duration, opts.maxDuration);
    this.applySpec(spec, { duration, stagger: animate ? (spec.transition?.stagger ?? 0) : 0 }, duration);
  }

  /**
   * Odtwarza animację kroku: w każdej klatce rysuje wprost `frame(t)` dla t od 0 do 1.
   * Obietnica zwraca true, gdy animacja doszła do końca (także po przeskoczeniu), false gdy ją przerwano.
   */
  play(frame: (t: number) => SceneSpec, durationSec: number): Promise<boolean> {
    if (this.destroyed) return Promise.resolve(false);
    this.stopPlay(false);
    // podpis zmienia się w trakcie animacji co klatkę — czytnik ekranu ma go przeczytać dopiero na końcu
    this.captionEl.setAttribute('aria-live', 'off');
    return new Promise<boolean>((resolve) => {
      let tween: Tween | null = null;
      tween = this.timeline.add(
        durationSec,
        (_elapsed, t) => {
          this.applySpec(frame(t), { duration: 0, stagger: 0 }, 0);
        },
        (finished) => {
          if (tween && this.playTween === tween) this.playTween = null;
          this.captionEl.setAttribute('aria-live', 'polite');
          resolve(finished);
        },
      );
      this.playTween = tween.done ? null : tween;
    });
  }

  /** Przeskakuje trwającą animację kroku na koniec. */
  skipPlay(): void {
    this.stopPlay(true);
  }

  get playing(): boolean {
    return this.playTween !== null;
  }

  /** Etykiety logiczne do wyróżnienia (np. ze wskazanego składnika wzoru); null = brak. */
  setHighlight(tags: string[] | null): void {
    this.externalTags = tags && tags.length ? tags : null;
    this.applyHighlight();
  }

  /** Mnożnik prędkości animacji (0,5 / 1 / 2). */
  setSpeed(multiplier: number): void {
    this.timeline.speed = multiplier > 0 ? multiplier : 1;
  }

  /** Tryb „bez animacji": każda zmiana pojawia się od razu. */
  setInstant(instant: boolean): void {
    this.userInstant = instant;
    this.timeline.instant = instant || this.reducedMotion();
    if (this.timeline.instant) this.timeline.finishAll();
  }

  /** Czy animacje są w tej chwili wyłączone (wybór użytkownika albo „ogranicz animacje"). */
  get instant(): boolean {
    return this.timeline.instant;
  }

  /** Wraca do kamery z bieżącego opisu sceny (kasuje obrót i przybliżenie użytkownika). */
  resetView(): void {
    if (this.cameraSpec) this.moveCamera(this.cameraSpec, 0.5);
  }

  get orbitable(): boolean {
    return this.orbitAllowed;
  }

  /** Wymusza przeliczenie rozmiaru (np. po pokazaniu ukrytej zakładki). */
  refresh(): void {
    this.resize();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.timeline.cancelAll();
    if (this.frameHandle) cancelAnimationFrame(this.frameHandle);
    if (this.pickHandle) cancelAnimationFrame(this.pickHandle);
    this.frameHandle = 0;
    this.pickHandle = 0;
    if (this.restoreTimer) window.clearTimeout(this.restoreTimer);
    this.restoreTimer = 0;
    if (this.declutterTimer) window.clearTimeout(this.declutterTimer);
    this.declutterTimer = 0;
    this.resizeObserver.disconnect();
    this.intersectionObserver?.disconnect();
    // nasłuchy zdejmujemy PRZED forceContextLoss, żeby celowe zwolnienie kontekstu nie pokazało komunikatu
    for (const fn of this.cleanups) fn();
    this.cleanups.length = 0;
    for (const view of this.views.values()) this.removeView(view);
    for (const view of this.dying) this.removeView(view);
    this.views.clear();
    this.dying = [];
    this.scene.remove(this.hoverBox);
    this.hoverBox.geometry.dispose();
    this.hoverMat.dispose();
    this.scene.clear();
    this.scene.background = null;
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.pointer = null;
    this.lastSpec = null;
    this.cameraSpec = null;
    this.element.remove();
  }

  // ───────────────────────────── obraz ─────────────────────────────

  private applySpec(spec: SceneSpec, timing: Timing, cameraDuration: number): void {
    const first = this.lastSpec === null;
    this.lastSpec = spec;
    // klocek pod wskaźnikiem mógł odjechać: chowamy dymek i ramkę, po przejściu sprawdzimy ponownie
    this.hideTip();
    this.hoverBox.visible = false;

    // kamera: ruszamy ją tylko wtedy, gdy opis kamery się zmienił (obrót użytkownika zostaje)
    const key = JSON.stringify(spec.camera);
    if (key !== this.cameraKey) {
      this.cameraKey = key;
      this.cameraSpec = spec.camera;
      this.moveCamera(spec.camera, first ? 0 : cameraDuration > 0 ? Math.max(cameraDuration, DEFAULT_DURATION) : 0);
    }

    const ctx: ViewContext = { palette: this.palette, viewSize: this.effectiveViewSize(spec.camera) };
    const highlight = this.highlightSet(spec);
    const highlightKey = highlight ? Array.from(highlight).join('|') : '';
    const highlightChanged = highlightKey !== this.highlightKey;
    this.highlightKey = highlightKey;
    const seen = new Set<string>();
    let total = 0;
    for (const actor of spec.actors) {
      let view = this.views.get(actor.id);
      if (view && !view.accepts(actor)) {
        this.removeView(view);
        view = undefined;
      }
      if (!view) {
        view = createActorView(actor);
        this.views.set(actor.id, view);
        this.scene.add(view.object);
        view.setHighlight(highlight);
      } else if (highlightChanged) {
        view.setHighlight(highlight);
      }
      total = Math.max(total, view.setTarget(actor, timing, ctx));
      seen.add(actor.id);
    }
    for (const [id, view] of Array.from(this.views)) {
      if (seen.has(id)) continue;
      this.views.delete(id);
      if (timing.duration > 0) this.dying.push(view);
      else this.removeView(view);
    }
    if (timing.duration > 0) {
      for (const view of this.dying) total = Math.max(total, view.setTarget(null, timing, ctx));
    } else if (this.dying.length) {
      for (const view of this.dying) this.removeView(view);
      this.dying = [];
    }

    this.updateOverlays(spec);
    const caption = spec.caption ?? '';
    if (this.captionEl.textContent !== caption) this.captionEl.textContent = caption;

    this.sceneTween?.cancel();
    const tween = this.timeline.add(
      total,
      (elapsed) => {
        for (const view of this.views.values()) view.update(elapsed);
        for (const view of this.dying) view.update(elapsed);
      },
      (finished) => {
        if (!finished) return;
        for (const view of this.dying) this.removeView(view);
        this.dying = [];
        this.schedulePick();
      },
    );
    this.sceneTween = tween.done ? null : tween;
    this.invalidate();
  }

  private removeView(view: ActorView): void {
    this.scene.remove(view.object);
    view.dispose();
  }

  private stopPlay(finish: boolean): void {
    const tween = this.playTween;
    if (!tween) return;
    this.playTween = null;
    if (finish) tween.finish();
    else tween.cancel();
  }

  private updateOverlays(spec: SceneSpec): void {
    const overlays = spec.overlays ?? [];
    const sig = overlays.length ? JSON.stringify(overlays) : '';
    if (sig !== this.overlaySig) {
      this.overlaySig = sig;
      const corner = overlays.filter((o) => (o.placement ?? 'corner') === 'corner');
      const full = overlays.filter((o) => o.placement === 'full');
      this.overlayEl.replaceChildren(...corner.map(buildOverlay));
      this.overlayLeftEl.replaceChildren(...overlays.filter((o) => o.placement === 'corner-left').map(buildOverlay));
      this.overlayBottomEl.replaceChildren(...overlays.filter((o) => o.placement === 'bottom').map(buildOverlay));
      this.fullEl.replaceChildren(...full.map(buildOverlay));
      this.fullEl.hidden = full.length === 0;
      // nowa treść paneli przy zwiniętych panelach: znacznik na przycisku
      if (!this.ovOpen && overlays.length > full.length) this.ovToggle.classList.add('is-new');
      this.syncOverlayToggle();
      this.labelRenderer.domElement.style.visibility = full.length || this.contextLost ? 'hidden' : '';
    }
    highlightOverlays(this.viewEl, this.highlightSet(spec));
  }

  private syncOverlayToggle(): void {
    const n = this.overlayEl.childElementCount + this.overlayLeftEl.childElementCount + this.overlayBottomEl.childElementCount;
    this.viewEl.classList.toggle('has-ov', n > 0);
    this.viewEl.classList.toggle('ov-open', this.ovOpen);
    this.ovToggle.setAttribute('aria-expanded', String(this.ovOpen));
    this.ovToggle.textContent = this.ovOpen ? '✕ Ukryj' : n > 1 ? `▤ Pokaż panele (${n})` : '▤ Pokaż panel';
  }

  // ───────────────────────────── podświetlanie ─────────────────────────────

  private highlightSet(spec: SceneSpec | null): ReadonlySet<string> | null {
    const tags =
      this.externalTags ?? this.overlayTags ?? (spec?.emphasize && spec.emphasize.length ? spec.emphasize : null);
    return tags ? new Set(tags) : null;
  }

  private applyHighlight(): void {
    const set = this.highlightSet(this.lastSpec);
    this.highlightKey = set ? Array.from(set).join('|') : '';
    for (const view of this.views.values()) view.setHighlight(set);
    highlightOverlays(this.viewEl, set);
    this.invalidate();
  }

  private reportHover(tags: string[] | null): void {
    const key = tags ? tags.join('\u0001') : '';
    if (key === this.hoverKey) return;
    this.hoverKey = key;
    this.opts.onHover?.(tags && tags.length ? tags : null);
  }

  private onOverlayHover(target: EventTarget | null): void {
    const el = target instanceof Element ? target.closest<HTMLElement>('.ov [data-tag]') : null;
    const tag = el?.dataset.tag;
    const next = tag ? [tag] : null;
    if ((next?.[0] ?? '') === (this.overlayTags?.[0] ?? '')) return;
    this.overlayTags = next;
    this.applyHighlight();
    this.reportHover(next);
  }

  // ───────────────────────────── wskazywanie klocków ─────────────────────────────

  private onPointerMove(ev: PointerEvent): void {
    const rect = this.viewEl.getBoundingClientRect();
    this.pointer = { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
    const overPanel = ev.target instanceof Element && ev.target.closest('.ov') !== null;
    this.overPanel = overPanel;
    if (this.pointerDown || overPanel) {
      this.clearBlockHover(overPanel);
      return;
    }
    this.schedulePick();
  }

  /** Sprawdzenie (najwyżej raz na klatkę), który klocek jest pod wskaźnikiem. */
  private schedulePick(): void {
    if (!this.pointer || this.pointerDown || this.overPanel || this.pickHandle || this.destroyed) return;
    this.pickHandle = requestAnimationFrame(() => {
      this.pickHandle = 0;
      this.pick();
    });
  }

  /**
   * Koniec dotyku palcem lub rysikiem. Stuknięcie (bez przeciągania) działa jak najechanie myszą:
   * klocek pod palcem dostaje ramkę i dymek, a jego etykiety wyróżniają wzór. Stuknięcie w puste miejsce chowa.
   */
  private onTouchUp(ev: PointerEvent): void {
    const start = this.touchStart;
    this.touchStart = null;
    if (ev.pointerType === 'mouse' || !start) return;
    if (!isTap(start, { x: ev.clientX, y: ev.clientY, t: ev.timeStamp })) return;
    const overPanel = ev.target instanceof Element && ev.target.closest('.ov') !== null;
    if (overPanel) return; // panele mają własne wyróżnianie (pointerover)
    const rect = this.viewEl.getBoundingClientRect();
    this.pointer = { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
    this.pointerDown = false;
    this.overPanel = false;
    this.schedulePick();
  }

  private onPointerLeave(): void {
    this.pointer = null;
    this.clearBlockHover(false);
  }

  private clearBlockHover(keepReport: boolean): void {
    this.hideTip();
    if (this.hoverBox.visible) {
      this.hoverBox.visible = false;
      this.invalidate();
    }
    if (!keepReport && !this.overlayTags) this.reportHover(null);
  }

  private hideTip(): void {
    this.tipEl.hidden = true;
  }

  private pick(): void {
    const p = this.pointer;
    if (!p || this.destroyed || this.width === 0 || !this.fullEl.hidden) return;
    const ndc = new THREE.Vector2((p.x / this.width) * 2 - 1, -(p.y / this.height) * 2 + 1);
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(ndc, this.camera);
    let best: PickHit | null = null;
    for (const view of this.views.values()) {
      const hit = view.pick?.(this.raycaster.ray);
      if (hit && (!best || hit.distance < best.distance)) best = hit;
    }
    if (!best) {
      this.clearBlockHover(false);
      return;
    }
    const moved =
      !this.hoverBox.visible ||
      this.hoverBox.position.x !== best.center[0] ||
      this.hoverBox.position.y !== best.center[1] ||
      this.hoverBox.position.z !== best.center[2];
    this.hoverBox.position.set(best.center[0], best.center[1], best.center[2]);
    this.hoverBox.scale.set(best.size[0] * 1.06, best.size[1] * 1.06, best.size[2] * 1.06);
    this.hoverBox.visible = true;
    if (best.item.info) {
      this.tipEl.textContent = best.item.info;
      this.tipEl.hidden = false;
      // dymek obok wskaźnika, ale zawsze w obrębie sceny
      const tw = this.tipEl.offsetWidth;
      const th = this.tipEl.offsetHeight;
      const x = Math.min(Math.max(8, p.x + 14), Math.max(8, this.width - tw - 8));
      const y = p.y + 18 + th > this.height ? p.y - th - 10 : p.y + 18;
      this.tipEl.style.transform = `translate(${Math.round(x)}px, ${Math.round(Math.max(4, y))}px)`;
    } else {
      this.hideTip();
    }
    this.reportHover(best.item.tags && best.item.tags.length ? best.item.tags : null);
    if (moved) this.invalidate(); // nowa klatka tylko wtedy, gdy ramka trafiła na inny klocek
  }

  // ───────────────────────────── kamera ─────────────────────────────

  /** Proporcje obszaru rysunku (szerokość / wysokość); przed pierwszym pomiarem — typowe 16:10. */
  private aspect(): number {
    return this.width > 0 && this.height > 0 ? this.width / this.height : 1.6;
  }

  /**
   * Kamera z opisu dopasowana do bieżących proporcji obszaru: gdy opis podaje `viewWidth`,
   * a obszar jest na to za wąski, kamera ortograficzna pokazuje więcej, a perspektywiczna się odsuwa.
   */
  private specToState(c: CameraSpec): CamState {
    const pos = new THREE.Vector3(...c.position);
    const target = new THREE.Vector3(...c.target);
    const fov = c.fov ?? DEFAULT_FOV;
    const aspect = this.aspect();
    let vh = c.viewHeight ?? (c.mode === 'ortho' ? 12 : viewSizeOf(c));
    if (c.viewWidth !== undefined && c.viewWidth > 0) {
      if (c.mode === 'ortho') {
        vh = Math.max(vh, c.viewWidth / aspect);
      } else {
        const visible = viewSizeOf(c) * aspect;
        if (visible > 0 && visible < c.viewWidth) pos.sub(target).multiplyScalar(c.viewWidth / visible).add(target);
      }
    }
    return { mode: c.mode, pos, target, vh, fov };
  }

  /** Wysokość widocznego obszaru na głębokości celu po dopasowaniu do proporcji. */
  private effectiveViewSize(c: CameraSpec): number {
    const s = this.specToState(c);
    return s.mode === 'ortho' ? s.vh : 2 * s.pos.distanceTo(s.target) * Math.tan(rad(s.fov) / 2);
  }

  private readState(): CamState {
    const mode = this.camera === this.ortho ? 'ortho' : 'persp';
    return {
      mode,
      pos: this.camera.position.clone(),
      target: this.controls.target.clone(),
      vh: mode === 'ortho' ? this.vh / this.ortho.zoom : this.vh,
      fov: this.persp.fov,
    };
  }

  private applyState(s: CamState): void {
    const cam = s.mode === 'ortho' ? this.ortho : this.persp;
    if (cam !== this.camera) {
      this.camera = cam;
      this.controls.object = cam;
    }
    cam.position.copy(s.pos);
    // Patrzenie dokładnie z góry jest nieokreślone (gdzie jest „góra" ekranu?) — minimalne odchylenie.
    const dx = s.pos.x - s.target.x;
    const dz = s.pos.z - s.target.z;
    const dy = Math.abs(s.pos.y - s.target.y);
    if (Math.hypot(dx, dz) < dy * 1e-4) cam.position.z += Math.max(dy, 1) * 2e-4;
    this.vh = s.vh;
    if (s.mode === 'ortho') this.ortho.zoom = 1;
    else this.persp.fov = s.fov;
    this.updateProjection();
    cam.lookAt(s.target);
    this.controls.target.copy(s.target);
  }

  private updateProjection(): void {
    const aspect = this.height > 0 ? this.width / this.height : 1;
    const halfH = this.vh / 2;
    this.ortho.left = -halfH * aspect;
    this.ortho.right = halfH * aspect;
    this.ortho.top = halfH;
    this.ortho.bottom = -halfH;
    this.ortho.updateProjectionMatrix();
    this.persp.aspect = aspect;
    this.persp.updateProjectionMatrix();
  }

  private moveCamera(spec: CameraSpec, duration: number): void {
    const to = this.specToState(spec);
    const from = this.cameraKey && this.lastSpec && duration > 0 ? this.readState() : null;
    this.camTween?.cancel();
    this.camTween = null;
    const orbit = spec.orbit ?? spec.mode === 'persp';
    if (orbit !== this.orbitAllowed) {
      this.orbitAllowed = orbit;
      this.opts.onOrbitChange?.(orbit);
    }
    this.viewEl.classList.toggle('is-orbit', orbit);
    this.renderer.domElement.style.touchAction = stageTouchAction(orbit);
    const dist = Math.max(to.pos.distanceTo(to.target), 1e-3);
    this.controls.minDistance = dist * 0.25;
    this.controls.maxDistance = dist * 4;
    this.controls.minZoom = 0.5;
    this.controls.maxZoom = 8;

    this.userMoved = false;
    const finish = (): void => {
      this.applyState(to);
      this.camMoving = false;
      this.controls.enabled = orbit;
      if (orbit) this.controls.update();
      this.invalidate();
    };
    if (!from || this.timeline.instant) {
      finish();
      return;
    }

    // Zmiana rodzaju kamery: jedziemy kamerą perspektywiczną o tak dobranym kącie, żeby
    // na głębokości celu widać było tyle samo, co w ortograficznej — przełączenie jest wtedy niewidoczne.
    let fromFov = from.fov;
    let toFov = to.fov;
    let travel: 'ortho' | 'persp' = to.mode;
    if (from.mode !== to.mode) {
      travel = 'persp';
      if (from.mode === 'ortho') {
        fromFov = deg(2 * Math.atan(from.vh / (2 * Math.max(from.pos.distanceTo(from.target), 1e-3))));
      } else {
        toFov = deg(2 * Math.atan(to.vh / (2 * dist)));
      }
    }
    const sFrom = new THREE.Spherical().setFromVector3(from.pos.clone().sub(from.target));
    const sTo = new THREE.Spherical().setFromVector3(to.pos.clone().sub(to.target));
    let dTheta = sTo.theta - sFrom.theta;
    if (dTheta > Math.PI) dTheta -= 2 * Math.PI;
    if (dTheta < -Math.PI) dTheta += 2 * Math.PI;
    const thetaStart = sFrom.theta;

    this.camMoving = true;
    this.controls.enabled = false;
    const sph = new THREE.Spherical();
    const state: CamState = { mode: travel, pos: new THREE.Vector3(), target: new THREE.Vector3(), vh: to.vh, fov: to.fov };
    this.camTween = this.timeline.add(
      duration,
      (_elapsed, t) => {
        const p = easeInOutCubic(t);
        state.target.lerpVectors(from.target, to.target, p);
        sph.radius = sFrom.radius + (sTo.radius - sFrom.radius) * p;
        sph.phi = sFrom.phi + (sTo.phi - sFrom.phi) * p;
        sph.theta = thetaStart + dTheta * p;
        state.pos.setFromSpherical(sph).add(state.target);
        state.vh = from.vh + (to.vh - from.vh) * p;
        state.fov = fromFov + (toFov - fromFov) * p;
        this.applyState(state);
      },
      (finished) => {
        this.camTween = null;
        if (finished) finish();
      },
    );
    if (this.camTween.done) this.camTween = null;
  }

  // ───────────────────────────── motyw, rozmiar, klatka ─────────────────────────────

  private reducedMotion(): boolean {
    return document.documentElement.dataset.motion === 'reduced';
  }

  private applyTheme(): void {
    this.palette.refresh();
    this.scene.background = this.palette.variable('--scene-bg', '#ffffff');
    this.hoverMat.color.setRGB(...this.palette.rgb('highlight'));
  }

  private onThemeChange(): void {
    this.applyTheme();
    if (this.lastSpec && !this.playTween) {
      this.sceneTween?.finish();
      this.applySpec(this.lastSpec, { duration: 0, stagger: 0 }, 0);
    }
    this.invalidate();
  }

  private resize(): void {
    if (this.destroyed) return;
    const w = this.viewEl.clientWidth;
    const hgt = this.viewEl.clientHeight;
    if (w === this.width && hgt === this.height) return;
    this.width = w;
    this.height = hgt;
    if (w === 0 || hgt === 0) return;
    // gęstość mogła się zmienić (przeniesienie okna na inny ekran, powiększenie strony)
    this.renderer.setPixelRatio(stagePixelRatio(window.devicePixelRatio));
    this.renderer.setSize(w, hgt, false);
    this.labelRenderer.setSize(w, hgt);
    this.labelRenderer.domElement.style.setProperty('--sl-k', String(labelZoom(w)));
    this.updateProjection();
    // inne proporcje obszaru: kamera domyślna liczona od nowa (chyba że użytkownik już ją obrócił)
    if (this.cameraSpec && !this.userMoved && !this.camMoving) {
      this.applyState(this.specToState(this.cameraSpec));
      if (this.controls.enabled) this.controls.update();
    }
    this.draw();
  }

  private invalidate(): void {
    if (this.destroyed || this.frameHandle) return;
    this.frameHandle = requestAnimationFrame(this.frame);
  }

  private readonly frame = (now: number): void => {
    this.frameHandle = 0;
    if (this.destroyed) return;
    // zegar chodzi także podczas wstrzymania: animacje kroków dochodzą do końca, obietnice play() się spełniają
    const active = this.timeline.tick(now);
    if (this.canDraw()) {
      if (this.controls.enabled && !this.camMoving) this.controls.update();
      this.draw();
    } else {
      this.missedFrame = true;
    }
    if (active) this.invalidate();
  };

  private canDraw(): boolean {
    return stageShouldDraw({ offscreen: this.offscreen, pageHidden: document.hidden, contextLost: this.contextLost });
  }

  private draw(): void {
    if (this.width === 0 || this.height === 0) return;
    if (!this.canDraw()) {
      this.missedFrame = true;
      return;
    }
    this.missedFrame = false;
    this.renderer.render(this.scene, this.camera);
    this.labelRenderer.render(this.scene, this.camera);
    this.declutter();
  }

  private declutter(): void {
    if (this.destroyed) return;
    const now = performance.now();
    if (now - this.declutterAt < 100) {
      if (!this.declutterTimer) {
        this.declutterTimer = window.setTimeout(() => {
          this.declutterTimer = 0;
          this.declutter();
        }, 120);
      }
      return;
    }
    this.declutterAt = now;
    declutterLabels(this.labelRenderer.domElement);
  }

  // ───────────────────────────── wstrzymanie i utrata kontekstu ─────────────────────────────

  /** Po powrocie na ekran albo do karty: dorysowuje pominiętą klatkę. */
  private resumeIfNeeded(): void {
    if (this.missedFrame && this.canDraw()) this.invalidate();
  }

  private onIntersect(entries: IntersectionObserverEntry[]): void {
    const last = entries[entries.length - 1];
    if (!last) return;
    this.offscreen = !last.isIntersecting;
    this.resumeIfNeeded();
  }

  private onVisibilityChange(): void {
    this.resumeIfNeeded();
  }

  private onContextLost(ev: Event): void {
    // bez preventDefault przeglądarka nigdy nie odda kontekstu
    ev.preventDefault();
    if (this.destroyed) return;
    // rysowanie staje (canDraw), ale zegar animacji tyka dalej, żeby trwające kroki doszły do końca
    this.contextLost = true;
    this.hideTip();
    this.showLost(STAGE_LOST_TEXT);
    if (this.restoreTimer) window.clearTimeout(this.restoreTimer);
    this.restoreTimer = window.setTimeout(() => {
      this.restoreTimer = 0;
      if (this.contextLost && !this.destroyed) this.showLost(STAGE_REFRESH_TEXT);
    }, CONTEXT_RESTORE_WAIT_MS);
  }

  private onContextRestored(): void {
    if (this.destroyed) return;
    // Three.js sam odtwarza swój stan (bufory i tekstury wgrywa ponownie z pamięci przy następnym rysowaniu)
    if (this.restoreTimer) window.clearTimeout(this.restoreTimer);
    this.restoreTimer = 0;
    this.contextLost = false;
    try {
      this.applyTheme();
      this.draw();
    } catch {
      this.contextLost = true;
      this.showLost(STAGE_REFRESH_TEXT);
      return;
    }
    this.lostEl.hidden = true;
    this.labelRenderer.domElement.style.visibility = this.fullEl.hidden ? '' : 'hidden';
    this.invalidate();
  }

  private showLost(text: string): void {
    this.lostEl.textContent = text;
    this.lostEl.hidden = false;
    this.labelRenderer.domElement.style.visibility = 'hidden';
  }

  private listen<T extends EventTarget>(target: T, type: string, handler: (ev: any) => void): void {
    target.addEventListener(type, handler as EventListener);
    this.cleanups.push(() => target.removeEventListener(type, handler as EventListener));
  }
}
