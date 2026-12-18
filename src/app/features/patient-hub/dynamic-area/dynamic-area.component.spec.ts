import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { NOW } from '../../home/professional-profile';
import { DynamicAreaComponent } from './dynamic-area.component';
import { DynamicLayoutSource, LayoutLockedError } from './dynamic-layout-source';
import { ProvisionalDynamicLayoutSource } from './provisional-dynamic-layout-source';

describe('DynamicAreaComponent', () => {
  let fixture: ComponentFixture<DynamicAreaComponent>;
  let source: ProvisionalDynamicLayoutSource;

  const flush = async (): Promise<void> => {
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const click = async (selector: string, index = 0): Promise<void> => {
    (el().querySelectorAll(selector)[index] as HTMLElement).click();
    await flush();
  };

  const key = async (selector: string, index: number, name: string, alt = true): Promise<void> => {
    (el().querySelectorAll(selector)[index] as HTMLElement).dispatchEvent(
      new KeyboardEvent('keydown', { altKey: alt, bubbles: true, key: name }),
    );
    await flush();
  };

  const create = async (readOnly = false): Promise<void> => {
    fixture = TestBed.createComponent(DynamicAreaComponent);
    fixture.componentRef.setInput('patientId', 'p1');
    fixture.componentRef.setInput('day', '2026-12-14');
    fixture.componentRef.setInput('readOnly', readOnly);
    fixture.detectChanges();
    await flush();
  };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        { provide: NOW, useValue: (): Date => new Date('2026-12-14T10:00:00Z') },
        { provide: DynamicLayoutSource, useExisting: ProvisionalDynamicLayoutSource },
      ],
    });
    source = TestBed.inject(ProvisionalDynamicLayoutSource);
  });

  afterEach(() => localStorage.clear());

  it('mostra os grupos do preset, os tiles e o "+" de cada grupo', async () => {
    await create();

    expect(el().querySelectorAll('.group').length).toBe(4);
    expect(el().querySelectorAll('[data-testid="dynamic-tile"]').length).toBeGreaterThan(10);
    expect(el().querySelector('.tile--add')).toBeNull();

    fixture.componentRef.setInput('organizing', true);
    await flush();

    expect(el().querySelectorAll('.tile--add').length).toBe(4);
    expect(el().textContent).toContain('4 grupos');
    expect(el().textContent).toContain('Ainda não registrado');
  });

  it('clicar e segurar num tile liga o Organizar tela, sem abrir o registro', async () => {
    jasmine.clock().install();
    try {
      await create();
      const opened: string[] = [];

      fixture.componentInstance.recordOpened.subscribe(r => opened.push(r.title));
      const face = el().querySelector('.tile__face') as HTMLElement;
      const down = (x: number): void => {
        face.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: 0 }));
      };

      down(0);
      face.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 30, clientY: 0 }));
      jasmine.clock().tick(600);

      expect(fixture.componentInstance.organizing()).toBeFalse();

      down(0);
      face.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 2, clientY: 0 }));
      face.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      jasmine.clock().tick(600);

      expect(fixture.componentInstance.organizing()).toBeFalse();

      const press = spyOn(face.closest('.tile') as HTMLElement, 'dispatchEvent').and.callThrough();

      down(0);
      jasmine.clock().tick(600);

      expect(fixture.componentInstance.organizing()).toBeTrue();
      jasmine.clock().tick(100);

      expect(press.calls.allArgs().some(([e]) => e.type === 'mousedown')).toBeTrue();
      face.click();

      expect(opened).toEqual([]);
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('mostra o valor e o status do registro quando há dado', async () => {
    const layout = await source.load('p1');
    const nrs = layout.groups[0].records.find(r => r.typeId === 'nrs');

    await source.saveValue('p1', nrs?.id ?? '', '2026-12-14', '4');
    await create();

    expect(el().textContent).toContain('Em risco');
  });

  it('em somente leitura esconde os botões de cadastro', async () => {
    await create(true);

    expect(el().querySelector('.tile--add')).toBeNull();
    expect(el().textContent).not.toContain('Criar grupo');
  });

  it('pede o cadastro ao tocar no "+" e informa o registro ao tocar num tile', async () => {
    await create();
    const added: string[] = [];
    const opened: string[] = [];

    fixture.componentInstance.addRecordRequested.subscribe(r => added.push(r.groupTitle));
    fixture.componentInstance.recordOpened.subscribe(r => opened.push(r.title));
    (el().querySelector('.tile__face') as HTMLElement).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    fixture.componentRef.setInput('organizing', true);
    await flush();
    await click('.add', 0);

    expect(added).toEqual(['Avaliação clínica']);
    expect(opened).toEqual(['Tipo de TN']);
  });

  it('um clique abre o gráfico do histórico, outro fecha; dois cliques abrem a edição; sem histórico, um clique edita', async () => {
    const layout = await source.load('p1');
    const weight = layout.groups.flatMap(g => g.records).find(r => r.typeId === 'weight');

    await source.saveValue('p1', weight?.id ?? '', '2026-12-13', '60');
    await source.saveValue('p1', weight?.id ?? '', '2026-12-14', '62');
    await create();
    const faces = Array.from(el().querySelectorAll<HTMLElement>('.tile__face'));
    const face = faces.find(f => f.textContent?.includes('Peso')) as HTMLElement;
    const opened: string[] = [];

    fixture.componentInstance.recordOpened.subscribe(r => opened.push(r.title));
    face.click();
    await new Promise(resolve => setTimeout(resolve, 300));
    await flush();

    expect(el().querySelector('app-measure-chart')).not.toBeNull();
    expect(opened).toEqual([]);

    face.click();
    await new Promise(resolve => setTimeout(resolve, 300));
    await flush();

    expect(el().querySelector('app-measure-chart')).toBeNull();

    face.click();
    face.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 300));
    await flush();

    expect(opened).toEqual(['Peso']);
    expect(el().querySelector('app-measure-chart')).toBeNull();

    (faces[0] as HTMLElement).click();
    await new Promise(resolve => setTimeout(resolve, 300));

    expect(opened.length).toBe(2);
  });

  it('um clique num card com entradas (glicemia) abre o detalhe no painel lateral, sem gráfico inline', async () => {
    const layout = await source.load('p1');
    const glycemia = {
      id: 'r-glic',
      ranges: [],
      size: 25,
      title: 'Glicemia capilar',
      typeId: 'glycemia',
      unit: 'mg/dL',
      values: {},
    } as const;
    const groups = layout.groups.map((g, i) => (i === 0 ? { ...g, records: [...g.records, glycemia] } : g));

    await source.save('p1', groups, layout.columns, layout.version, 'glicemia');
    await create();
    const details: string[] = [];

    fixture.componentInstance.detailOpened.subscribe(r => details.push(r.title));
    const face = Array.from(el().querySelectorAll<HTMLElement>('.tile__face')).find(f =>
      f.textContent?.includes('Glicemia'),
    ) as HTMLElement;

    face.click();
    await new Promise(resolve => setTimeout(resolve, 300));
    await flush();

    expect(details).toEqual(['Glicemia capilar']);
    expect(el().querySelector('app-measure-chart')).toBeNull();
  });

  it('cria um grupo e para no limite de 4', async () => {
    const layout = await source.load('p1');

    await source.save('p1', layout.groups.slice(0, 3), layout.columns, layout.version, 'menos um');
    await create();
    fixture.componentRef.setInput('organizing', true);
    await flush();

    expect(el().querySelector('.add--group')).not.toBeNull();
    await click('.add--group');

    expect(el().querySelectorAll('.group').length).toBe(4);
    expect(el().querySelector('.add--group')).toBeNull();
    expect(el().textContent).toContain('4 grupos');
  });

  it('organiza: segura o bloqueio, renomeia, move, redimensiona e apaga', async () => {
    await create();
    fixture.componentRef.setInput('organizing', true);
    await flush();

    expect((await source.currentLock('p1'))?.holder).toBeDefined();
    expect(el().querySelector('.group__name')).not.toBeNull();

    const name = el().querySelector('.group__name') as HTMLInputElement;

    name.value = 'Clínica';
    name.dispatchEvent(new Event('change'));
    await flush();

    expect((await source.load('p1')).groups[0].title).toBe('Clínica');

    await key('.tile__face', 0, 'ArrowRight');

    expect((await source.load('p1')).groups[0].records[0].typeId).toBe('device');

    await key('.handle', 0, 'ArrowDown');

    expect((await source.load('p1')).columns[1].indexOf((await source.load('p1')).groups[0].id)).toBe(1);
    await key('.handle', 0, 'ArrowUp');
    await key('.tile__face', 1, 'ArrowLeft');

    const total = (await source.load('p1')).groups.flatMap(g => g.records).length;

    await click('app-icon-button[icon="trash"] button', 1);

    expect((await source.load('p1')).groups.flatMap(g => g.records).length).toBe(total - 1);

    fixture.componentRef.setInput('organizing', false);
    await flush();

    expect(await source.currentLock('p1')).toBeNull();
  });

  it('move o tile entre grupos pelas setas e por soltar', async () => {
    await create();
    fixture.componentRef.setInput('organizing', true);
    await flush();
    const first = await source.load('p1');
    const lastOfFirst = first.groups[0].records.length - 1;

    await key('.tile__face', lastOfFirst, 'ArrowRight');
    const moved = await source.load('p1');

    expect(moved.groups[0].records.length).toBe(lastOfFirst);
    expect(moved.groups[1].records[0].typeId).toBe(first.groups[0].records[lastOfFirst].typeId);

    await key('.tile__face', lastOfFirst, 'ArrowLeft');

    expect((await source.load('p1')).groups[0].records.length).toBe(lastOfFirst + 1);

    const instance = fixture.componentInstance as unknown as {
      droppedGroup(e: { item: { data: string }; currentIndex: number }): void;
      dropped(e: { item: { data: string }; container: { data: string }; currentIndex: number }): void;
    };

    instance.dropped({
      container: { data: first.groups[2].id },
      currentIndex: 0,
      item: { data: first.groups[0].records[0].id },
    });
    await flush();

    expect((await source.load('p1')).groups[2].records[0].id).toBe(first.groups[0].records[0].id);
  });

  it('move o grupo para outra coluna, entre quaisquer cards (soltar e Alt + setas)', async () => {
    await create();
    fixture.componentRef.setInput('organizing', true);
    await flush();
    const layout = await source.load('p1');
    const id = layout.groups[0].id;
    const instance = fixture.componentInstance as unknown as {
      droppedItem(e: { item: { data: string }; container: { data: number }; currentIndex: number }): void;
    };

    instance.droppedItem({ container: { data: 0 }, currentIndex: 1, item: { data: id } });
    await flush();

    expect((await source.load('p1')).columns[0]).toEqual(['patient', id, 'diagnosis']);

    await key('.handle', 0, 'ArrowRight');

    expect((await source.load('p1')).columns[1].at(-1)).toBe(id);

    await key('.handle', 3, 'ArrowRight');

    expect((await source.load('p1')).columns[2].at(-1)).toBe(id);
    await key('.handle', 3, 'ArrowRight');

    expect((await source.load('p1')).columns[2].at(-1)).toBe(id);
  });

  it('ajusta a largura do tile por 25, 50, 75 e 100% (teclado e arraste da alça)', async () => {
    await create();
    fixture.componentRef.setInput('organizing', true);
    await flush();
    const sizeOf = async (): Promise<number> => (await source.load('p1')).groups[0].records[0].size;
    const before = await sizeOf();

    await key('.tile__resize', 0, 'ArrowRight', false);
    const grown = await sizeOf();

    expect(grown).toBeGreaterThanOrEqual(before);
    await key('.tile__resize', 0, 'ArrowLeft', false);
    await key('.tile__resize', 0, 'ArrowLeft', false);
    await key('.tile__resize', 0, 'ArrowLeft', false);
    await key('.tile__resize', 0, 'ArrowLeft', false);
    await key('.tile__resize', 0, 'ArrowLeft', false);

    expect(await sizeOf()).toBe(25);

    const handle = el().querySelector('.tile__resize') as HTMLElement;
    const tile = handle.closest('.tile') as HTMLElement;
    const list = tile.parentElement as HTMLElement;
    const left = tile.getBoundingClientRect().left;
    const style = getComputedStyle(list);
    const width = list.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);

    spyOn(handle, 'setPointerCapture');
    handle.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: left + width / 4 }),
    );
    handle.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: left + width }));
    await flush();

    expect(await sizeOf()).toBe(100);

    handle.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    handle.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: left + width / 4 }));
    await flush();

    expect(await sizeOf()).toBe(100);
  });

  it('clicar fora da área conclui a organização; dentro e no botão do cabeçalho, não', async () => {
    await create();
    fixture.componentRef.setInput('organizing', true);
    await flush();

    const press = (target: Element): void => {
      target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    };

    press(el().querySelector('.tile__face') as Element);

    expect(fixture.componentInstance.organizing()).toBeTrue();

    press(document.body);

    expect(fixture.componentInstance.organizing()).toBeFalse();
  });

  it('apaga um grupo com registros só depois de confirmar', async () => {
    await create();
    fixture.componentRef.setInput('organizing', true);
    await flush();
    await click('.group__edit app-icon-button[icon="trash"] button', 0);

    expect((await source.load('p1')).groups.length).toBe(4);

    const instance = fixture.componentInstance as unknown as { confirmRemoveGroup(): void };

    instance.confirmRemoveGroup();
    await flush();

    expect((await source.load('p1')).groups.length).toBe(3);
  });

  it('apaga na hora um grupo vazio e mostra o erro quando a gravação falha', async () => {
    const layout = await source.load('p1');

    await source.save('p1', layout.groups.slice(0, 3), layout.columns, layout.version, 'menos um');
    await create();
    fixture.componentRef.setInput('organizing', true);
    await flush();
    await click('.add--group');
    const groups = el().querySelectorAll('.group').length;

    await click('.group__edit app-icon-button[icon="trash"] button', groups - 1);

    expect(el().querySelectorAll('.group').length).toBe(groups - 1);

    spyOn(source, 'save').and.rejectWith(new Error('falha'));
    await click('app-icon-button[icon="trash"] button', 1);

    expect(el().textContent).toContain('Não foi possível salvar a organização');
  });

  it('sai do modo se alguém assumir o bloqueio durante a gravação', async () => {
    await create();
    fixture.componentRef.setInput('organizing', true);
    await flush();
    spyOn(source, 'save').and.rejectWith(new LayoutLockedError('Dr. João'));
    await click('app-icon-button[icon="trash"] button', 1);

    expect(fixture.componentInstance.organizing()).toBeFalse();
    expect(el().textContent).toContain('Dr. João está organizando a tela');
  });

  it('não grava quando a mudança não altera nada e trata falha ao pedir o bloqueio', async () => {
    await create();
    const save = spyOn(source, 'save').and.callThrough();
    const instance = fixture.componentInstance as unknown as {
      rename(group: { id: string }, title: string): void;
      shiftRecord(group: unknown, record: unknown, delta: -1 | 1): void;
    };
    const layout = await source.load('p1');

    instance.rename(layout.groups[0], '   ');
    instance.shiftRecord(layout.groups[0], layout.groups[0].records[0], -1);
    await flush();

    expect(save).not.toHaveBeenCalled();

    spyOn(source, 'acquireLock').and.rejectWith(new Error('falha'));
    fixture.componentRef.setInput('organizing', true);
    await flush();

    expect(fixture.componentInstance.organizing()).toBeFalse();
    expect(el().textContent).not.toContain('está organizando');
  });

  it('libera o bloqueio ao destruir a tela em modo de organizar', async () => {
    await create();
    fixture.componentRef.setInput('organizing', true);
    await flush();
    fixture.destroy();
    await Promise.resolve();

    expect(await source.currentLock('p1')).toBeNull();
  });

  it('avisa quando outra pessoa está organizando e não entra no modo', async () => {
    const until = new Date('2026-12-14T10:04:00Z').toISOString();

    localStorage.setItem('conductia:dynamic-layout-lock:v1:p1', JSON.stringify({ holder: 'Dr. João', until }));
    await create();
    fixture.componentRef.setInput('organizing', true);
    await flush();

    expect(el().textContent).toContain('Dr. João está organizando a tela');
    expect(fixture.componentInstance.organizing()).toBeFalse();
  });

  it('recarrega a tela mais nova quando há conflito de versão', async () => {
    await create();
    fixture.componentRef.setInput('organizing', true);
    await flush();
    const layout = await source.load('p1');

    await source.save('p1', layout.groups.slice(0, 2), layout.columns, layout.version, 'outra pessoa');
    await click('app-icon-button[icon="trash"] button', 1);

    expect(el().textContent).toContain('reorganizada por outra pessoa');
  });

  it('mostra o erro de carga e tenta de novo', async () => {
    const real = source.load.bind(source);
    let calls = 0;

    spyOn(source, 'load').and.callFake(patientId =>
      calls++ === 0 ? Promise.reject(new Error('falha')) : real(patientId),
    );
    await create();

    expect(el().textContent).toContain('Não foi possível carregar');
    await click('.area__link');

    expect(el().querySelectorAll('.group').length).toBe(4);
  });
});
