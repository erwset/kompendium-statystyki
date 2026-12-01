/**
 * Panele HTML sceny: tabela i drzewo — inny zapis tych samych liczb, obok sceny albo zamiast niej.
 * Komórki i węzły z etykietą logiczną (tag) dostają atrybut data-tag i biorą udział w podświetlaniu.
 */
import type { OverlaySpec, TableOverlay, TreeNode, TreeOverlay } from './types';
import { h } from './dom';

function cssColor(color: string): string {
  return color.startsWith('#') ? color : `var(--c-${color})`;
}

function buildTable(spec: TableOverlay): HTMLElement {
  const head = h('tr', null, h('th', { class: 'ov-corner' }), spec.columns.map((c) => h('th', { scope: 'col' }, c)));
  const rows = spec.rows.map((row) =>
    h(
      'tr',
      null,
      h('th', { scope: 'row' }, row.header),
      row.cells.map((cell) =>
        h(
          'td',
          {
            class: cell.strong ? 'ov-cell is-strong' : 'ov-cell',
            dataset: { tag: cell.tag },
            tabindex: cell.tag ? '0' : null,
          },
          cell.text,
        ),
      ),
    ),
  );
  return h('table', { class: 'ov-table' }, h('thead', null, head), h('tbody', null, rows));
}

function buildNode(node: TreeNode): HTMLElement {
  const box = h(
    'div',
    {
      class: 'tree-node',
      dataset: { tag: node.tag },
      tabindex: node.tag ? '0' : null,
      style: node.color ? `--node-color: ${cssColor(node.color)}` : null,
    },
    h('span', { class: 'tree-label' }, node.label),
    node.value !== undefined ? h('span', { class: 'tree-value' }, node.value) : null,
  );
  return h(
    'li',
    null,
    node.edge ? h('span', { class: 'tree-edge' }, node.edge) : null,
    box,
    node.children && node.children.length ? h('ul', null, node.children.map(buildNode)) : null,
  );
}

function buildTree(spec: TreeOverlay): HTMLElement {
  return h('ul', { class: 'ov-tree' }, buildNode(spec.root));
}

/** Buduje panel dla jednego opisu. */
export function buildOverlay(spec: OverlaySpec): HTMLElement {
  return h(
    'section',
    { class: `ov ov-${spec.placement ?? 'corner'}`, dataset: { overlay: spec.id }, 'aria-label': spec.title ?? 'Panel' },
    spec.title ? h('h4', { class: 'ov-title' }, spec.title) : null,
    spec.kind === 'table' ? buildTable(spec) : buildTree(spec),
  );
}

/** Oznacza komórki i węzły: pasujące do zestawu etykiet — wyróżnione, pozostałe — przygaszone. */
export function highlightOverlays(root: HTMLElement, tags: ReadonlySet<string> | null): void {
  for (const el of Array.from(root.querySelectorAll<HTMLElement>('.ov-cell, .tree-node'))) {
    const tag = el.dataset.tag;
    const lit = !!tags && !!tag && tags.has(tag);
    el.classList.toggle('is-lit', lit);
    el.classList.toggle('is-dim', !!tags && !lit);
  }
}
