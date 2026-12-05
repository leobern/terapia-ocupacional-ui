import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AiAssistantService } from '../../../shared/services/ai-assistant.service';
import { AssistantEditorController } from '../../../shared/services/assistant-editor-controller.service';
import { ConnectivityService } from '../../../shared/services/connectivity.service';
import { NOW, ProfessionalProfileReader } from '../../home/professional-profile';
import { Formula } from '../../pharmacy/formulas.models';
import { FormulasApi } from '../../pharmacy/formulas-api';
import { NutritionTargetsReader } from '../plan/nutrition-targets-reader';
import { Prescription, PrescriptionSaveRequest } from './prescription.models';
import {
  legacyOtherRouteHint,
  NO_LAST_PRESCRIPTION_HINT,
  PRESCRIPTION_LOAD_FAILED_HINT,
  PRESCRIPTION_OFFLINE_HINT,
  PRESCRIPTION_SAVE_FAILED_HINT,
  PrescriptionEditorComponent,
} from './prescription-editor.component';
import { PrescriptionSource } from './prescription-source';

const FORMULA = {
  category: 'standard',
  fiber: false,
  id: 'f1',
  kcalPerMl: 1,
  lactose: false,
  name: 'Fórmula A',
  proteinPerMl: 0.04,
  standardized: true,
  sucrose: false,
} as unknown as Formula;

const LAST: Prescription = {
  at: '2026-05-27T10:00:00.000Z',
  author: 'Dr. X',
  formulaId: 'f1',
  formulaName: 'Fórmula A',
  kcalPerMl: 1,
  modality: 'intermittent',
  nursingNotes: 'Cabeceira elevada',
  pauseTimes: ['20:00'],
  proteinPerMl: 0.04,
  route: 'NE',
  startTime: '08:00',
  volumeMl: 1200.5,
};

const PARENTERAL = { ...FORMULA, category: 'parenteral', id: 'np1', name: 'Bolsa parenteral' } as Formula;

const POWDER = { ...FORMULA, id: 'p1', name: 'Módulo em pó', unit: 'g' } as Formula;

class FakeSource extends PrescriptionSource {
  stored: readonly Prescription[] = [];
  saves: PrescriptionSaveRequest[] = [];
  failSave = false;
  failLoad = false;

  load(): Promise<readonly Prescription[]> {
    return this.failLoad ? Promise.reject(new Error('x')) : Promise.resolve(this.stored);
  }

  save(request: PrescriptionSaveRequest): Promise<readonly Prescription[]> {
    if (this.failSave) {
      return Promise.reject(new Error('x'));
    }
    this.saves.push(request);

    return Promise.resolve(request.prescriptions);
  }

  loadActive(): Promise<never[]> {
    return Promise.resolve([]);
  }

  loadReview(): Promise<null> {
    return Promise.resolve(null);
  }

  keep(): Promise<never> {
    return Promise.reject(new Error('x'));
  }
}

describe('PrescriptionEditorComponent', () => {
  let fixture: ComponentFixture<PrescriptionEditorComponent>;
  let source: FakeSource;
  let saved: jasmine.Spy;
  let catalogFails: boolean;
  let hasTargets: boolean;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const text = (): string => root().textContent.replace(/\s+/gu, ' ');
  const controller = (): AssistantEditorController => TestBed.inject(AssistantEditorController);
  const actionIds = (): string[] =>
    controller()
      .active()
      ?.actions()
      .map(a => a.id) ?? [];
  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await new Promise(resolve => setTimeout(resolve));
    fixture.detectChanges();
  };
  const fill = async (id: string, value: string, event: 'change' | 'input' = 'input'): Promise<void> => {
    const el = root().querySelector(`#${id}`) as HTMLInputElement;

    el.value = value;
    el.dispatchEvent(new Event(event));
    await settle();
  };
  const run = async (id: string): Promise<void> => {
    controller().run(id);
    await settle();
  };
  const fillValid = async (): Promise<void> => {
    await fill('rx-formula', 'Fórmula A', 'change');
    await fill('rx-rate', '50');
    await fill('rx-start', '08:00');
  };

  beforeEach(async () => {
    source = new FakeSource();
    saved = jasmine.createSpy('saved');
    catalogFails = false;
    hasTargets = true;
    TestBed.configureTestingModule({
      providers: [
        { provide: PrescriptionSource, useValue: source },
        {
          provide: FormulasApi,
          useValue: {
            listStandardizedForPatient: (): Promise<readonly Formula[]> =>
              catalogFails ? Promise.reject(new Error('x')) : Promise.resolve([FORMULA, POWDER, PARENTERAL]),
          },
        },
        {
          provide: NutritionTargetsReader,
          useValue: {
            current: (): Promise<{ kcalPerDay: number; proteinPerDay: number } | null> =>
              Promise.resolve(hasTargets ? { kcalPerDay: 1800, proteinPerDay: 80 } : null),
          },
        },
        { provide: NOW, useValue: (): Date => new Date(2026, 4, 28, 12, 0) },
        {
          provide: ProfessionalProfileReader,
          useValue: { read: (): { name: string; role: string } => ({ name: 'Michelle', role: 'doctor' }) },
        },
      ],
    });
    TestBed.inject(ConnectivityService).online.set(true);
  });

  const create = async (): Promise<void> => {
    fixture = TestBed.createComponent(PrescriptionEditorComponent);
    fixture.componentRef.setInput('patientId', 'p1');
    fixture.componentRef.setInput('hospitalId', 1);
    fixture.componentRef.setInput('saved', saved);
    await settle();
  };

  it('abre com a modalidade Contínua selecionada e só os campos dela', async () => {
    await create();

    expect((root().querySelector('#rx-modality') as HTMLSelectElement).value).toBe('Contínua');
    expect(text()).toContain('Contínua: 22 h de infusão por dia.');
    expect(root().querySelector('#rx-rate')).not.toBeNull();
    expect(root().querySelector('#rx-end')).toBeNull();
    expect(root().querySelector('#rx-stage-volume')).toBeNull();
    expect(actionIds()).toEqual(['last', 'save']);
  });

  it('troca os campos conforme a modalidade e calcula o volume diário', async () => {
    await create();
    await fillValid();

    expect(text()).toContain('Volume diário: 1.100 mL/dia');
    await fill('rx-modality', 'Cíclica', 'change');
    await fill('rx-end', '18:00');

    expect(text()).toContain('Volume diário: 500 mL/dia');
    await fill('rx-modality', 'Intermitente', 'change');

    expect(root().querySelector('#rx-rate')).toBeNull();
    await fill('rx-stage-volume', '300');
    await fill('rx-stage-count', '4');
    await fill('rx-stage-minutes', '60');
    await fill('rx-interval', '6');

    expect(text()).toContain('Volume diário: 1.200 mL/dia');
  });

  it('calcula o aporte ao preencher e salva a prescrição, fechando o painel', async () => {
    await create();
    const assistant = TestBed.inject(AiAssistantService);

    spyOn(assistant, 'closePanel');
    await fillValid();

    expect(text()).toContain('1.100 kcal');
    await run('save');

    expect(source.saves[0].prescriptions[0]).toEqual(
      jasmine.objectContaining({ formulaName: 'Fórmula A', route: 'NE', volumeMl: 1100 }),
    );
    expect(saved).toHaveBeenCalledWith();
    expect(assistant.closePanel).toHaveBeenCalledWith();
  });

  it('parenteral: só fórmulas parenterais, 24 h na contínua e preserva a via enteral', async () => {
    source.stored = [{ ...LAST, rateMlPerHour: null, stageCount: 2 }];
    await create();

    expect(root().innerHTML).not.toContain('Bolsa parenteral');
    await fill('rx-route', 'NP · Nutrição parenteral', 'change');

    expect(text()).toContain('Contínua: 24 h de infusão por dia.');
    await fill('rx-formula', 'Bolsa parenteral', 'change');
    await fill('rx-rate', '40');
    await fill('rx-start', '08:00');
    await run('save');

    expect(source.saves[0].prescriptions.map(p => p.route)).toEqual(['NE', 'NP']);
    expect(source.saves[0].prescriptions[1].volumeMl).toBe(960);
  });

  it('não reenvia uma prescrição antiga de outra via; avisa', async () => {
    source.stored = [LAST];
    await create();
    await fill('rx-route', 'NP · Nutrição parenteral', 'change');
    await fill('rx-formula', 'Bolsa parenteral', 'change');
    await fill('rx-rate', '40');
    await fill('rx-start', '08:00');
    await run('save');

    expect(source.saves).toEqual([]);
    expect(text()).toContain(legacyOtherRouteHint('NE'));
  });

  it('salvar incompleto mostra os erros e não grava', async () => {
    await create();
    await run('save');

    expect(source.saves).toEqual([]);
    expect(text()).toContain('Escolha uma fórmula');
  });

  it('"Usar a última" de uma prescrição antiga deixa os campos novos em branco', async () => {
    source.stored = [LAST];
    await create();
    await run('last');

    expect((root().querySelector('#rx-stage-volume') as HTMLInputElement).value).toBe('');
    expect((root().querySelector('#rx-interval') as HTMLInputElement).value).toBe('');
    expect(text()).toContain('Intermitente: etapas em períodos definidos');
  });

  it('via desconhecida volta à enteral; repetir a via mantém a fórmula', async () => {
    await create();
    await fillValid();
    const editor = fixture.componentInstance as unknown as { selectRoute(label: string): void };

    editor.selectRoute('Não existe');
    await settle();

    expect((root().querySelector('#rx-formula') as HTMLSelectElement).value).toBe('Fórmula A');
    await fill('rx-modality', 'Cíclica', 'change');

    expect(text()).toContain('Cíclica: infusão concentrada');
  });

  it('as orientações de enfermagem entram na prescrição salva', async () => {
    await create();
    await fillValid();
    await fill('rx-notes', 'Lavar a sonda');
    await run('save');

    expect(source.saves[0].prescriptions[0].nursingNotes).toBe('Lavar a sonda');
  });

  it('"Usar a última prescrição" preenche o formulário; sem anterior avisa', async () => {
    await create();
    await run('last');

    expect(text()).toContain(NO_LAST_PRESCRIPTION_HINT);
    source.stored = [{ ...LAST, stageCount: 4, stageMinutes: 60, stageVolumeMl: 300.5 }];
    await run('last');

    expect((root().querySelector('#rx-stage-volume') as HTMLInputElement).value).toBe('300,5');
    expect((root().querySelector('#rx-start') as HTMLInputElement).value).toBe('08:00');
    expect(text()).not.toContain(NO_LAST_PRESCRIPTION_HINT);
  });

  it('falha ao ler a última prescrição avisa', async () => {
    await create();
    source.failLoad = true;
    await run('last');

    expect(text()).toContain(PRESCRIPTION_LOAD_FAILED_HINT);
  });

  it('offline não grava; falha ao gravar mantém o que foi digitado e avisa', async () => {
    await create();
    await fillValid();
    TestBed.inject(ConnectivityService).online.set(false);
    await run('save');

    expect(text()).toContain(PRESCRIPTION_OFFLINE_HINT);
    TestBed.inject(ConnectivityService).online.set(true);
    source.failSave = true;
    await run('save');

    expect(text()).toContain(PRESCRIPTION_SAVE_FAILED_HINT);
    expect((root().querySelector('#rx-rate') as HTMLInputElement).value).toBe('50');
  });

  it('não oferece fórmulas medidas em gramas (a prescrição é por volume)', async () => {
    await create();

    expect(root().textContent).toContain('Fórmula A');
    expect(root().innerHTML).not.toContain('Módulo em pó');
  });

  it('falha ao carregar o catálogo avisa', async () => {
    catalogFails = true;
    await create();

    expect(text()).toContain(PRESCRIPTION_LOAD_FAILED_HINT);
  });

  it('sem meta definida avisa que a comparação está indisponível', async () => {
    hasTargets = false;
    await create();
    await fillValid();

    expect(text()).toContain('Sem meta definida');
  });

  it('fórmula ou modalidade desconhecidas voltam ao estado neutro', async () => {
    await create();
    const editor = fixture.componentInstance as unknown as {
      selectFormula(name: string): void;
      setModality(label: string): void;
    };

    editor.selectFormula('Não existe');
    editor.setModality('Não existe');
    await settle();

    expect(text()).toContain('Contínua: 22 h de infusão por dia.');
    expect((root().querySelector('#rx-formula') as HTMLSelectElement).value).toBe('');
  });
});
