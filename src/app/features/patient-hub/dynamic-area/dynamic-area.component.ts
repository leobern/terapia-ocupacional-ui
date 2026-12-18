import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  type TemplateRef,
  untracked,
} from '@angular/core';

import { BannerComponent } from '../../../shared/components/banner/banner.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { DashedFrameComponent } from '../../../shared/components/dashed-frame/dashed-frame.component';
import { IconButtonComponent } from '../../../shared/components/icon-button/icon-button.component';
import { SectionHeaderComponent } from '../../../shared/components/section-header/section-header.component';
import { PhIconComponent } from '../../../shared/icons/ph-icon/ph-icon.component';
import { type MeasureBadge, MeasureChartComponent, type MeasurePoint } from '../charts/measure-chart.component';
import {
  COLUMN_COUNT,
  type DynamicGroup,
  type DynamicLayout,
  type DynamicRecord,
  type LayoutColumns,
  MAX_GROUPS,
  MAX_RECORDS_PER_GROUP,
  TILE_SIZES,
  type TileSize,
} from './dynamic-layout.models';
import {
  addGroup,
  canAddGroup,
  canAddRecord,
  defaultColumns,
  moveItem,
  moveRecord,
  normalizeColumns,
  removeGroup,
  removeRecord,
  renameGroup,
  resizeRecord,
  summarizeChange,
} from './dynamic-layout.ops';
import { DynamicLayoutSource, LayoutConflictError, LayoutLockedError } from './dynamic-layout-source';
import { displayRecord, type RecordDisplay, recordSeries } from './record-display';
import { entrySchemaOf } from './record-entries.models';

const HOLD_MS = 500;

/** Pedido de cadastro de um registro novo no grupo (abre o painel lateral). */
export interface AddRecordRequest {
  readonly groupId: string;
  readonly groupTitle: string;
}

/**
 * Área dinâmica da tela do Paciente (Figma seção 20): grupos com título e registros (tiles) de 25/50/75/100% da largura,
 * que quebram de linha. Cada grupo termina com o tile "+"; abaixo do último fica "Criar grupo". No modo "Organizar tela"
 * (um usuário por vez, com bloqueio) os tiles e grupos se movem, mudam de tamanho, renomeiam e se apagam. A estrutura é a
 * mesma em todas as datas; datas anteriores são somente leitura.
 */
/** Espera pelo segundo clique antes de tratar o primeiro como clique simples. */
const DOUBLE_CLICK_MS = 250;

/** Tamanho padrão mais próximo de uma largura em porcentagem. */
function nearestSize(percent: number): TileSize {
  return TILE_SIZES.reduce((best, size) => (Math.abs(size - percent) < Math.abs(best - percent) ? size : best));
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:pointerdown)': 'pointerOutside($event)' },
  imports: [
    BannerComponent,
    CdkDrag,
    CdkDragHandle,
    CdkDropList,
    ConfirmDialogComponent,
    DashedFrameComponent,
    IconButtonComponent,
    MeasureChartComponent,
    NgTemplateOutlet,
    PhIconComponent,
    SectionHeaderComponent,
  ],
  selector: 'app-dynamic-area',
  styleUrl: './dynamic-area.component.scss',
  templateUrl: './dynamic-area.component.html',
})
export class DynamicAreaComponent {
  readonly patientId = input.required<string>();
  /** Dia mostrado (AAAA-MM-DD): dele vêm os valores dos tiles. */
  readonly day = input.required<string>();
  /** Data anterior: sem botões de cadastro nem de organizar. */
  readonly readOnly = input(false);
  /** Muda quando um valor é gravado fora daqui (painel lateral): a estrutura é lida de novo. */
  readonly reloadKey = input(0);
  /** Cards fixos da tela (paciente, diagnóstico, evoluções…), desenhados pela tela que usa o quadro, por id. */
  readonly fixed = input<Readonly<Record<string, TemplateRef<unknown>>>>({});
  /** Modo "Organizar tela" (o botão do cabeçalho do Hub liga e desliga). */
  readonly organizing = model(false);

  readonly addRecordRequested = output<AddRecordRequest>();
  readonly recordOpened = output<DynamicRecord>();
  /** Toque num card com entradas (glicemia, hábito intestinal...): abre o detalhe no painel lateral. */
  readonly detailOpened = output<DynamicRecord>();

  protected readonly state = signal<'error' | 'loading' | 'ready'>('loading');
  protected readonly layout = signal<DynamicLayout | null>(null);
  protected readonly groups = computed(() => this.layout()?.groups ?? []);
  protected readonly columns = computed<LayoutColumns>(() => this.layout()?.columns ?? defaultColumns([]));
  protected readonly groupById = computed(() => new Map(this.groups().map(g => [g.id, g])));
  protected readonly columnIds = Array.from({ length: COLUMN_COUNT }, (_, i) => `board-col-${i}`);
  /** Quem está com o bloqueio de edição, quando não é o usuário. */
  protected readonly lockedBy = signal<string | null>(null);
  protected readonly conflict = signal(false);
  protected readonly saveFailed = signal(false);
  protected readonly removeGroupTarget = signal<DynamicGroup | null>(null);
  protected readonly maxGroups = MAX_GROUPS;
  protected readonly maxRecords = MAX_RECORDS_PER_GROUP;
  protected readonly canCreateGroup = computed(() => canAddGroup(this.groups()));
  protected readonly canEditStructure = computed(() => !this.readOnly());
  protected readonly removeGroupTitle = computed(() => `Apagar ${this.removeGroupTarget()?.title ?? 'o grupo'}?`);
  protected readonly tileListIds = computed(() => this.groups().map(g => `tiles-${g.id}`));
  /** Registro com o gráfico de detalhes aberto embaixo do tile. */
  protected readonly openTile = signal<string | null>(null);
  protected readonly dragDelay = { mouse: 0, touch: 180 };

  private readonly source = inject(DynamicLayoutSource);
  private holdsLock = false;
  private holdTimer: ReturnType<typeof setTimeout> | null = null;
  private holdOrigin = { x: 0, y: 0 };
  /** Depois de um toque longo que liga o modo, o clique que vem ao soltar não abre o registro. */
  private swallowClick = false;
  private clickTimer: ReturnType<typeof setTimeout> | null = null;
  private token = 0;

  constructor() {
    effect(() => {
      const id = this.patientId();

      this.reloadKey();
      untracked(() => void this.load(id));
    });
    effect(() => {
      const on = this.organizing() && !this.readOnly();

      untracked(() => void (on ? this.startOrganizing() : this.stopOrganizing()));
    });
    inject(DestroyRef).onDestroy(() => {
      if (this.holdsLock) {
        void this.source.releaseLock(this.patientId());
      }
    });
  }

  /** Tecnicamente público para teste e para o botão "Tentar de novo". */
  async load(patientId = this.patientId()): Promise<void> {
    const token = ++this.token;

    try {
      const layout = await this.source.load(patientId);

      if (token === this.token) {
        this.layout.set(layout);
        this.state.set('ready');
      }
    } catch {
      if (token === this.token) {
        this.state.set('error');
      }
    }
  }

  protected display(record: DynamicRecord): RecordDisplay {
    return displayRecord(this.groups(), record, this.day());
  }

  protected tileBasis(size: TileSize): string {
    return `calc(${size}% - ${(8 * (100 - size)) / 100}px)`;
  }

  protected tileLabel(record: DynamicRecord, shown: RecordDisplay): string {
    const value = shown.value === null ? 'sem dado' : `${shown.value} ${shown.unit}`.trim();
    const status = shown.status === null ? '' : `, ${shown.status.label}`;

    return `${record.title}: ${value}${status}`;
  }

  protected canAdd(group: DynamicGroup): boolean {
    return canAddRecord(group);
  }

  /** Clicar e segurar num tile (ou grupo) liga o modo "Organizar tela" (Thiago, 2026-12-14). */
  protected holdStart(event: PointerEvent): void {
    this.holdCancel();
    this.swallowClick = false;
    const onTile = (event.target as Element).closest('.tile:not(.tile--add)') !== null;

    if (!onTile || this.readOnly() || this.organizing()) {
      return;
    }
    this.holdOrigin = { x: event.clientX, y: event.clientY };
    const tile = (event.target as Element).closest('.tile') as HTMLElement;
    const touch = event.pointerType === 'touch';

    this.holdTimer = setTimeout(() => {
      this.holdTimer = null;
      this.swallowClick = true;
      this.organizing.set(true);
      // O tile segurado já fica pronto para mover: o arrastar só existe depois que o modo liga, então o toque que
      // continua pressionado é repassado a ele (Thiago, 2026-12-14).
      setTimeout(() => this.handOverPress(tile, touch), 60);
    }, HOLD_MS);
  }

  protected holdMove(event: PointerEvent): void {
    if (
      this.holdTimer !== null &&
      Math.hypot(event.clientX - this.holdOrigin.x, event.clientY - this.holdOrigin.y) > 8
    ) {
      this.holdCancel();
    }
  }

  /** Clicar fora da área conclui a organização (Thiago, 2026-12-14); o botão do cabeçalho e o arrastar não contam. */
  protected pointerOutside(event: PointerEvent): void {
    const target = event.target as Element | null;

    if (
      this.organizing() &&
      target?.closest('.group, .add--group, [pageHeaderActions], .cdk-drag-preview, app-confirm-dialog') === null
    ) {
      this.organizing.set(false);
    }
  }

  /** Arrastar a alça da borda direita do tile ajusta a largura, encaixando em 25, 50, 75 ou 100%. */
  protected startResize(event: PointerEvent, record: DynamicRecord): void {
    event.preventDefault();
    event.stopPropagation();
    const handle = event.currentTarget as HTMLElement;
    const tile = handle.closest('.tile') as HTMLElement;
    const list = tile.parentElement as HTMLElement;
    const style = getComputedStyle(list);
    const width = list.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const left = tile.getBoundingClientRect().left;
    let size = record.size;

    handle.setPointerCapture(event.pointerId);
    const move = (e: PointerEvent): void => {
      const next = nearestSize(((e.clientX - left) / width) * 100);

      if (next !== size) {
        size = next;
        void this.apply(resizeRecord(this.groups(), record.id, next));
      }
    };
    const end = (): void => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
    };

    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }

  /** Teclado na alça de largura: setas trocam para o tamanho vizinho. */
  protected stepSize(record: DynamicRecord, delta: -1 | 1): void {
    const index = TILE_SIZES.indexOf(record.size) + delta;
    const next = index < 0 ? undefined : TILE_SIZES.at(index);

    if (next !== undefined) {
      void this.apply(resizeRecord(this.groups(), record.id, next));
    }
  }

  protected holdCancel(): void {
    if (this.holdTimer !== null) {
      clearTimeout(this.holdTimer);
      this.holdTimer = null;
    }
  }

  /** Um clique abre os detalhes (o gráfico do histórico); dois cliques abrem a edição. */
  protected tileClick(record: DynamicRecord): void {
    if (this.swallowClick) {
      this.swallowClick = false;

      return;
    }
    if (this.organizing()) {
      return;
    }
    this.clearClickTimer();
    this.clickTimer = setTimeout(() => {
      this.clickTimer = null;
      this.showDetails(record);
    }, DOUBLE_CLICK_MS);
  }

  protected tileDoubleClick(record: DynamicRecord): void {
    this.clearClickTimer();
    if (!this.readOnly() && !this.organizing()) {
      this.openTile.set(null);
      this.recordOpened.emit(record);
    }
  }

  protected series(record: DynamicRecord): readonly MeasurePoint[] {
    return recordSeries(this.groups(), record);
  }

  protected badge(trend: readonly MeasurePoint[]): MeasureBadge {
    const delta = Math.round((trend[trend.length - 1].value - trend[0].value) * 10) / 10;

    if (delta === 0) {
      return { icon: 'check', text: `Estável desde ${trend[0].label}` };
    }

    return {
      icon: delta > 0 ? 'arrow-up' : 'arrow-down',
      text: `${delta > 0 ? '+' : ''}${String(delta).replace('.', ',')} desde ${trend[0].label}`,
    };
  }

  protected decimals(trend: readonly MeasurePoint[]): number {
    return trend.every(p => Number.isInteger(p.value)) ? 0 : 1;
  }

  protected requestAdd(group: DynamicGroup): void {
    this.addRecordRequested.emit({ groupId: group.id, groupTitle: group.title });
  }

  protected createGroup(): void {
    const id = `g-${Date.now().toString(36)}-${this.groups().length}`;

    void this.apply(addGroup(this.groups(), { id, records: [], title: `Grupo ${this.groups().length + 1}` }));
  }

  protected rename(group: DynamicGroup, title: string): void {
    void this.apply(renameGroup(this.groups(), group.id, title));
  }

  /** Teclado: Alt + setas leva o grupo uma posição acima/abaixo ou para o fim da coluna ao lado. */
  protected shiftGroup(group: DynamicGroup, dx: number, dy: number): void {
    const columns = this.columns();
    const column = columns.findIndex(c => c.includes(group.id));
    const index = columns[column].indexOf(group.id);

    if (dx !== 0) {
      const target = Math.min(COLUMN_COUNT - 1, Math.max(0, column + dx));

      void this.apply(this.groups(), moveItem(columns, group.id, target, columns[target].length));
    } else {
      void this.apply(this.groups(), moveItem(columns, group.id, column, index + dy));
    }
  }

  protected askRemoveGroup(group: DynamicGroup): void {
    if (group.records.length === 0) {
      void this.apply(removeGroup(this.groups(), group.id).groups);
    } else {
      this.removeGroupTarget.set(group);
    }
  }

  protected confirmRemoveGroup(): void {
    const target = this.removeGroupTarget();

    this.removeGroupTarget.set(null);
    if (target !== null) {
      void this.apply(removeGroup(this.groups(), target.id).groups);
    }
  }

  /** Soltou um grupo numa coluna (qualquer uma), entre quaisquer cards. */
  protected droppedItem(event: CdkDragDrop<number, number, string>): void {
    void this.apply(this.groups(), moveItem(this.columns(), event.item.data, event.container.data, event.currentIndex));
  }

  protected dropped(event: CdkDragDrop<string, string, string>): void {
    void this.apply(moveRecord(this.groups(), event.item.data, event.container.data, event.currentIndex));
  }

  /** Teclado e leitor de tela: move o tile uma casa antes ou depois, ou para o fim do grupo vizinho. */
  protected shiftRecord(group: DynamicGroup, record: DynamicRecord, delta: -1 | 1): void {
    const groups = this.groups();
    const index = group.records.findIndex(r => r.id === record.id);
    const target = index + delta;

    if (target >= 0 && target < group.records.length) {
      void this.apply(moveRecord(groups, record.id, group.id, target));

      return;
    }
    const neighbourIndex = groups.findIndex(g => g.id === group.id) + delta;
    const neighbour = neighbourIndex < 0 ? undefined : groups.at(neighbourIndex);

    if (neighbour !== undefined) {
      void this.apply(moveRecord(groups, record.id, neighbour.id, delta === 1 ? 0 : neighbour.records.length));
    }
  }

  protected deleteRecord(record: DynamicRecord): void {
    void this.apply(removeRecord(this.groups(), record.id));
  }

  /** Grava a estrutura nova; sem mudança, não grava. Conflito recarrega a tela mais nova. */
  private handOverPress(tile: HTMLElement, touch: boolean): void {
    if (!tile.isConnected) {
      return;
    }
    const { x, y } = this.holdOrigin;
    const point = { bubbles: true, cancelable: true, clientX: x, clientY: y };

    if (touch && typeof Touch !== 'undefined') {
      const t = new Touch({ clientX: x, clientY: y, identifier: Date.now(), target: tile });

      tile.dispatchEvent(
        new TouchEvent('touchstart', { bubbles: true, cancelable: true, changedTouches: [t], touches: [t] }),
      );
    } else {
      tile.dispatchEvent(new MouseEvent('mousedown', { ...point, button: 0 }));
    }
  }

  private clearClickTimer(): void {
    if (this.clickTimer !== null) {
      clearTimeout(this.clickTimer);
      this.clickTimer = null;
    }
  }

  /** Com histórico, abre/fecha o gráfico do registro; sem histórico, vai direto para o valor (se puder editar). */
  private showDetails(record: DynamicRecord): void {
    if (entrySchemaOf(record.typeId) !== null) {
      this.detailOpened.emit(record);
    } else if (this.series(record).length > 0) {
      this.openTile.update(id => (id === record.id ? null : record.id));
    } else if (!this.readOnly()) {
      this.recordOpened.emit(record);
    }
  }

  /** Grava a estrutura nova; sem mudança, não grava. Conflito recarrega a tela mais nova. */
  private async apply(next: readonly DynamicGroup[], columns?: LayoutColumns): Promise<void> {
    const current = this.layout();

    if (current === null) {
      return;
    }
    const cols = normalizeColumns(
      columns ?? current.columns,
      next.map(g => g.id),
    );

    if (next === current.groups && JSON.stringify(cols) === JSON.stringify(current.columns)) {
      return;
    }
    this.saveFailed.set(false);
    // Mostra já (a gravação confirma em seguida): arrastar precisa responder sem esperar.
    this.layout.set({ ...current, columns: cols, groups: next });
    try {
      this.layout.set(
        await this.source.save(current.patientId, next, cols, current.version, summarizeChange(current.groups, next)),
      );
    } catch (error) {
      if (error instanceof LayoutConflictError) {
        this.conflict.set(true);
        await this.load();
      } else if (error instanceof LayoutLockedError) {
        this.lockedBy.set(error.holder);
        this.organizing.set(false);
        await this.load();
      } else {
        this.saveFailed.set(true);
        this.layout.set(current);
      }
    }
  }

  private async startOrganizing(): Promise<void> {
    try {
      await this.source.acquireLock(this.patientId());
      this.holdsLock = true;
      this.lockedBy.set(null);
    } catch (error) {
      this.lockedBy.set(error instanceof LayoutLockedError ? error.holder : null);
      this.organizing.set(false);
    }
  }

  private async stopOrganizing(): Promise<void> {
    if (this.holdsLock) {
      this.holdsLock = false;
      await this.source.releaseLock(this.patientId());
    }
  }
}
