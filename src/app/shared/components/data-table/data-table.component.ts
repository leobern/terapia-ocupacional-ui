import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChild,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  NgZone,
  output,
  signal,
  TemplateRef,
  viewChild,
} from '@angular/core';

import { PhIconComponent } from '../../icons/ph-icon/ph-icon.component';

/** Coluna da tabela: largura padrão e mínima em px; `sortable` mostra o título como botão de ordenação. */
export interface DataTableColumn {
  readonly key: string;
  readonly label: string;
  readonly width: number;
  readonly minWidth: number;
  readonly sortable?: boolean;
  /** `center` centraliza o título e o conteúdo da coluna (ex.: a coluna do switch de Padronizar); o padrão é à esquerda. */
  readonly align?: 'center';
}

export type DataTableSortDirection = 'asc' | 'desc';
export type DataTableRowState = 'active' | 'finished' | 'picked';

const MAX_WIDTH = 560;

/** Largura da coluna fixa da direita (a seta de abrir e, no cabeçalho, o botão de ajustar colunas). */
export const ACTION_COLUMN_WIDTH = 72;
export const KEY_STEP = 16;

/** Célula de dados: `<ng-template appDataTableCell let-row let-key="key">` desenha a coluna `key` da linha `row`. */
@Directive({ selector: 'ng-template[appDataTableCell]' })
export class DataTableCellDirective {
  readonly template = inject<TemplateRef<unknown>>(TemplateRef);
}

/** Coluna fixa da direita: `<ng-template appDataTableAction let-row>` (ex.: a seta de abrir a linha). */
@Directive({ selector: 'ng-template[appDataTableAction]' })
export class DataTableActionDirective {
  readonly template = inject<TemplateRef<unknown>>(TemplateRef);
}

/**
 * A tabela do sistema (a mesma da lista de Pacientes, Figma `Pacientes · Desktop`): card com borda, colunas com
 * divisória arrastável (ou setas do teclado; Home volta ao padrão), linha de divisória que segue a coluna no hover,
 * título clicável que ordena, última coluna fixa à direita com a seta e o botão "Ajustar as colunas à largura
 * disponível" (só aparece quando o usuário mexeu ou há rolagem horizontal). Só existe no desktop (md+); no mobile cada
 * tela mostra a sua lista de cards. TODA tabela nova usa este componente do mesmo jeito: não recrie nem ajuste layout
 * por tela (Thiago, 2026-11-28).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, PhIconComponent],
  selector: 'app-data-table',
  styleUrl: './data-table.component.scss',
  templateUrl: './data-table.component.html',
})
export class DataTableComponent {
  readonly columns = input.required<readonly DataTableColumn[]>();
  readonly rows = input.required<readonly unknown[]>();
  readonly ariaLabel = input('');
  /** Coluna ordenada no momento e a direção; a ordenação em si é da tela (`sortChange`). */
  readonly sortKey = input<string | null>(null);
  readonly sortDir = input<DataTableSortDirection>('asc');
  /** Linha clicável (cursor e destaque no hover); o clique sai em `rowClick`. */
  readonly clickable = input(true);
  /** Linhas escolhíveis (ex.: turno): `aria-selected` acompanha o estado `picked`. */
  readonly selectable = input(false);
  /** Estado visual da linha: `finished` esmaece em preto e branco; `picked` pinta o fundo. */
  readonly rowState = input<((row: never) => DataTableRowState | null) | null>(null);
  readonly rowKey = input<((row: never) => unknown) | null>(null);

  readonly sortChange = output<string>();
  readonly rowClick = output<unknown>();

  /** Larguras das colunas (só nesta sessão); volta ao padrão quando as colunas mudam. */
  readonly widths = linkedSignal<readonly DataTableColumn[], Readonly<Record<string, number>>>({
    source: this.columns,
    computation: columns => Object.fromEntries(columns.map(column => [column.key, column.width])),
  });
  /** Largura fixada da coluna da seta depois do 1º arrasto (a tabela também estica essa coluna); `null` = a padrão. */
  readonly actionWidth = signal<number | null>(null);
  readonly resizing = signal<string | null>(null);
  /** Botão de ajustar: só aparece quando as colunas precisam de ajuste (usuário mexeu ou há rolagem). */
  readonly fitState = signal<'needs' | 'fitted'>('fitted');
  /** Coluna sob o mouse no cabeçalho: mostra a linha de divisória contínua. */
  readonly hoverColumn = signal<string | null>(null);
  /** A tabela ganhou rolagem horizontal (mostra a borda da coluna fixa). */
  readonly tableScrolls = signal(false);

  readonly lineIndex = computed(() => {
    const keys = this.columns().map(column => column.key);
    const dragging = this.resizing();

    if (dragging !== null) {
      return keys.indexOf(dragging) + 2;
    }
    const hovered = this.hoverColumn();

    return hovered === null || hovered === keys[0] ? null : keys.indexOf(hovered) + 1;
  });
  readonly tableMinWidth = computed(
    () => Object.values(this.widths()).reduce((sum, width) => sum + width, 0) + ACTION_COLUMN_WIDTH,
  );

  protected readonly cell = contentChild(DataTableCellDirective);
  protected readonly action = contentChild(DataTableActionDirective);

  private readonly tableCard = viewChild<ElementRef<HTMLElement>>('tableCard');

  constructor() {
    const zone = inject(NgZone);

    // Observa o card: a rolagem horizontal só existe quando o conteúdo passa da largura.
    effect(onCleanup => {
      const card = this.tableCard()?.nativeElement;

      if (card === undefined || typeof ResizeObserver === 'undefined') {
        return;
      }
      // O ResizeObserver roda fora da zona: reentra nela para a tela atualizar na hora.
      const update = (): void =>
        zone.run(() => {
          const scrolls = card.scrollWidth > card.clientWidth + 1;

          // Rolagem que passa a existir volta a oferecer o botão de ajustar.
          if (scrolls && !this.tableScrolls()) {
            this.fitState.set('needs');
          }
          this.tableScrolls.set(scrolls);
        });
      const observer = new ResizeObserver(update);

      observer.observe(card);
      if (card.firstElementChild !== null) {
        observer.observe(card.firstElementChild);
      }
      update();
      onCleanup(() => observer.disconnect());
    });
  }

  /** Arrasta a divisória do cabeçalho para ajustar a largura da coluna. */
  startResize(event: PointerEvent, key: string): void {
    const handle = event.currentTarget as HTMLElement;
    const startX = event.clientX;
    const columns = this.columns();
    // O que se vê é a largura renderizada: a tabela estica as colunas até preencher o card (`width: 100%`), então ela é
    // maior que a guardada. Sem fixar isso antes, o primeiro movimento trocava as larguras guardadas pelas renderizadas e
    // a tabela inteira dava um salto. Aqui todas as colunas passam a valer o que se vê.
    const headers = Array.from(handle.closest('tr')?.children ?? []);
    const rendered = { ...this.widths() };

    columns.forEach((column, index) => {
      const width = headers.at(index)?.getBoundingClientRect().width ?? 0;

      if (width > 0) {
        rendered[column.key] = width;
      }
    });
    this.widths.set(rendered);
    this.actionWidth.set(headers.at(columns.length)?.getBoundingClientRect().width || null);
    const startWidth = rendered[key];

    event.preventDefault();
    event.stopPropagation();
    handle.setPointerCapture(event.pointerId);
    this.resizing.set(key);

    const move = (e: PointerEvent): void => this.setWidth(key, startWidth + e.clientX - startX);
    const stop = (): void => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', stop);
      handle.removeEventListener('pointercancel', stop);
      this.resizing.set(null);
    };

    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', stop);
    handle.addEventListener('pointercancel', stop);
  }

  /**
   * Ajusta as colunas à largura útil do card, sem rolagem horizontal. 1º tenta o tamanho padrão; se não couber,
   * reduz em proporção ao padrão; nenhuma passa do mínimo (colunas no mínimo ficam fixas e o resto se reparte). Se nem
   * todas no mínimo cabem, todas ficam no mínimo e a rolagem horizontal continua.
   */
  fitColumns(): void {
    this.actionWidth.set(null);
    const columns = this.columns();
    const defaults = Object.fromEntries(columns.map(column => [column.key, column.width]));
    const minimums = Object.fromEntries(columns.map(column => [column.key, column.minWidth]));
    const card = this.tableCard()?.nativeElement;
    const available = (card?.clientWidth ?? 0) - ACTION_COLUMN_WIDTH;

    // 1ª regra: se o tamanho padrão cabe na área útil, volta ao padrão (a tabela só estica).
    if (columns.reduce((sum, column) => sum + column.width, 0) <= available) {
      this.widths.set(defaults);
      this.fitState.set('fitted');

      return;
    }
    const result: Record<string, number> = { ...minimums };
    let free = columns.map(column => column.key);
    let remaining = available;

    while (free.length > 0 && remaining > 0) {
      const scale = remaining / free.reduce((sum, key) => sum + defaults[key], 0);
      const below = free.filter(key => defaults[key] * scale < minimums[key]);

      if (below.length === 0) {
        free.forEach(key => (result[key] = Math.floor(Math.min(MAX_WIDTH, defaults[key] * scale))));
        break;
      }
      below.forEach(key => (remaining -= minimums[key]));
      free = free.filter(key => !below.includes(key));
    }

    this.widths.set(result);
    this.fitState.set('fitted');
  }

  /** Teclado: setas esquerda e direita ajustam a coluna em passos de 16px; Home volta ao padrão. */
  resizeByKey(event: KeyboardEvent, key: string): void {
    if (event.key === 'Home') {
      this.setWidth(key, this.columns().find(column => column.key === key)?.width ?? 0);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      this.setWidth(key, this.widths()[key] + (event.key === 'ArrowRight' ? KEY_STEP : -KEY_STEP));
    } else {
      return;
    }
    event.preventDefault();
  }

  protected ariaSort(key: string): 'ascending' | 'descending' | 'none' {
    if (this.sortKey() !== key) {
      return 'none';
    }

    return this.sortDir() === 'asc' ? 'ascending' : 'descending';
  }

  protected track(index: number, row: unknown): unknown {
    return this.rowKey()?.(row as never) ?? index;
  }

  protected stateOf(row: unknown): DataTableRowState | null {
    return this.rowState()?.(row as never) ?? null;
  }

  private setWidth(key: string, width: number): void {
    const minimum = this.columns().find(column => column.key === key)?.minWidth ?? 0;
    const clamped = Math.round(Math.min(MAX_WIDTH, Math.max(minimum, width)));

    this.widths.update(current => ({ ...current, [key]: clamped }));
    this.fitState.set('needs');
  }
}
