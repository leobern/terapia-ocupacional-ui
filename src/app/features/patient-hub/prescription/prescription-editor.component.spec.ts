import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ClinicalParamsService } from '../../../shared/clinical-rules/clinical-params.service';
import { DEFAULT_CLINICAL_PARAMS } from '../../../shared/clinical-rules/clinical-rules';
import { LaunchService } from '../../../shared/launch/launch.service';
import { AiAssistantService } from '../../../shared/services/ai-assistant.service';
import { AssistantEditorController } from '../../../shared/services/assistant-editor-controller.service';
import { ConnectivityService } from '../../../shared/services/connectivity.service';
import { dropdownOptions, pickDropdown } from '../../../shared/testing/dropdown';
import { NOW, ProfessionalProfileReader } from '../../home/professional-profile';
import { Formula } from '../../pharmacy/formulas.models';
import { FormulasApi } from '../../pharmacy/formulas-api';
import { DynamicLayoutSource } from '../dynamic-area/dynamic-layout-source';
import { ProvisionalDynamicLayoutSource } from '../dynamic-area/provisional-dynamic-layout-source';
import { NutritionTargetsReader } from '../plan/nutrition-targets-reader';
import { Prescription, PrescriptionSaveRequest } from './prescription.models';
import {
  isoOfBrDate,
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
  let launchedCallback: jasmine.Spy;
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

    if (event === 'change') {
      pickDropdown(el, value, () => fixture.detectChanges());
    } else {
      el.value = value;
      el.dispatchEvent(new Event(event));
    }
    await settle();
  };
  const run = async (id: string): Promise<void> => {
    controller().run(id);
    await settle();
  };
  const fillValid = async (): Promise<void> => {
    await fill('rx-formula', 'Fórmula A', 'change');
    await fill('rx-volume', '1200');
    await fill('rx-start', '08:00');
  };

  beforeEach(async () => {
    source = new FakeSource();
    saved = jasmine.createSpy('saved');
    launchedCallback = jasmine.createSpy('launchedCallback');
    catalogFails = false;
    hasTargets = true;
    TestBed.configureTestingModule({
      providers: [
        { provide: PrescriptionSource, useValue: source },
        {
          provide: FormulasApi,
          useValue: {
            listStandardizedForPatient: (): Promise<readonly Formula[]> =>
              catalogFails ? Promise.reject(new Error('x')) : Promise.resolve([FORMULA, POWDER]),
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
        { provide: DynamicLayoutSource, useExisting: ProvisionalDynamicLayoutSource },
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
    fixture.componentRef.setInput('launched', launchedCallback);
    await settle();
  };

  it('mostra os cards e os atalhos "Usar a última prescrição" e "Salvar"', async () => {
    await create();

    expect(text()).toContain('Fórmula');
    expect(text()).toContain('Volume diário');
    expect(text()).toContain('Modalidade contínua: 24 h de administração.');
    // O atalho verde de salvar só aparece com algum campo preenchido.
    expect(actionIds()).toEqual(['last', 'rate-10m', 'rate+10', 'rate+20', 'copy']);
    await fill('rx-volume', '1200');

    expect(actionIds()).toEqual(['last', 'rate-10m', 'rate+10', 'rate+20', 'copy', 'save']);
  });

  it('calcula o aporte ao preencher e salva a prescrição, fechando o painel', async () => {
    await create();
    const assistant = TestBed.inject(AiAssistantService);

    spyOn(assistant, 'closePanel');
    await fillValid();

    expect(text()).toContain('1.200 kcal');
    await run('save');

    expect(source.saves[0].prescriptions[0].formulaName).toBe('Fórmula A');
    expect(saved).toHaveBeenCalledWith();
    expect(assistant.closePanel).toHaveBeenCalledWith();
  });

  it('salvar incompleto mostra os erros e não grava', async () => {
    await create();
    await run('save');

    expect(source.saves).toEqual([]);
    expect(text()).toContain('Escolha uma fórmula');
  });

  it('modalidade intermitente permite horários de pausa, e voltar à contínua os remove', async () => {
    await create();
    await fill('rx-modality', 'Intermitente', 'change');

    expect(actionIds()).toEqual(['last', 'rate-10m', 'rate+10', 'rate+20', 'pause', 'copy']);
    await run('pause');
    await fill('rx-pause-0', '20:00');

    expect((root().querySelector('#rx-pause-0') as HTMLInputElement).value).toBe('20:00');
    await run('pause');
    (root().querySelector('app-field-card:not(:has(.rx__stepper)) app-button button') as HTMLButtonElement).click();
    await settle();

    expect(root().querySelectorAll('[id^="rx-pause-"]').length).toBe(1);
    await fill('rx-modality', 'Contínua', 'change');

    expect(root().querySelectorAll('[id^="rx-pause-"]').length).toBe(0);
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
    source.stored = [LAST];
    await run('last');

    expect((root().querySelector('#rx-volume') as HTMLInputElement).value).toBe('1200,5');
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
    expect((root().querySelector('#rx-volume') as HTMLInputElement).value).toBe('1200');
  });

  it('não oferece fórmulas medidas em gramas (a prescrição é por volume)', async () => {
    await create();

    const options = dropdownOptions(root().querySelector('#rx-formula') as HTMLElement, () => fixture.detectChanges());

    expect(options.map(o => o.textContent.trim())).toContain('Fórmula A');
    expect(options.map(o => o.textContent.trim())).not.toContain('Módulo em pó');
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

    expect(text()).toContain('Modalidade contínua: 24 h de administração.');
    expect((root().querySelector('#rx-formula') as HTMLSelectElement).value).toBe('');
  });

  describe('vazão e conduta do dia', () => {
    const click = async (selector: string, index = 0): Promise<void> => {
      (root().querySelectorAll(selector)[index] as HTMLElement).click();
      await settle();
    };
    const press = async (index: number): Promise<void> => {
      const button = root().querySelectorAll('.rx__stepper app-button')[index] as HTMLElement;

      button.dispatchEvent(new Event('pointerdown'));
      button.dispatchEvent(new Event('pointerup'));
      await settle();
    };

    beforeEach(() => localStorage.clear());

    afterEach(() => localStorage.clear());

    it('atalhos de vazão somam mL/h ao volume diário e nunca ficam abaixo de zero', async () => {
      await create();
      await fillValid();

      expect(root().querySelector('[data-testid="rx-rate"]')?.textContent).toContain('50');
      await run('rate+10');

      expect(root().querySelector('[data-testid="rx-rate"]')?.textContent).toContain('60');
      await run('rate+20');
      await run('rate-10m');

      expect(root().querySelector('[data-testid="rx-rate"]')?.textContent).toContain('70');
      await fill('rx-volume', '120');
      await run('rate-10m');
      await run('rate-10m');

      expect((root().querySelector('#rx-volume') as HTMLInputElement).value).toBe('');
    });

    it('botões − e + andam de 5 em 5 mL/h e segurar repete e acelera', async () => {
      await create();
      await fillValid();
      await press(1);

      expect(root().querySelector('[data-testid="rx-rate"]')?.textContent).toContain('55');
      await press(0);
      await press(0);

      expect(root().querySelector('[data-testid="rx-rate"]')?.textContent).toContain('45');
      const plus = root().querySelectorAll('.rx__stepper app-button')[1] as HTMLElement;

      plus.dispatchEvent(new Event('pointerdown'));
      await new Promise(resolve => setTimeout(resolve, 1300));
      plus.dispatchEvent(new Event('pointerleave'));
      await settle();

      expect(
        Number(root().querySelector('[data-testid="rx-rate"]')?.textContent?.replace(/\D+/gu, '')),
      ).toBeGreaterThan(60);
    });

    it('mostra o efeito ao vivo contra a prescrição vigente', async () => {
      source.stored = [{ ...LAST, modality: 'continuous', pauseTimes: [], volumeMl: 1200 }];
      await create();
      await fillValid();
      await fill('rx-volume', '1800');

      expect(root().querySelector('[data-testid="rx-effect"]')?.textContent).toContain('% → ');
    });

    it('"Manter" sozinho grava a conduta com quem e quando e fecha, sem mexer na prescrição', async () => {
      await create();
      await click('.rx__chip', 0);

      expect(actionIds()).toContain('save');
      await run('save');

      expect(source.saves).toEqual([]);
      expect(saved).toHaveBeenCalledWith();
      const entries = await TestBed.inject(ProvisionalDynamicLayoutSource).entries('p1', 'conduct:NE');

      expect(entries[0]).toEqual(
        jasmine.objectContaining({ fields: { action: 'keep' }, author: 'Dra. Mariana Albuquerque Rezende' }),
      );
    });

    it('salvar entra na fila de lançar; "Manter" sozinho só fica de fora se o gestor dispensar', async () => {
      const launch = TestBed.inject(LaunchService);
      const mark = spyOn(launch, 'markToLaunch').and.resolveTo();

      await create();
      await fillValid();
      await run('save');

      expect(mark).toHaveBeenCalledWith('p1', 'NE', jasmine.any(Date));
      mark.calls.reset();
      spyOn(TestBed.inject(ClinicalParamsService), 'forHospital').and.resolveTo({
        ...DEFAULT_CLINICAL_PARAMS,
        keptNoLaunch: 1,
      });
      await create();
      await click('.rx__chip', 0);
      await run('save');
      await fixture.whenStable();

      expect(mark).not.toHaveBeenCalled();
    });

    it('copiar leva o texto consolidado e marcar como lançado sai da fila', async () => {
      const written: string[] = [];

      spyOn(navigator.clipboard, 'writeText').and.callFake(t => (written.push(t), Promise.resolve()));
      await create();
      await run('copy');

      expect(text()).toContain('Ainda não há prescrição para copiar');
      await fillValid();
      await run('copy');

      expect(written[0]).toContain('Nutrição enteral');
      expect(text()).toContain('Texto copiado');
      expect(actionIds()).not.toContain('launched');
      const launch = TestBed.inject(LaunchService);

      launch.states.set(new Map([['p1:NE', 'to-launch' as const]]));
      fixture.detectChanges();

      expect(actionIds()).toContain('launched');
      const mark = spyOn(launch, 'markLaunched').and.resolveTo();

      await run('launched');

      expect(mark).toHaveBeenCalledWith('p1', 'NE', jasmine.any(Date));
      expect(text()).toContain('Marcado como lançado');
      expect(launchedCallback).toHaveBeenCalledTimes(1);
    });

    it('falha ao copiar avisa em texto', async () => {
      spyOn(navigator.clipboard, 'writeText').and.rejectWith(new Error('negado'));
      await create();
      await fillValid();
      await run('copy');

      expect(text()).toContain('Não foi possível copiar');
    });

    it('reduzir exige o motivo; com motivo grava junto com a prescrição', async () => {
      await create();
      await fillValid();
      await click('.rx__chip', 2);
      await run('save');

      expect(text()).toContain('Informe o motivo');
      expect(source.saves).toEqual([]);
      await fill('rx-reason', 'diarreia');
      await run('save');

      expect(source.saves.length).toBe(1);
      const [entry] = await TestBed.inject(ProvisionalDynamicLayoutSource).entries('p1', 'conduct:NE');

      expect(entry.fields).toEqual({ action: 'reduce', reason: 'diarreia' });
    });

    it('"Não iniciou" pede motivo e aceita o início previsto; data inválida é recusada', async () => {
      await create();
      await click('.rx__chip', 5);
      await fill('rx-reason', 'aguardando fórmula');
      await fill('rx-start-date', '31/02/2026');
      await run('save');

      expect(text()).toContain('Informe o início previsto');
      await fill('rx-start-date', '20/12/2026');
      await run('save');
      const [entry] = await TestBed.inject(ProvisionalDynamicLayoutSource).entries('p1', 'conduct:NE');

      expect(entry.fields).toEqual({ action: 'not-started', reason: 'aguardando fórmula', startDate: '2026-12-20' });
    });

    it('escolher a mesma conduta de novo a desmarca e a última conduta aparece ao reabrir', async () => {
      await TestBed.inject(ProvisionalDynamicLayoutSource).addEntry('p1', 'conduct:NE', {
        day: '2026-05-27',
        fields: { action: 'keep' },
        note: null,
        time: '09:40',
      });
      await create();

      expect(root().querySelector('[data-testid="rx-last-conduct"]')?.textContent).toContain(
        'Manter · Mariana · 27/05 09:40',
      );
      await click('.rx__chip', 1);
      await click('.rx__chip', 1);

      expect(root().querySelector('.rx__chip--on')).toBeNull();
    });
  });
});

describe('isoOfBrDate', () => {
  it('converte, aceita vazio e recusa o inexistente', () => {
    expect(isoOfBrDate('20/12/2026')).toBe('2026-12-20');
    expect(isoOfBrDate(' ')).toBe('');
    expect(isoOfBrDate('31/02/2026')).toBeNull();
    expect(isoOfBrDate('2026-12-20')).toBeNull();
  });
});
