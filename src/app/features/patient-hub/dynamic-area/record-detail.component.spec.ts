import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { ClinicalParamsService } from '../../../shared/clinical-rules/clinical-params.service';
import { AssistantEditorController } from '../../../shared/services/assistant-editor-controller.service';
import { NOW } from '../../home/professional-profile';
import { PrescriptionSource } from '../prescription/prescription-source';
import { type DynamicRecord } from './dynamic-layout.models';
import { DynamicLayoutSource } from './dynamic-layout-source';
import { ProvisionalDynamicLayoutSource } from './provisional-dynamic-layout-source';
import { RecordDetailComponent } from './record-detail.component';

describe('RecordDetailComponent', () => {
  let fixture: ComponentFixture<RecordDetailComponent>;
  let source: ProvisionalDynamicLayoutSource;
  let controller: AssistantEditorController;
  let saved: number;
  const glycemia: DynamicRecord = {
    id: 'r-glic',
    ranges: [],
    size: 50,
    title: 'Glicemia capilar',
    typeId: 'glycemia',
    unit: 'mg/dL',
    values: {},
  };
  const handgrip: DynamicRecord = { ...glycemia, id: 'r-hand', title: 'Handgrip', typeId: 'handgrip', unit: 'kgf' };

  const flush = async (): Promise<void> => {
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const open = async (record: DynamicRecord, readOnly = false): Promise<void> => {
    fixture = TestBed.createComponent(RecordDetailComponent);
    fixture.componentRef.setInput('patientId', 'p1');
    fixture.componentRef.setInput('record', record);
    fixture.componentRef.setInput('day', '2026-12-14');
    fixture.componentRef.setInput('readOnly', readOnly);
    fixture.componentRef.setInput('saved', (): void => {
      saved++;
    });
    fixture.detectChanges();
    await flush();
  };
  const type = async (selector: string, index: number, text: string): Promise<void> => {
    const input = el().querySelectorAll(selector)[index] as HTMLInputElement;

    input.value = text;
    input.dispatchEvent(new Event('input'));
    await flush();
  };
  const actionIds = (): string[] =>
    controller
      .active()
      ?.actions()
      .map(a => a.id) ?? [];
  const seed = async (day: string, min: string, max: string, time: string | null = null): Promise<void> => {
    await source.addEntry('p1', 'r-glic', { day, fields: { max, min }, note: null, time });
  };

  beforeEach(() => {
    localStorage.clear();
    saved = 0;
    TestBed.configureTestingModule({
      providers: [
        { provide: NOW, useValue: (): Date => new Date('2026-12-14T10:00:00Z') },
        { provide: DynamicLayoutSource, useExisting: ProvisionalDynamicLayoutSource },
      ],
    });
    source = TestBed.inject(ProvisionalDynamicLayoutSource);
    controller = TestBed.inject(AssistantEditorController);
  });

  afterEach(() => localStorage.clear());

  it('sem registros mostra uma frase única e nenhum gráfico', async () => {
    await open(glycemia);

    expect(el().textContent).toContain('Glicemia capilar ainda não registrada.');
    expect(el().querySelector('app-measure-chart')).toBeNull();
    expect(el().textContent).toContain('Faixa-alvo: 70 a 180');
    expect(actionIds()).toEqual([]);
  });

  it('com 2 ou mais dias desenha uma linha para a mínima e outra para a máxima', async () => {
    await seed('2026-12-13', '70', '150');
    await seed('2026-12-14', '80', '190');
    await open(glycemia);

    expect(el().querySelectorAll('app-measure-chart').length).toBe(2);
    expect(el().querySelectorAll('[data-testid="record-entry"]').length).toBe(2);
    expect(el().textContent).toContain('80 mg/dL · 190 mg/dL');
  });

  it('o salvar verde só aparece com os campos obrigatórios; registrar grava com hora e observação', async () => {
    await open(glycemia);
    await type('.detail__input', 0, '72');

    expect(actionIds()).toEqual([]);
    await type('.detail__input', 1, '160');

    expect(actionIds()).toEqual(['save']);
    await type('input[type="time"]', 0, '08:30');
    await type('.detail__input:not([type="time"]):not([inputmode])', 0, 'em jejum');
    controller.run('save');
    await flush();

    const [entry] = await source.entries('p1', 'r-glic');

    expect(entry).toEqual(
      jasmine.objectContaining({
        day: '2026-12-14',
        fields: { max: '160', min: '72' },
        note: 'em jejum',
        time: '08:30',
      }),
    );

    expect(saved).toBe(1);
    expect(el().querySelectorAll('[data-testid="record-entry"]').length).toBe(1);
  });

  it('mostra os 7 últimos e a internação toda sob pedido', async () => {
    await Promise.all(
      Array.from({ length: 9 }, (_, i) => seed(`2026-12-${String(i + 1).padStart(2, '0')}`, '70', '150')),
    );
    await open(glycemia);

    expect(el().querySelectorAll('[data-testid="record-entry"]').length).toBe(7);
    (el().querySelector('.detail__more') as HTMLButtonElement).click();
    await flush();

    expect(el().querySelectorAll('[data-testid="record-entry"]').length).toBe(9);
    expect(el().querySelector('.detail__more')?.textContent).toContain('Ver só os 7 últimos');
  });

  it('remove um registro', async () => {
    await seed('2026-12-14', '70', '150');
    await open(glycemia);
    (el().querySelector('app-icon-button') as HTMLElement).click();
    await flush();

    expect(await source.entries('p1', 'r-glic')).toEqual([]);
    expect(el().textContent).toContain('ainda não registrada');
  });

  it('o lado escolhido separa as linhas e vem do esquema do tipo', async () => {
    await Promise.all(
      [
        ['2026-12-13', 'Direito', '30'],
        ['2026-12-14', 'Direito', '32'],
        ['2026-12-13', 'Esquerdo', '28'],
        ['2026-12-14', 'Esquerdo', '29'],
      ].map(([day, side, value]) =>
        source.addEntry('p1', 'r-hand', { day, fields: { side, value }, note: null, time: null }),
      ),
    );
    await open(handgrip);

    expect(el().querySelectorAll('app-measure-chart').length).toBe(2);
    expect(el().querySelector('app-dropdown-select')).not.toBeNull();
    expect(el().textContent).toContain('Direito · 32 kgf');
  });

  it('em somente leitura não há formulário nem remover', async () => {
    await seed('2026-12-14', '70', '150');
    await open(glycemia, true);

    expect(el().querySelector('.detail__form')).toBeNull();
    expect(el().querySelector('app-icon-button')).toBeNull();
    expect(actionIds()).toEqual([]);
  });

  it('falha ao carregar mostra o aviso', async () => {
    spyOn(source, 'entries').and.rejectWith(new Error('x'));
    await open(glycemia);

    expect(el().querySelector('[role="alert"]')).not.toBeNull();
  });

  it('falha ao gravar mantém os dados e avisa', async () => {
    await open(glycemia);
    await type('.detail__input', 0, '72');
    await type('.detail__input', 1, '160');
    spyOn(source, 'addEntry').and.rejectWith(new Error('x'));
    controller.run('save');
    await flush();

    expect(el().querySelector('[role="alert"]')).not.toBeNull();
    expect(saved).toBe(0);
  });

  it('tipo sem esquema não mostra nada', async () => {
    await open({ ...glycemia, typeId: 'weight' });

    expect(el().querySelector('.detail__form')).toBeNull();
  });

  it('tolerância (só seleções) já pode ser registrada com as opções padrão e não desenha gráfico', async () => {
    await open({ ...glycemia, id: 'r-tol', title: 'Tolerância', typeId: 'tolerance', unit: '' });

    expect(actionIds()).toEqual(['save']);
    controller.run('save');
    await flush();

    const [entry] = await source.entries('p1', 'r-tol');

    expect(entry.fields).toEqual({ distension: 'Ausente', nausea: 'Ausente', pain: 'Ausente', vomiting: 'Ausente' });
    expect(el().querySelector('app-measure-chart')).toBeNull();
    expect(el().textContent).toContain('Ausente · Ausente · Ausente · Ausente');
  });

  it('dispositivo e recebido têm esquema próprio', async () => {
    await open({ ...glycemia, id: 'r-dev', title: 'Dispositivo', typeId: 'device', unit: '' });

    expect(el().querySelectorAll('app-dropdown-select').length).toBe(7);
    await open({ ...glycemia, id: 'r-rec', title: 'Recebido', typeId: 'received', unit: 'mL' });

    expect(actionIds()).toEqual([]);
    await type('.detail__input', 0, '900');

    expect(actionIds()).toEqual(['save']);
  });

  it('recebido × previsto: soma o dia, mostra o % e destaca abaixo do corte', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: NOW, useValue: (): Date => new Date('2026-12-14T10:00:00Z') },
        { provide: DynamicLayoutSource, useExisting: ProvisionalDynamicLayoutSource },
        {
          provide: PrescriptionSource,
          useValue: { load: (): Promise<unknown[]> => Promise.resolve([{ route: 'NE', volumeMl: 1000 }]) },
        },
      ],
    });
    source = TestBed.inject(ProvisionalDynamicLayoutSource);
    controller = TestBed.inject(AssistantEditorController);
    await source.addEntry('p1', 'r-rec', { day: '2026-12-14', fields: { value: '500' }, note: null, time: null });
    await source.addEntry('p1', 'r-rec', { day: '2026-12-14', fields: { value: '300' }, note: null, time: null });
    await open({ ...glycemia, id: 'r-rec', title: 'Recebido', typeId: 'received', unit: 'mL' });
    const text = (): string =>
      el().querySelector('[data-testid="received-summary"]')?.textContent?.replace(/\s+/gu, ' ').trim() ?? '';

    expect(text()).toBe('Recebido 800 de 1000 mL previstos (80%)');
    await source.addEntry('p1', 'r-rec', { day: '2026-12-13', fields: { value: '100' }, note: null, time: null });
    fixture.destroy();
    await open({ ...glycemia, id: 'r-rec', title: 'Recebido', typeId: 'received', unit: 'mL' });

    expect(text()).toContain('(80%)');
    expect(el().querySelector('.detail__hint--low')).toBeNull();
  });

  it('recebido abaixo do corte vem destacado', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: NOW, useValue: (): Date => new Date('2026-12-14T10:00:00Z') },
        { provide: DynamicLayoutSource, useExisting: ProvisionalDynamicLayoutSource },
        {
          provide: PrescriptionSource,
          useValue: { load: (): Promise<unknown[]> => Promise.resolve([{ route: 'NP', volumeMl: 1000 }]) },
        },
      ],
    });
    source = TestBed.inject(ProvisionalDynamicLayoutSource);
    await source.addEntry('p1', 'r-rec', { day: '2026-12-14', fields: { value: '400' }, note: null, time: null });
    await open({ ...glycemia, id: 'r-rec', title: 'Recebido', typeId: 'received', unit: 'mL' });

    expect(el().querySelector('.detail__hint--low')?.textContent).toContain('abaixo do esperado');
  });

  it('dispositivo: itens começam "não avaliado"; o resumo conta os alterados e o chip diz "Registrar avaliação"', async () => {
    await open({ ...glycemia, id: 'r-dev', title: 'Dispositivo', typeId: 'device', unit: '' });

    expect(
      controller
        .active()
        ?.actions()
        .map(a => a.label),
    ).toEqual(['Registrar avaliação']);
    await source.addEntry('p1', 'r-dev', {
      day: '2026-12-14',
      fields: { site: 'Nasal', skin: 'Alterado', fixation: 'Alterado', patency: 'Sem alteração' },
      note: null,
      time: null,
    });
    await source.addEntry('p1', 'r-dev', {
      day: '2026-12-13',
      fields: { site: 'Oral', skin: 'Sem alteração' },
      note: null,
      time: null,
    });
    await source.addEntry('p1', 'r-dev', { day: '2026-12-12', fields: { site: 'Oral' }, note: null, time: null });
    fixture.destroy();
    await open({ ...glycemia, id: 'r-dev', title: 'Dispositivo', typeId: 'device', unit: '' });
    const lines = Array.from(el().querySelectorAll('.detail__item-value')).map(n => n.textContent?.trim());

    expect(lines).toEqual(['Nasal · alterado: pele, fixação (+2)', 'Oral · sem alteração', 'Oral · não avaliado']);
  });

  it('recebido usa o corte do hospital (gestor) e ignora entrada sem valor; sem prescrição nada aparece', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: NOW, useValue: (): Date => new Date('2026-12-14T10:00:00Z') },
        { provide: DynamicLayoutSource, useExisting: ProvisionalDynamicLayoutSource },
        {
          provide: ClinicalParamsService,
          useValue: { forHospital: (): Promise<{ lowReceivedPct: number }> => Promise.resolve({ lowReceivedPct: 90 }) },
        },
        {
          provide: PrescriptionSource,
          useValue: { load: (): Promise<unknown[]> => Promise.resolve([{ route: 'NE', volumeMl: 1000 }]) },
        },
      ],
    });
    source = TestBed.inject(ProvisionalDynamicLayoutSource);
    await source.addEntry('p1', 'r-rec', { day: '2026-12-14', fields: { value: '850' }, note: null, time: null });
    await source.addEntry('p1', 'r-rec', { day: '2026-12-14', fields: {}, note: 'sem valor', time: null });
    fixture = TestBed.createComponent(RecordDetailComponent);
    fixture.componentRef.setInput('patientId', 'p1');
    fixture.componentRef.setInput('record', {
      ...glycemia,
      id: 'r-rec',
      title: 'Recebido',
      typeId: 'received',
      unit: 'mL',
    });
    fixture.componentRef.setInput('day', '2026-12-14');
    fixture.componentRef.setInput('hospitalId', 3);
    fixture.detectChanges();
    await flush();

    expect(el().querySelector('.detail__hint--low')?.textContent).toContain('(85%)');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: NOW, useValue: (): Date => new Date('2026-12-14T10:00:00Z') },
        { provide: DynamicLayoutSource, useExisting: ProvisionalDynamicLayoutSource },
        { provide: PrescriptionSource, useValue: { load: (): Promise<unknown[]> => Promise.reject(new Error('x')) } },
      ],
    });
    source = TestBed.inject(ProvisionalDynamicLayoutSource);
    await open({ ...glycemia, id: 'r-rec', title: 'Recebido', typeId: 'received', unit: 'mL' });

    expect(el().querySelector('[data-testid="received-summary"]')).toBeNull();
  });
});
