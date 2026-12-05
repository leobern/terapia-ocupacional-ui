import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AiAssistantService } from '../../../shared/services/ai-assistant.service';
import { AssistantEditorController } from '../../../shared/services/assistant-editor-controller.service';
import { ConnectivityService } from '../../../shared/services/connectivity.service';
import { NOW, ProfessionalProfileReader } from '../../home/professional-profile';
import { ClinicalAssessmentSource } from '../clinical-assessment/clinical-assessment-source';
import { INVALID_VALUE_HINT, NewParameterEntry, NOTHING_TO_SAVE_HINT } from '../daily-record/daily-record.models';
import { DailyRecordSource } from '../daily-record/daily-record-source';
import { DailyRecordWriter } from '../daily-record/daily-record-writer';
import { ASSESSMENT_INCOMPLETE_HINT, DeviceAssessmentEditorComponent } from './device-assessment-editor.component';
import { Device, GRADES, NewDeviceAssessment, NewSignalRecord } from './monitoring.models';
import { MONITORING_LOAD_FAILED_HINT, MonitoringPanelComponent } from './monitoring-panel.component';
import {
  EXAM_NAME_REQUIRED_HINT,
  MONITORING_OFFLINE_HINT,
  MONITORING_SAVE_FAILED_HINT,
  MonitoringRecordEditorComponent,
} from './monitoring-record-editor.component';
import { Monitoring, MonitoringSource } from './monitoring-source';
import { ProvisionalMonitoringSource } from './provisional-monitoring-source';

const NOW_DATE = new Date(2026, 4, 28, 12);

describe('Acompanhamento do paciente', () => {
  let source: ProvisionalMonitoringSource;
  let recorded: NewParameterEntry[];
  let tnType: string;
  let fail: boolean;
  let root: HTMLElement;
  let fixture: ComponentFixture<unknown>;

  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await new Promise(resolve => setTimeout(resolve));
    fixture.detectChanges();
  };
  const create = async <T>(type: Type<T>, inputs: Record<string, unknown>): Promise<T> => {
    const created = TestBed.createComponent(type);

    for (const [name, value] of Object.entries(inputs)) {
      created.componentRef.setInput(name, value);
    }
    fixture = created;
    root = created.nativeElement as HTMLElement;
    await settle();

    return created.componentInstance;
  };
  const controller = (): AssistantEditorController => TestBed.inject(AssistantEditorController);
  const actionIds = (): string[] =>
    controller()
      .active()
      ?.actions()
      .map(a => a.id) ?? [];
  const run = async (id: string): Promise<void> => {
    controller().run(id);
    await settle();
  };
  const fill = async (id: string, value: string): Promise<void> => {
    const el = root.querySelector(`#${id}`) as HTMLInputElement;

    el.value = value;
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input'));
    await settle();
  };
  const text = (): string => root.textContent.replace(/\s+/gu, ' ');
  const load = (): Promise<Monitoring> => source.load('p1');

  beforeEach(() => {
    localStorage.clear();
    recorded = [];
    tnType = 'NE';
    fail = false;
    TestBed.configureTestingModule({
      providers: [
        ProvisionalMonitoringSource,
        { provide: MonitoringSource, useExisting: ProvisionalMonitoringSource },
        { provide: NOW, useValue: (): Date => NOW_DATE },
        {
          provide: ClinicalAssessmentSource,
          useValue: {
            load: (): Promise<{ tnType: string }> =>
              fail ? Promise.reject(new Error('x')) : Promise.resolve({ tnType }),
          },
        },
        { provide: DailyRecordSource, useValue: { loadEntries: (): Promise<[]> => Promise.resolve([]) } },
        {
          provide: DailyRecordWriter,
          useValue: {
            record: (_: string, entries: readonly NewParameterEntry[]): Promise<[]> => {
              if (fail) {
                return Promise.reject(new Error('x'));
              }
              recorded.push(...entries);

              return Promise.resolve([]);
            },
          },
        },
        {
          provide: ProfessionalProfileReader,
          useValue: { read: (): { name: string; role: string } => ({ name: 'Almira', role: 'doctor' }) },
        },
      ],
    });
    source = TestBed.inject(ProvisionalMonitoringSource);
    TestBed.inject(ConnectivityService).online.set(true);
  });

  afterEach(() => localStorage.clear());

  describe('fonte provisória', () => {
    it('só o p1 começa com exemplos e o que é gravado persiste', async () => {
      expect((await source.load('p2')).records).toEqual([]);
      await source.record('p2', [{ at: NOW_DATE.toISOString(), author: 'A', signalId: 'vomit', value: 1 }]);
      await source.assess('p2', {
        at: NOW_DATE.toISOString(),
        author: 'A',
        deviceId: 'sne',
        findings: {},
        grade: 0,
        site: 'x',
      });
      const stored = await source.load('p2');

      expect(stored.records.length).toBe(1);
      expect(stored.assessments.length).toBe(1);
      expect((await load()).devices.map(d => d.kind)).toEqual(['SNE', 'GTT']);
    });
  });

  describe('painel', () => {
    it('mostra sinais, dispositivos e exames dos três dias', async () => {
      await create(MonitoringPanelComponent, { day: NOW_DATE, patientId: 'p1' });

      expect(text()).toContain('Hoje');
      expect(root.querySelector('[data-signal="glycemia"]')?.textContent).toContain('132–210');
      expect(root.querySelector('[data-device="sne"]')?.textContent).toContain('Piorando');
      expect(root.querySelector('[data-device="sne"]')?.textContent).toContain('Dispositivo adequado');
      expect(root.querySelector('[data-testid="exams"]')?.textContent).toContain('Fósforo');
      expect(root.querySelector('[data-testid="critical-event"]')).toBeNull();
    });

    it('destaca evento grave, dispositivo alterado e dispositivo sem avaliação', async () => {
      await source.record('p1', [{ at: NOW_DATE.toISOString(), author: 'A', signalId: 'bronchoaspiration' }]);
      await source.assess('p1', {
        at: NOW_DATE.toISOString(),
        author: 'A',
        deviceId: 'sne',
        findings: { fixation: 'Alterado' },
        grade: 0,
        site: 'Narina esquerda',
      });
      await create(MonitoringPanelComponent, { day: new Date(2026, 4, 28), patientId: 'p1' });

      expect(root.querySelector('[data-testid="critical-event"]')?.textContent).toContain('Broncoaspiração: Hoje');
      expect(root.querySelector('[data-device="sne"]')?.textContent).toContain('Dispositivo alterado');

      fixture.componentRef.setInput('day', new Date(2026, 4, 1));
      await settle();

      expect(root.querySelector('[data-device="sne"]')?.textContent).toContain('Sem avaliação');
      expect(text()).toContain('Nenhum exame registrado.');
    });

    it('emite os pedidos de cadastro e esconde as ações em somente leitura', async () => {
      const panel = await create(MonitoringPanelComponent, { day: NOW_DATE, patientId: 'p1' });
      const assess = jasmine.createSpy('assess');
      const register = jasmine.createSpy('register');

      panel.assess.subscribe(assess);
      panel.register.subscribe(register);
      (root.querySelector('.mon__action') as HTMLButtonElement).click();
      root.querySelectorAll<HTMLButtonElement>('app-section-header button').forEach(b => b.click());

      expect(assess).toHaveBeenCalledOnceWith(jasmine.objectContaining({ id: 'sne' }));
      expect(register).toHaveBeenCalledTimes(2);

      fixture.componentRef.setInput('readOnly', true);
      await settle();

      expect(root.querySelector('button')).toBeNull();
    });

    it('avisa quando não consegue carregar', async () => {
      fail = true;
      await create(MonitoringPanelComponent, { day: NOW_DATE, patientId: 'p1' });

      expect(text()).toContain(MONITORING_LOAD_FAILED_HINT);
    });
  });

  describe('cadastro de parâmetros, intercorrências e exames', () => {
    let saved: jasmine.Spy;
    const open = async (): Promise<void> => {
      saved = jasmine.createSpy('saved');
      await create(MonitoringRecordEditorComponent, { patientId: 'p2', saved });
    };

    it('os atalhos seguem a via: NE não tem inspeção de cateter, NP tem', async () => {
      await open();

      expect(actionIds()).toEqual(['values', 'event', 'exam']);
    });

    it('grava cada valor na sua fonte e fecha o painel', async () => {
      const assistant = TestBed.inject(AiAssistantService);

      spyOn(assistant, 'closePanel');

      tnType = 'NP';
      await open();
      await run('values');
      await run('inspection');
      await run('event');
      await run('exam');
      await fill('mon-vomit', '2');
      await fill('mon-glycemia', '110,5');
      await fill('mon-catheter-site', 'Eritema');
      await fill('mon-sepsis', 'febre');
      await fill('mon-exam-name', 'Fósforo');
      await fill('mon-exam-value', '2,2');
      await fill('mon-exam-unit', 'mg/dL');
      await run('save');
      const records = (await source.load('p2')).records;

      expect(records.map(r => r.signalId)).toEqual(['vomit', 'catheter-site', 'sepsis']);
      expect(records.map((r: NewSignalRecord) => r.value ?? r.option ?? r.note)).toEqual([2, 'Eritema', 'febre']);
      expect(recorded.map(e => [e.parameterId, e.value])).toEqual([
        ['glycemia', 110.5],
        ['custom:fosforo', 2.2],
      ]);

      expect(saved).toHaveBeenCalledWith();
      expect(assistant.closePanel).toHaveBeenCalledWith();
    });

    it('valida número e nome do exame, e recusa salvar vazio', async () => {
      await open();
      await run('save');

      expect(text()).toContain(NOTHING_TO_SAVE_HINT);
      await run('values');
      await run('exam');
      await fill('mon-vomit', 'abc');
      await fill('mon-exam-value', '3');
      await run('save');

      expect(text()).toContain(INVALID_VALUE_HINT);
      expect(text()).toContain(EXAM_NAME_REQUIRED_HINT);
      await fill('mon-exam-name', 'Ureia');
      await fill('mon-exam-value', 'x');
      await run('save');

      expect(text()).toContain(INVALID_VALUE_HINT);
      expect(saved).not.toHaveBeenCalled();
    });

    it('mantém os valores sem conexão ou com falha ao gravar', async () => {
      await open();
      await run('values');
      await fill('mon-diuresis', '100');
      TestBed.inject(ConnectivityService).online.set(false);
      await run('save');

      expect(text()).toContain(MONITORING_OFFLINE_HINT);
      TestBed.inject(ConnectivityService).online.set(true);
      fail = true;
      await run('save');

      expect(text()).toContain(MONITORING_SAVE_FAILED_HINT);
      expect(saved).not.toHaveBeenCalled();
    });

    it('um segundo toque em Salvar não grava de novo, mesmo sem quem ouça o salvamento', async () => {
      await create(MonitoringRecordEditorComponent, { patientId: 'p2' });
      await run('values');
      await fill('mon-diuresis', '100');
      controller().run('save');
      await run('save');

      expect(recorded.length).toBe(1);
    });

    it('sem a via, oferece todos os grupos', async () => {
      fail = true;
      await open();

      expect(actionIds()).toEqual(['values', 'inspection', 'event', 'exam']);
    });
  });

  describe('avaliação do dispositivo', () => {
    const sne: Device = { id: 'sne', insertedAt: '', kind: 'SNE', sites: ['Narina direita', 'Narina esquerda'] };
    const gtt: Device = { id: 'gtt', insertedAt: '', kind: 'GTT', sites: ['Estoma'] };
    const last = async (): Promise<NewDeviceAssessment> =>
      (await source.load('p2')).assessments.at(-1) as NewDeviceAssessment;

    it('pele íntegra encerra a pele com grau 0', async () => {
      await create(DeviceAssessmentEditorComponent, { device: gtt, patientId: 'p2' });

      expect(actionIds()).toEqual([]);
      await fill('dev-skin', 'Pele íntegra');
      await fill('dev-fixation', 'Adequado');
      await run('save');

      expect(await last()).toEqual(
        jasmine.objectContaining({ findings: { fixation: 'Adequado' }, grade: 0, site: 'Estoma' }),
      );
    });

    it('com alteração abre os campos e exige a classificação', async () => {
      await create(DeviceAssessmentEditorComponent, { device: sne, patientId: 'p2' });
      await fill('dev-skin', 'Com alteração');
      await run('save');

      expect(text()).toContain(ASSESSMENT_INCOMPLETE_HINT);
      await fill('dev-site', 'Narina direita');
      await fill('dev-hyperemia', 'Discreta');
      await fill('dev-grade', GRADES.SNE[2]);
      await fill('dev-note', 'reavaliar');
      await run('save');

      expect(await last()).toEqual(
        jasmine.objectContaining({ findings: { hyperemia: 'Discreta' }, grade: 2, note: 'reavaliar' }),
      );
    });

    it('um segundo toque em Salvar não grava duas avaliações', async () => {
      await create(DeviceAssessmentEditorComponent, { device: gtt, patientId: 'p2' });
      await fill('dev-skin', 'Pele íntegra');
      controller().run('save');
      await run('save');

      expect((await source.load('p2')).assessments.length).toBe(1);
    });

    it('não grava sem conexão e avisa quando a gravação falha', async () => {
      await create(DeviceAssessmentEditorComponent, { device: gtt, patientId: 'p2' });
      await fill('dev-skin', 'Pele íntegra');
      TestBed.inject(ConnectivityService).online.set(false);
      await run('save');

      expect(text()).toContain(MONITORING_OFFLINE_HINT);
      TestBed.inject(ConnectivityService).online.set(true);
      spyOn(source, 'assess').and.rejectWith(new Error('x'));
      await run('save');

      expect(text()).toContain(MONITORING_SAVE_FAILED_HINT);
    });
  });
});
