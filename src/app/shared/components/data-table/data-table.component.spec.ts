import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import {
  DataTableActionDirective,
  DataTableCellDirective,
  DataTableColumn,
  DataTableComponent,
  DataTableRowState,
} from './data-table.component';

interface Row {
  readonly id: number;
  readonly name: string;
  readonly state?: DataTableRowState;
}

const COLUMNS: readonly DataTableColumn[] = [
  { key: 'name', label: 'Nome', minWidth: 180, sortable: true, width: 280 },
  { key: 'age', label: 'Idade', minWidth: 110, sortable: true, width: 150 },
  { key: 'goal', label: 'Meta', minWidth: 130, width: 170 },
  { key: 'status', label: 'Status', minWidth: 200, width: 200 },
];

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DataTableActionDirective, DataTableCellDirective, DataTableComponent],
  template: `
    <app-data-table
      ariaLabel="Teste"
      [columns]="columns()"
      [rows]="rows"
      [rowKey]="key"
      [rowState]="state"
      [selectable]="selectable()"
      [sortKey]="sortKey()"
      [sortDir]="sortDir()"
      (sortChange)="sorted.push($event)"
      (rowClick)="clicked.push($event)"
    >
      <ng-template let-row let-key="key" appDataTableCell>
        <span class="cell">{{ key }}:{{ row.name }}</span>
      </ng-template>
      <ng-template let-row appDataTableAction>
        <button type="button" class="open">{{ row.id }}</button>
      </ng-template>
    </app-data-table>
  `,
})
class HostComponent {
  columns = signal<readonly DataTableColumn[]>(COLUMNS);
  rows: Row[] = [
    { id: 1, name: 'Ana' },
    { id: 2, name: 'Bruna', state: 'picked' },
    { id: 3, name: 'Carla', state: 'finished' },
  ];
  selectable = signal(false);
  sortKey = signal<string | null>(null);
  sortDir = signal<'asc' | 'desc'>('asc');
  sorted: string[] = [];
  clicked: unknown[] = [];
  key = (row: Row): number => row.id;
  state = (row: Row): DataTableRowState | null => row.state ?? null;
}

describe('DataTableComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let table: DataTableComponent;
  let el: HTMLElement;

  const q = (selector: string): HTMLElement | null => el.querySelector(selector);
  const handle = (index = 0): HTMLElement => el.querySelectorAll<HTMLElement>('.data-table__resizer')[index];
  const widths = (): number[] => COLUMNS.map(column => table.widths()[column.key]);

  beforeEach(() => {
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    table = fixture.debugElement.children[0].componentInstance as DataTableComponent;
  });

  it('desenha o cabeçalho, as linhas com as células da tela e a seta na coluna fixa', () => {
    expect(Array.from(el.querySelectorAll('th')).map(th => th.textContent?.trim())).toEqual([
      'Nome',
      'Idade',
      'Meta',
      'Status',
      '',
    ]);

    expect(el.querySelectorAll('tbody tr').length).toBe(3);
    expect(el.querySelectorAll('tbody tr:first-child .cell').length).toBe(4);
    expect(q('tbody tr:first-child .cell')?.textContent).toBe('name:Ana');
    expect(q('tbody tr:first-child .data-table__sticky .open')?.textContent).toBe('1');
    expect(q('table')?.getAttribute('aria-label')).toBe('Teste');
  });

  it('a linha ativa (aberta no painel) ganha a classe de ativa', () => {
    host.rows = [{ id: 1, name: 'Ana', state: 'active' }];
    host.columns.set([...COLUMNS]); // o host é OnPush: o signal marca a vista para atualizar
    fixture.detectChanges();

    expect(el.querySelectorAll('.data-table__tr--active').length).toBe(1);
  });

  it('clicar na linha avisa a tela; estados esmaecem ou pintam a linha', () => {
    (q('tbody tr:first-child') as HTMLElement).click();

    expect(host.clicked).toEqual([host.rows[0]]);
    expect(el.querySelectorAll('.data-table__tr--picked').length).toBe(1);
    expect(el.querySelectorAll('.data-table__tr--active').length).toBe(0);
    expect(el.querySelectorAll('.data-table__tr--finished').length).toBe(1);
    expect(q('tbody tr')?.getAttribute('aria-selected')).toBeNull();

    host.selectable.set(true);
    fixture.detectChanges();

    expect(Array.from(el.querySelectorAll('tbody tr')).map(r => r.getAttribute('aria-selected'))).toEqual([
      'false',
      'true',
      'false',
    ]);
  });

  it('o título clicável ordena e mostra a seta na coluna ordenada', () => {
    const sorts = el.querySelectorAll<HTMLElement>('.data-table__sort');

    expect(sorts.length).toBe(2);
    sorts[1].click();

    expect(host.sorted).toEqual(['age']);
    host.sortKey.set('age');
    fixture.detectChanges();

    expect(q('th[aria-sort="ascending"]')).not.toBeNull();
    expect(el.querySelectorAll('.data-table__sort ph-icon').length).toBe(1);
    host.sortDir.set('desc');
    fixture.detectChanges();

    expect(q('th[aria-sort="descending"]')).not.toBeNull();
  });

  it('mostra a linha de divisória da coluna sob o mouse no cabeçalho', () => {
    const th = q('th:nth-child(2)') as HTMLElement;

    th.dispatchEvent(new MouseEvent('mouseenter'));
    fixture.detectChanges();

    expect(q('table')?.getAttribute('data-line')).toBe('2');
    th.dispatchEvent(new MouseEvent('mouseleave'));
    fixture.detectChanges();

    expect(q('table')?.getAttribute('data-line')).toBeNull();

    // a primeira coluna não tem divisória à esquerda
    (q('th:nth-child(1)') as HTMLElement).dispatchEvent(new MouseEvent('mouseenter'));
    fixture.detectChanges();

    expect(q('table')?.getAttribute('data-line')).toBeNull();
  });

  describe('colunas ajustáveis', () => {
    it('tem uma divisória por coluna ajustável (menos a última), com rótulo acessível', () => {
      expect(el.querySelectorAll('.data-table__resizer').length).toBe(3);
      expect(handle(0).getAttribute('role')).toBe('separator');
      expect(handle(0).getAttribute('aria-label')).toContain('Nome');
    });

    it('sem coluna anterior no DOM, parte da largura guardada ao arrastar', () => {
      const detached = document.createElement('span');
      const event = {
        clientX: 0,
        currentTarget: detached,
        pointerId: 1,
        preventDefault: (): void => undefined,
        stopPropagation: (): void => undefined,
      } as unknown as PointerEvent;

      detached.setPointerCapture = (): void => undefined;
      table.startResize(event, 'name');
      detached.dispatchEvent(new PointerEvent('pointermove', { clientX: 20 }));

      expect(table.widths()['name']).toBe(300);
      detached.dispatchEvent(new PointerEvent('pointerup'));

      expect(table.resizing()).toBeNull();
    });

    it('ajusta pelo teclado em passos de 16px, respeita o mínimo e volta ao padrão com Home', () => {
      handle(0).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));

      expect(table.widths()['name']).toBe(296);

      for (let i = 0; i < 40; i++) {
        handle(0).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
      }

      expect(table.widths()['name']).toBe(180);
      handle(0).dispatchEvent(new KeyboardEvent('keydown', { key: 'Home' }));

      expect(table.widths()['name']).toBe(280);
      const ignored = new KeyboardEvent('keydown', { cancelable: true, key: 'a' });

      handle(0).dispatchEvent(ignored);

      expect(ignored.defaultPrevented).toBeFalse();
    });

    it('ajusta arrastando a divisória (mouse) e respeita o máximo', () => {
      const el1 = handle(1);

      el1.setPointerCapture = (): void => undefined;
      const th = (el1.closest('th') as HTMLElement).previousElementSibling as HTMLElement;
      // Sem layout (tabela oculta no teste) vale a largura guardada.
      const startWidth = th.getBoundingClientRect().width || table.widths()['age'];

      el1.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 100, pointerId: 1 }),
      );

      expect(table.resizing()).toBe('age');
      fixture.detectChanges();

      // durante o arrasto a linha fica na borda esquerda do cabeçalho seguinte (Meta = 3ª coluna)
      expect(q('table')?.getAttribute('data-line')).toBe('3');
      el1.dispatchEvent(new PointerEvent('pointermove', { clientX: 400, pointerId: 1 }));

      expect(table.widths()['age']).toBe(Math.min(560, Math.max(110, Math.round(startWidth + 300))));
      el1.dispatchEvent(new PointerEvent('pointermove', { clientX: 5000, pointerId: 1 }));

      expect(table.widths()['age']).toBe(560);
      el1.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }));

      expect(table.resizing()).toBeNull();
    });
  });

  describe('ajustar colunas à largura disponível', () => {
    const clickFit = (clientWidth: number): void => {
      const card = q('.data-table') as HTMLElement;

      Object.defineProperty(card, 'clientWidth', { configurable: true, value: clientWidth });
      // O botão só aparece depois que o usuário ajusta alguma coluna.
      table.fitState.set('needs');
      fixture.detectChanges();
      (q('.data-table__fit') as HTMLElement).click();
      fixture.detectChanges();
    };

    it('encaixa todas as colunas na largura útil (sem rolagem horizontal)', () => {
      clickFit(700);

      const sum = widths().reduce((a, b) => a + b, 0);

      expect(sum).toBeLessThanOrEqual(628);
      expect(sum).toBeGreaterThan(560);
    });

    it('volta ao tamanho padrão quando ele cabe na área útil', () => {
      handle(0).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
      clickFit(1500);

      expect(widths()).toEqual([280, 150, 170, 200]);
    });

    it('nunca passa do mínimo: com pouco espaço todas ficam no mínimo', () => {
      clickFit(300);

      expect(widths()).toEqual([180, 110, 130, 200]);
    });

    it('reparte o que sobra quando alguma coluna bateria no mínimo', () => {
      clickFit(800);

      expect(table.widths()['status']).toBe(200);
      expect(widths().reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(728);
    });

    it('o botão de ajustar some depois de usado e volta quando o usuário redimensiona', () => {
      expect(q('.data-table__fit')).toBeNull();

      handle(0).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
      fixture.detectChanges();

      expect(q('.data-table__fit')).not.toBeNull();
      (q('.data-table__fit') as HTMLElement).click();
      fixture.detectChanges();

      expect(q('.data-table__fit')).toBeNull();
    });
  });

  it('as larguras voltam ao padrão quando as colunas mudam', () => {
    handle(0).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    host.columns.set([{ key: 'name', label: 'Nome', minWidth: 100, width: 111 }, ...COLUMNS.slice(1)]);
    fixture.detectChanges();

    expect(table.widths()['name']).toBe(111);
  });

  it('coluna com align center centraliza o título e as células', () => {
    host.columns.set([{ ...COLUMNS[0], align: 'center' }, ...COLUMNS.slice(1)]);
    fixture.detectChanges();

    expect(q('th')?.classList).toContain('data-table__center');
    expect(q('tbody td')?.classList).toContain('data-table__center');
    expect(q('th:nth-child(2)')?.classList).not.toContain('data-table__center');
  });
});
