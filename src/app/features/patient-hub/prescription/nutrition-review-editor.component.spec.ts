import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AssistantEditorController } from '../../../shared/services/assistant-editor-controller.service';
import { ConnectivityService } from '../../../shared/services/connectivity.service';
import { NOW, ProfessionalProfile, ProfessionalProfileReader } from '../../home/professional-profile';
import { AssessmentSource } from '../assessment/assessment-source';
import { ClinicalAssessmentSource } from '../clinical-assessment/clinical-assessment-source';
import { PlanSource } from '../plan/plan-source';
import { computeTargets, NutritionTargets, ReferenceWeight, TargetsSaveRequest } from '../plan/plan-targets';
import {
  NR_OFFLINE_HINT,
  NR_TARGETS_NOTHING_HINT,
  NR_TARGETS_SAVE_FAILED_HINT,
  NutritionReviewEditorComponent,
} from './nutrition-review-editor.component';

const TARGETS: NutritionTargets = computeTargets({
  calorimetry: null,
  kcalPerKg: 25,
  proteinPerKg: 1.5,
  referenceWeight: { kg: 75, kind: 'current' },
});

describe('NutritionReviewEditorComponent', () => {
  let fixture: ComponentFixture<NutritionReviewEditorComponent>;
  let targets: NutritionTargets | null;
  let targetSaves: TargetsSaveRequest[];
  let targetSaveFails: boolean;
  let targetsSaved: jasmine.Spy;
  let weights: object;
  let assessmentSave: jasmine.Spy;

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const text = (): string => el().textContent.replace(/\s+/gu, ' ');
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
    await new Promise(resolve => setTimeout(resolve));
    fixture.detectChanges();
  };
  const type = async (id: string, value: string): Promise<void> => {
    const field = el().querySelector<HTMLInputElement>(`#${id}`);

    if (field === null) {
      throw new Error(`campo ${id}`);
    }
    field.value = value;
    field.dispatchEvent(new Event('input'));
    await settle();
  };

  beforeEach(async () => {
    targets = TARGETS;
    targetSaves = [];
    targetSaveFails = false;
    targetsSaved = jasmine.createSpy('targetsSaved');
    weights = { current: 70 };
    assessmentSave = jasmine.createSpy('assessmentSave').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: PlanSource,
          useValue: {
            loadCalculatedWeights: (): Promise<object> => Promise.resolve(weights),
            loadReferenceWeight: (): Promise<null> => Promise.resolve(null),
            loadTargets: (): Promise<NutritionTargets | null> => Promise.resolve(targets),
            saveReferenceWeight: (r: { weight: ReferenceWeight }): Promise<ReferenceWeight> =>
              Promise.resolve(r.weight),
            saveTargets: (r: TargetsSaveRequest): Promise<NutritionTargets> => {
              if (targetSaveFails) {
                return Promise.reject(new Error('x'));
              }
              targetSaves.push(r);
              targets = r.targets;

              return Promise.resolve(r.targets);
            },
          },
        },
        {
          provide: ClinicalAssessmentSource,
          useValue: {
            load: (): Promise<object> =>
              Promise.resolve({ device: 'NONE', heightCm: null, items: [], tnType: 'VO', weightKg: null }),
            save: assessmentSave,
          },
        },
        { provide: AssessmentSource, useValue: { loadLatest: (): Promise<null> => Promise.resolve(null) } },
        {
          provide: ProfessionalProfileReader,
          useValue: { read: (): ProfessionalProfile => ({ name: 'Dra. Ana', role: 'doctor' }) },
        },
        { provide: NOW, useValue: (): Date => new Date(2026, 10, 21, 9, 5) },
      ],
    });
    TestBed.inject(ConnectivityService).online.set(true);
  });

  const create = async (): Promise<void> => {
    fixture = TestBed.createComponent(NutritionReviewEditorComponent);
    fixture.componentRef.setInput('patientId', 'p1');
    fixture.componentRef.setInput('targetsSaved', targetsSaved);
    await settle();
  };

  it('mostra só a meta calórica e a proteica, sem prescrição ativa e sem salvar de início', async () => {
    await create();

    expect(text()).toContain('Meta calórica');
    expect(text()).toContain('Meta proteica');
    expect(text()).not.toContain('Via de nutrição');
    expect(el().querySelector('#targets-weight')).toBeNull();
    expect(text()).not.toContain('Prescrição ativa');
    expect(actionIds()).toEqual([]);
  });

  it('sem peso na Avaliação clínica, pede o peso aqui e grava nela', async () => {
    weights = {};
    targets = null;
    await create();
    await type('targets-weight', '70');
    await type('targets-kcal', '30');
    await type('targets-protein', '1,2');

    expect(actionIds()).toContain('save');
    controller().run('save');
    await settle();

    expect(assessmentSave).toHaveBeenCalledTimes(1);
    expect(targetSaves.length).toBe(1);
    expect(targetsSaved).toHaveBeenCalledTimes(1);
  });

  it('salvar grava com autor e data, recarrega e fecha', async () => {
    await create();
    await type('targets-kcal', '30');
    controller().run('save');
    await settle();

    expect(targetSaves[0].author).toBe('Dra. Ana');
    expect(targetsSaved).toHaveBeenCalledTimes(1);
  });

  it('sem o aviso à tela, salvar ainda grava e fecha', async () => {
    fixture = TestBed.createComponent(NutritionReviewEditorComponent);
    fixture.componentRef.setInput('patientId', 'p1');
    await settle();
    await type('targets-kcal', '30');
    controller().run('save');
    await settle();

    expect(targetSaves.length).toBe(1);
  });

  it('o salvar só aparece depois de inserir ou editar um campo', async () => {
    await create();

    expect(actionIds()).toEqual([]);
    await type('targets-kcal', '30');

    expect(actionIds()).toEqual(['save']);
  });

  it('falha ao gravar mantém a meta e avisa', async () => {
    targetSaveFails = true;
    await create();
    await type('targets-kcal', '30');
    controller().run('save');
    await settle();

    expect(text()).toContain(NR_TARGETS_SAVE_FAILED_HINT);
    expect(targetsSaved).not.toHaveBeenCalled();
  });

  it('fator inválido não mostra o atalho de salvar e sem conexão avisa ao salvar', async () => {
    await create();
    await type('targets-kcal', '0');

    expect(actionIds()).not.toContain('save');
    await type('targets-kcal', '30');
    TestBed.inject(ConnectivityService).online.set(false);
    controller().run('save');
    await settle();

    expect(text()).toContain(NR_OFFLINE_HINT);
    expect(NR_TARGETS_NOTHING_HINT).toContain('Nada a salvar');
  });

  it('salvar chamado direto com fator inválido mostra o erro do formulário', async () => {
    await create();
    await type('targets-kcal', '0');
    controller().run('save');
    await settle();

    expect(text()).toContain('maiores que zero');
    expect(targetSaves.length).toBe(0);
  });

  it('salvar sem nada novo avisa que não há o que gravar', async () => {
    weights = {};
    targets = null;
    await create();
    controller().run('save');
    await settle();

    expect(text()).toContain(NR_TARGETS_NOTHING_HINT);
  });
});
