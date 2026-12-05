import { Location } from '@angular/common';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';

import { DateStripComponent } from '../../shared/components/date-strip/date-strip.component';
import { AiAssistantService } from '../../shared/services/ai-assistant.service';
import { AssistantEditorController } from '../../shared/services/assistant-editor-controller.service';
import { ConnectivityService } from '../../shared/services/connectivity.service';
import { ScreenAction, ScreenActionsService } from '../../shared/services/screen-actions.service';
import { ViewportBreakpointService } from '../../shared/services/viewport-breakpoint.service';
import { DailyAdequacy } from '../daily-evolution/adequacy/adequacy.models';
import { DailyAdequacyService } from '../daily-evolution/adequacy/daily-adequacy.service';
import { GlimReading } from '../diagnosis/diagnosis.models';
import { DiagnosisSource } from '../diagnosis/diagnosis-source';
import { FollowUpClosureSource, FollowUpClosureWriter } from '../follow-up-closure/follow-up-closure-source';
import { ProvisionalFollowUpClosureSource } from '../follow-up-closure/provisional-follow-up-closure';
import { HospitalContextService } from '../home/hospital-context.service';
import { LinkRevocationChecker } from '../home/link-revocation-checker';
import { LinkedHospitalsReader } from '../home/linked-hospitals';
import { NOW, ProfessionalProfileReader } from '../home/professional-profile';
import { UnreadNotificationsReader } from '../home/unread-notifications-reader';
import { InMemoryPatientMessages } from '../patient-messages/in-memory-patient-messages.testing';
import {
  PatientMessagesSource,
  PatientMessagesWriter,
  ReplyTranscriber,
} from '../patient-messages/patient-messages-source';
import { ProvisionalReplyTranscriber } from '../patient-messages/provisional-reply-transcriber';
import { FormulasApi } from '../pharmacy/formulas-api';
import { AssessmentAiStructurer } from './assessment/assessment-ai-structurer';
import { AssessmentSource } from './assessment/assessment-source';
import { AssessmentWriter } from './assessment/assessment-writer';
import { LocationChangePort, LocationExtractor } from './change-location/location-change.port';
import { ClinicalAssessmentSource } from './clinical-assessment/clinical-assessment-source';
import { ClinicalItemHistorySource } from './clinical-assessment/clinical-item-history-source';
import { ProvisionalClinicalAssessmentSource } from './clinical-assessment/provisional-clinical-assessment-source';
import { ProvisionalClinicalItemHistorySource } from './clinical-assessment/provisional-clinical-item-history-source';
import { DailyEvolutionSource } from './daily-record/daily-evolution-source';
import { DailyRecordSource } from './daily-record/daily-record-source';
import { DailyRecordWriter } from './daily-record/daily-record-writer';
import { EvolutionAiStructurer } from './daily-record/evolution-ai-structurer';
import { ParameterAiStructurer } from './daily-record/parameter-ai-structurer';
import { MeasuresSource } from './measures-source';
import { ObservationFollowUpPort } from './messages/observation-follow-up.port';
import { PatientRecordRequest } from './messages/patient-message.models';
import { MessageAiAssistant, PatientMessageSource, PatientTeamSource } from './messages/patient-message-source';
import { MonitoringPanelComponent } from './monitoring/monitoring-panel.component';
import { MonitoringSource } from './monitoring/monitoring-source';
import { ProvisionalMonitoringSource } from './monitoring/provisional-monitoring-source';
import { BedMovementPort, BedOccupancyPort } from './move-bed/bed-movement.port';
import { BedNumberExtractor } from './move-bed/bed-number-extractor';
import {
  DIAGNOSIS_FAILED_HINT,
  DIAGNOSIS_OFFLINE_HINT,
  PatientHubComponent,
  reloadsOnVisibility,
} from './patient-hub.component';
import { HypothesisSaveRequest, PatientHubProfile } from './patient-hub.models';
import {
  HypothesisSynthesizer,
  HypothesisWriter,
  PatientHubSource,
  PriorStaysSource,
  PriorStaysSynthesizer,
} from './patient-hub-source';
import { NutritionTargetsReader } from './plan/nutrition-targets-reader';
import { PlanSource } from './plan/plan-source';
import { RefeedingRiskSource } from './plan/refeeding-risk-source';
import { Prescription } from './prescription/prescription.models';
import { PrescriptionSource } from './prescription/prescription-source';
import { ProvisionalMeasuresSource } from './provisional-measures-source';

const PROFILE: PatientHubProfile = {
  bed: '35',
  birthDate: '1959-04-13',
  id: 'p1',
  name: 'José Raimundo Soares Neto',
  responsibleDoctor: { name: 'Dr. Carlos Eduardo Lima', phone: '11999998888', specialty: 'Nutrologia' },
  therapy: 'NE',
  therapyStartDate: '2026-05-26',
  ward: 'Ala 2',
};

const revocation = { revoked: true, isRevoked: (): Promise<boolean> => Promise.resolve(revocation.revoked) };
const locationMock = { back: jasmine.createSpy('back') };

class FakeSource extends PatientHubSource {
  profile: PatientHubProfile | null = PROFILE;
  hypothesis: string | null = 'Insuficiência respiratória aguda.';
  fail = false;
  denied = false;

  loadProfile(): Promise<PatientHubProfile | null> {
    if (this.denied) {
      return Promise.reject({ status: 403 });
    }

    return this.fail ? Promise.reject(new Error('x')) : Promise.resolve(this.profile);
  }

  loadHypothesis(): Promise<string | null> {
    return Promise.resolve(this.hypothesis);
  }
}

class FakeSynth extends HypothesisSynthesizer {
  result: Promise<string> = Promise.resolve('Texto da IA');
  readonly calls: string[] = [];

  synthesize(text: string): Promise<string> {
    this.calls.push(text);

    return this.result;
  }
}

class FakeWriter extends HypothesisWriter {
  readonly saved: HypothesisSaveRequest[] = [];
  fail = false;

  save(request: HypothesisSaveRequest): Promise<void> {
    if (this.fail) {
      return Promise.reject(new Error('x'));
    }
    this.saved.push(request);

    return Promise.resolve();
  }
}

class FakePriorStays extends PriorStaysSource {
  has = false;
  fail = false;
  readonly calls: string[] = [];

  hasPriorStays(patientId: string, hospitalId: number): Promise<boolean> {
    this.calls.push(`${hospitalId}:${patientId}`);

    return this.fail ? Promise.reject(new Error('x')) : Promise.resolve(this.has);
  }
}

class FakePriorSynth extends PriorStaysSynthesizer {
  result: Promise<string> = Promise.resolve('Síntese de internações anteriores');

  synthesize(): Promise<string> {
    return this.result;
  }
}

class FakeDiagnosis extends DiagnosisSource {
  screening = true;
  fail = false;

  load(): Promise<GlimReading> {
    return this.fail
      ? Promise.reject(new Error('x'))
      : Promise.resolve({
          criteria: {
            inflammation: 'not-evaluated',
            'low-bmi': 'not-evaluated',
            'low-muscle-mass': 'not-evaluated',
            'reduced-intake': 'not-evaluated',
            'weight-loss': 'not-evaluated',
          },
          fluidRetention: false,
          protocols: [],
          screeningPositive: this.screening,
          severity: {},
        });
  }
}

const diagnosis = new FakeDiagnosis();
const priorStays = new FakePriorStays();
const priorSynth = new FakePriorSynth();
const prescriptionStore: { fail: boolean; value: Prescription | null } = { fail: false, value: null };
const PRESCRIPTION: Prescription = {
  route: 'NE',
  at: '2026-11-21T10:00:00Z',
  author: 'Michelle',
  formulaId: 'a',
  formulaName: 'Fórmula Hub',
  kcalPerMl: 1,
  modality: 'continuous',
  nursingNotes: '',
  pauseTimes: [],
  proteinPerMl: 0.04,
  startTime: '08:00',
  volumeMl: 900,
};
const synth = new FakeSynth();
const writer = new FakeWriter();

class FakeAdequacy {
  calls = 0;
  fail = false;
  result: DailyAdequacy = { reason: 'no-target', status: 'unavailable' };

  calculate(): Promise<DailyAdequacy> {
    this.calls += 1;

    return this.fail ? Promise.reject(new Error('x')) : Promise.resolve(this.result);
  }
}

const adequacy = new FakeAdequacy();
const AVAILABLE: DailyAdequacy = {
  calories: { intake: 1425, percent: 76, target: 1875 },
  protein: { intake: 82.5, percent: 73, target: 112.5 },
  sources: { food: null, infusion: { kcal: 1425, proteinG: 82.5 } },
  status: 'available',
  targets: {
    calorimetry: null,
    formula: 'simplified',
    kcalPerDay: 1875,
    kcalPerKg: 25,
    proteinPerDay: 112.5,
    proteinPerKg: 1.5,
    referenceWeight: { kg: 75, kind: 'current' },
  },
};

const desktop = signal(true);
const unread = { countUnread: (): Promise<number> => Promise.resolve(3) };

const sentMessages: PatientRecordRequest[] = [];

async function setup(
  source: FakeSource,
  id: string | null = 'p1',
  hospitals: unknown[] = [{ id: 1, name: 'Hospital Vila Nova Star' }],
  role = 'doctor',
  query: Record<string, string> = {},
): Promise<ComponentFixture<PatientHubComponent>> {
  sentMessages.length = 0;
  if (!jasmine.isSpy(Object.getOwnPropertyDescriptor(navigator, 'language')?.get as () => string)) {
    spyOnProperty(navigator, 'language').and.returnValue('pt-BR');
  }
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: Location, useValue: locationMock },
      {
        provide: ActivatedRoute,
        useValue: {
          paramMap: of(convertToParamMap(id === null ? {} : { id })),
          snapshot: { queryParamMap: convertToParamMap(query) },
        },
      },
      { provide: PatientHubSource, useValue: source },
      { provide: BedMovementPort, useValue: { resolve: (): Promise<never> => Promise.reject(new Error('x')) } },
      { provide: BedOccupancyPort, useValue: { check: (): Promise<never> => Promise.reject(new Error('x')) } },
      { provide: BedNumberExtractor, useValue: { extract: (): null => null } },
      { provide: LocationChangePort, useValue: {} },
      { provide: LocationExtractor, useValue: { extract: (): null => null } },
      { provide: LinkRevocationChecker, useValue: revocation },
      { provide: DailyAdequacyService, useValue: adequacy },
      { provide: HypothesisSynthesizer, useValue: synth },
      { provide: HypothesisWriter, useValue: writer },
      { provide: DiagnosisSource, useValue: diagnosis },
      {
        provide: PlanSource,
        useValue: {
          loadRoute: (): Promise<null> => Promise.resolve(null),
          loadSwallowing: (): Promise<null> => Promise.resolve(null),
          loadCadence: (): Promise<null> => Promise.resolve(null),
          loadResponsible: (): Promise<null> => Promise.resolve(null),
          loadResponsibleOptions: (): Promise<string[]> => Promise.resolve([]),
        },
      },
      {
        provide: DailyEvolutionSource,
        useValue: { list: (): Promise<[]> => Promise.resolve([]), load: (): Promise<null> => Promise.resolve(null) },
      },
      { provide: EvolutionAiStructurer, useValue: { suggest: (): Promise<string> => Promise.resolve('') } },
      {
        provide: PatientMessageSource,
        useValue: {
          list: (): Promise<readonly never[]> => Promise.resolve([]),
          send: (request: PatientRecordRequest): Promise<never> => {
            sentMessages.push(request);

            return Promise.resolve({} as never);
          },
          sent: sentMessages,
        },
      },
      { provide: PatientTeamSource, useValue: { listLinked: (): Promise<readonly never[]> => Promise.resolve([]) } },
      { provide: MessageAiAssistant, useValue: {} },
      {
        provide: ObservationFollowUpPort,
        useValue: { suggestions: (): Promise<object> => Promise.resolve({ comunicacao: null, pendencia: null }) },
      },
      { provide: ParameterAiStructurer, useValue: { suggest: (): Promise<readonly never[]> => Promise.resolve([]) } },
      { provide: RefeedingRiskSource, useValue: { load: (): Promise<null> => Promise.resolve(null) } },
      {
        provide: AssessmentSource,
        useValue: { loadLatest: (): Promise<object> => Promise.resolve({ previous: {}, values: { handgrip: '14' } }) },
      },
      { provide: AssessmentAiStructurer, useValue: { structure: (): Promise<object> => Promise.resolve({}) } },
      { provide: AssessmentWriter, useValue: { save: (): Promise<void> => Promise.resolve() } },
      { provide: DailyRecordSource, useValue: { loadEntries: (): Promise<[]> => Promise.resolve([]) } },
      { provide: MonitoringSource, useClass: ProvisionalMonitoringSource },
      { provide: DailyRecordWriter, useValue: { record: (): Promise<[]> => Promise.resolve([]) } },
      { provide: FormulasApi, useValue: { listStandardizedForPatient: (): Promise<[]> => Promise.resolve([]) } },
      { provide: NutritionTargetsReader, useValue: { current: (): Promise<null> => Promise.resolve(null) } },
      InMemoryPatientMessages,
      {
        provide: PatientMessagesSource,
        useValue: {
          list: (): Promise<[]> => Promise.resolve([]),
          listBySender: (): Promise<[]> => Promise.resolve([]),
        },
      },
      { provide: PatientMessagesWriter, useExisting: InMemoryPatientMessages },
      { provide: ReplyTranscriber, useClass: ProvisionalReplyTranscriber },
      ProvisionalFollowUpClosureSource,
      { provide: FollowUpClosureSource, useExisting: ProvisionalFollowUpClosureSource },
      { provide: FollowUpClosureWriter, useExisting: ProvisionalFollowUpClosureSource },
      { provide: PriorStaysSource, useValue: priorStays },
      { provide: MeasuresSource, useClass: ProvisionalMeasuresSource },
      { provide: PriorStaysSynthesizer, useValue: priorSynth },
      {
        provide: ProfessionalProfileReader,
        useValue: { read: (): { name: string; role: string } => ({ name: 'Michelle', role }) },
      },
      {
        provide: PrescriptionSource,
        useValue: {
          load: (): Promise<readonly Prescription[]> => {
            const list = prescriptionStore.value === null ? [] : [prescriptionStore.value];

            return prescriptionStore.fail ? Promise.reject(new Error('x')) : Promise.resolve(list);
          },
          loadActive: (): Promise<readonly never[]> => Promise.resolve([]),
          loadReview: (): Promise<null> => Promise.resolve(null),
        },
      },
      { provide: NOW, useValue: (): Date => new Date(2026, 4, 28, 12) },
      { provide: UnreadNotificationsReader, useValue: unread },
      { provide: ClinicalAssessmentSource, useClass: ProvisionalClinicalAssessmentSource },
      { provide: ClinicalItemHistorySource, useClass: ProvisionalClinicalItemHistorySource },
      { provide: ViewportBreakpointService, useValue: { isDesktop: desktop } },
      {
        provide: LinkedHospitalsReader,
        useValue: { read: (): Promise<unknown[]> => Promise.resolve(hospitals) },
      },
    ],
  });
  await TestBed.inject(HospitalContextService).load();
  const fixture = TestBed.createComponent(PatientHubComponent);

  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();

  return fixture;
}

const text = (f: ComponentFixture<unknown>): string => (f.nativeElement as HTMLElement).textContent ?? '';

/** Botão só com ícone (ex.: o lápis do título), achado pelo nome acessível. */
const clickLabel = async (f: ComponentFixture<unknown>, label: string): Promise<void> => {
  (f.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)?.click();
  await f.whenStable();
  f.detectChanges();
};

describe('PatientHubComponent', () => {
  beforeEach(() => {
    localStorage.removeItem('conductia:clinical-open:p1');
    revocation.revoked = true;
    prescriptionStore.fail = false;
    prescriptionStore.value = null;
    adequacy.calls = 0;
    adequacy.result = { reason: 'no-target', status: 'unavailable' };
    adequacy.fail = false;
    priorStays.has = false;
    priorStays.fail = false;
    priorStays.calls.length = 0;
  });

  it('mostra a caixa de internações anteriores recolhida só quando há histórico no hospital em contexto', async () => {
    priorStays.has = true;
    const f = await setup(new FakeSource());

    await f.whenStable();
    f.detectChanges();

    expect(priorStays.calls).toEqual(['1:p1']);
    expect(text(f)).toContain('Internações anteriores');
    expect(f.nativeElement.querySelector('.stays__header').getAttribute('aria-expanded')).toBe('false');
  });

  it('403 sem vínculo revogado (ex.: sem permissão) mostra erro comum e mantém o hospital no contexto', async () => {
    const source = new FakeSource();

    source.denied = true;
    revocation.revoked = false;
    const f = await setup(source, 'p1', [{ id: 1, name: 'Hospital Vila Nova Star' }]);

    await f.whenStable();
    f.detectChanges();

    expect(text(f)).not.toContain('foi revogado');
    expect(TestBed.inject(HospitalContextService).selected()?.id).toBe(1);
  });

  it('acesso negado (403) bloqueia os dados, avisa em texto e tira o hospital do contexto (US-001-2-04)', async () => {
    const source = new FakeSource();

    source.denied = true;
    const f = await setup(source, 'p1', [
      { id: 1, name: 'Hospital Vila Nova Star' },
      { id: 2, name: 'Hospital B' },
    ]);

    await f.whenStable();
    f.detectChanges();

    expect(text(f)).toContain('Seu acesso a Hospital Vila Nova Star foi revogado');
    expect(text(f)).not.toContain('José Raimundo');
    expect(TestBed.inject(HospitalContextService).selected()?.id).toBe(2);
  });

  describe('Prescrição ativa', () => {
    it('mostra a prescrição vigente e passa a mostrar a nova depois de salva, sem recarregar', async () => {
      prescriptionStore.value = PRESCRIPTION;
      const f = await setup(new FakeSource());

      expect(text(f)).toContain('Fórmula Hub');
      prescriptionStore.value = { ...PRESCRIPTION, formulaName: 'Fórmula nova' };
      const assistant = TestBed.inject(AiAssistantService);

      (f.componentInstance as unknown as { editPrescription(): void }).editPrescription();
      (assistant.activeAction()?.editor?.inputs as { saved: () => void }).saved();
      await f.whenStable();
      f.detectChanges();

      expect(text(f)).toContain('Fórmula nova');
      expect(text(f)).not.toContain('Fórmula Hub');
    });

    it('sem prescrição não mostra o resumo; falha ao recarregar mantém o exibido', async () => {
      const f = await setup(new FakeSource());

      expect(f.nativeElement.querySelector('app-prescription-summary [data-testid="rx-summary"]')).toBeNull();
      prescriptionStore.value = PRESCRIPTION;
      await (f.componentInstance as unknown as { reloadPrescription: () => Promise<void> }).reloadPrescription();
      f.detectChanges();

      expect(text(f)).toContain('Fórmula Hub');
      prescriptionStore.fail = true;
      await (f.componentInstance as unknown as { reloadPrescription: () => Promise<void> }).reloadPrescription();
      f.detectChanges();

      expect(text(f)).toContain('Fórmula Hub');
    });
  });

  describe('acompanhamento na coluna de decisão (em teste)', () => {
    it('o atalho, o lápis e o dispositivo abrem os cadastros; salvar relê o painel', async () => {
      const f = await setup(new FakeSource());
      const assistant = TestBed.inject(AiAssistantService);
      const open = spyOn(assistant, 'openAction').and.callThrough();
      const panel = f.debugElement.query(By.directive(MonitoringPanelComponent))
        .componentInstance as MonitoringPanelComponent;
      const lastSaved = (): (() => void) => open.calls.mostRecent().args[0].editor?.inputs?.['saved'] as () => void;
      const before = panel.refreshKey();

      panel.register.emit();

      expect(open.calls.mostRecent().args[0].id).toBe('monitoring-record');
      lastSaved()();
      panel.assess.emit({ id: 'sne', insertedAt: '', kind: 'SNE', sites: ['Narina direita'] });

      expect(open.calls.mostRecent().args[0].label).toBe('Avaliação SNE');
      lastSaved()();
      f.detectChanges();

      expect(panel.refreshKey()).toBe(before + 2);
    });
  });

  describe('acompanhamento: bordas', () => {
    it('o atalho da tela abre o cadastro; sem o paciente carregado, nada abre', async () => {
      const f = await setup(new FakeSource());
      const assistant = TestBed.inject(AiAssistantService);

      spyOn(assistant, 'openAction');
      const hub = f.componentInstance as unknown as {
        profile: { set(v: null): void };
        assessDevice(device: object): void;
        editMonitoring(): void;
      };

      TestBed.inject(ScreenActionsService)
        .actions()
        .find(a => a.id === 'monitoring-record')
        ?.navigate?.();

      expect(assistant.openAction).toHaveBeenCalledTimes(1);

      hub.profile.set(null);
      hub.editMonitoring();
      hub.assessDevice({ kind: 'SNE' });

      expect(assistant.openAction).toHaveBeenCalledTimes(1);
    });
  });

  describe('Registro diário', () => {
    it('registra a ação "Evoluir paciente" nos atalhos e abre a evolução no painel lateral', async () => {
      const f = await setup(new FakeSource());
      const actions = TestBed.inject(ScreenActionsService).actions();
      const assistant = TestBed.inject(AiAssistantService);

      expect(actions.map(a => a.label)).toEqual([
        'Evoluir paciente',
        'Registrar diagnóstico',
        'Avaliação clínica',
        'Avaliação nutricional e funcional',
        'Registrar parâmetros e intercorrências',
        'Nova mensagem',
        'Movimentar leito',
        'Alterar unidade/ala',
        'Ajustar a prescrição',
        'Revisão da prescrição',
      ]);

      actions[0].navigate?.();
      f.detectChanges();

      expect(assistant.activeAction()?.id).toBe('daily-record');
      expect(assistant.activeAction()?.editor?.title).toBe('Evolução');
      (assistant.activeAction()?.editor?.inputs as { saved: () => void }).saved();
    });

    it('a ação "Nova mensagem" abre o cadastro conversacional (destinatário e texto), como o comunicado', async () => {
      const f = await setup(new FakeSource());
      const assistant = TestBed.inject(AiAssistantService);
      const action = TestBed.inject(ScreenActionsService)
        .actions()
        .find(a => a.id === 'patient-message');

      assistant.openAction(action as ScreenAction);
      f.detectChanges();
      const form = assistant.activeAction()?.form;

      expect(assistant.activeAction()?.id).toBe('patient-message');
      expect(form?.title).toBe('Nova mensagem');
      expect(form?.fields.map(field => [field.id, field.kind, field.required])).toEqual([
        ['recipients', 'mention', true],
        ['message', 'text', true],
      ]);
    });

    describe('Mensagens do paciente', () => {
      interface Hub {
        messageCount: { set(n: number): void };
        editMessage(): void;
        messagesTitle(): string;
      }
      const open = async (): Promise<{ hub: Hub; submit: (values: object) => Promise<void> }> => {
        const f = await setup(new FakeSource());
        const hub = f.componentInstance as unknown as Hub;

        hub.editMessage();
        const form = TestBed.inject(AiAssistantService).activeAction()?.form;

        return { hub, submit: (values): Promise<void> => Promise.resolve(form?.submit(values as never)) };
      };

      it('o "+" da seção abre o mesmo cadastro; o título mostra a contagem', async () => {
        const { hub } = await open();

        expect(TestBed.inject(AiAssistantService).activeAction()?.id).toBe('patient-message');
        expect(hub.messagesTitle()).toBe('Mensagens');
        hub.messageCount.set(1);

        expect(hub.messagesTitle()).toBe('1 Mensagem');
        hub.messageCount.set(3);

        expect(hub.messagesTitle()).toBe('3 Mensagens');
      });

      it('enviar grava no paciente com o autor, a data e os destinatários (pessoa, grupo e todos)', async () => {
        const { submit } = await open();
        const sent = TestBed.inject(PatientMessageSource) as unknown as { sent: PatientRecordRequest[] };

        await submit({
          message: 'Reposicionar a SNE',
          recipients: [
            { id: 7, name: 'Ana', photoUrl: null, specialty: 'Enfermeira' },
            { group: { memberCount: 3, profile: 'MEDICO' }, id: 0, name: '@medicos', photoUrl: null, specialty: '' },
            { group: { memberCount: 9, profile: null }, id: 0, name: '@todos', photoUrl: null, specialty: '' },
          ],
        });

        expect(sent.sent.length).toBe(1);
        expect(sent.sent[0].patientId).toBe('p1');
        expect(sent.sent[0].content).toBe('Reposicionar a SNE');
        expect(sent.sent[0].author).toBe('Michelle');
        expect(sent.sent[0].recipients).toEqual([{ id: 7, name: 'Ana', specialty: 'Enfermeira' }]);
        expect(sent.sent[0].recipientSpecs).toEqual([
          { professionalId: 7, type: 'PESSOA' },
          { perfil: 'MEDICO', type: 'GRUPO' },
          { type: 'TODOS' },
        ]);
      });

      it('sem conexão não envia e avisa', async () => {
        const { submit } = await open();

        TestBed.inject(ConnectivityService).online.set(false);

        await expectAsync(submit({ message: 'x', recipients: [] })).toBeRejected();
      });
    });

    it('perfil não médico não recebe a ação "Revisão da prescrição"', async () => {
      await setup(new FakeSource(), 'p1', [{ id: 1, name: 'Hospital Vila Nova Star' }], 'other');

      expect(
        TestBed.inject(ScreenActionsService)
          .actions()
          .map(a => a.label),
      ).toEqual([
        'Evoluir paciente',
        'Registrar diagnóstico',
        'Avaliação clínica',
        'Avaliação nutricional e funcional',
        'Registrar parâmetros e intercorrências',
        'Nova mensagem',
        'Movimentar leito',
        'Alterar unidade/ala',
      ]);
    });

    it('médico abre a Meta nutricional no painel lateral pelos atalhos', async () => {
      const f = await setup(new FakeSource());
      const assistant = TestBed.inject(AiAssistantService);
      const action = TestBed.inject(ScreenActionsService)
        .actions()
        .find(a => a.id === 'prescription-review');

      action?.navigate?.();
      f.detectChanges();

      expect(assistant.activeAction()?.id).toBe('prescription-review');
      expect(assistant.activeAction()?.editor?.title).toBe('Meta nutricional');
      const inputs = assistant.activeAction()?.editor?.inputs as { routeSaved: () => void; targetsSaved: () => void };

      inputs.routeSaved();
      inputs.targetsSaved();
    });

    it('"Ajustar a prescrição" abre a prescrição no painel lateral e só existe para o médico', async () => {
      const f = await setup(new FakeSource());
      const assistant = TestBed.inject(AiAssistantService);
      const action = TestBed.inject(ScreenActionsService)
        .actions()
        .find(a => a.id === 'adjust-prescription');

      action?.navigate?.();
      f.detectChanges();

      expect(assistant.activeAction()?.id).toBe('adjust-prescription');
      expect(assistant.activeAction()?.editor?.title).toBe('Prescrição');
    });

    it('os cadastros do painel não abrem sem o dado de que precisam (hospital, paciente ou perfil de médico)', async () => {
      const noHospital = await setup(new FakeSource(), 'p1', []);
      const assistant = TestBed.inject(AiAssistantService);

      (noHospital.componentInstance as unknown as { editPrescription(): void }).editPrescription();

      expect(assistant.activeAction()).toBeNull();
      noHospital.destroy();
    });

    it('a Meta nutricional é só do médico', async () => {
      TestBed.resetTestingModule();
      const f = await setup(new FakeSource(), 'p1', undefined, 'nurse');

      (f.componentInstance as unknown as { editNutritionReview(): void }).editNutritionReview();

      expect(TestBed.inject(AiAssistantService).activeAction()).toBeNull();
    });

    it('sem hospital com vínculo em contexto, a ação não é oferecida', async () => {
      await setup(new FakeSource(), 'p1', []);

      expect(TestBed.inject(ScreenActionsService).actions()).toEqual([]);
    });

    it('a ação sai dos atalhos quando o Hub é destruído', async () => {
      const f = await setup(new FakeSource());

      f.destroy();

      expect(TestBed.inject(ScreenActionsService).actions()).toEqual([]);
    });
  });

  it('sem histórico (ou sem hospital em contexto), a caixa não aparece', async () => {
    const f = await setup(new FakeSource());

    expect(text(f)).not.toContain('Internações anteriores');
    TestBed.resetTestingModule();
    const g = await setup(new FakeSource(), 'p1', []);

    expect(text(g)).not.toContain('Internações anteriores');
  });

  it('paciente real sem terapia, início, ala e leito não mostra tag nem tempo de terapia', async () => {
    const source = new FakeSource();

    source.profile = { ...PROFILE, bed: '', therapy: null, therapyStartDate: null, ward: 'Ala 2' };
    const f = await setup(source);

    expect(text(f)).toContain('Ala 2');
    expect(text(f)).not.toContain('Leito');
    expect(text(f)).not.toContain('Terapia há');
    expect((f.nativeElement as HTMLElement).querySelector('.hub__pill:not(.hub__pill--day)')).toBeNull();
    expect((f.nativeElement as HTMLElement).querySelector('.hub__tags app-therapy-tag')).toBeNull();
  });

  it('mostra identificação e a Hipótese completa quando preenchida', async () => {
    const f = await setup(new FakeSource());

    expect(text(f)).toContain('Hospital Vila Nova Star');
    expect(text(f)).not.toContain('Quinta-feira, 28 de maio');
    expect(text(f)).toContain('Ala 2 · Leito 35');
    expect(text(f)).toContain('José Raimundo Soares Neto');
    expect(text(f)).toContain('67 anos · 13/04/1959');
    expect(text(f)).toContain('Terapia há 2 dias');
    expect(text(f)).toContain('Insuficiência respiratória aguda.');
    expect((f.nativeElement as HTMLElement).querySelector('textarea:not(.input-chat__field)')).toBeNull();
  });

  it('sem Hipótese, só aparece o card de estado vazio do Diagnóstico (sem editar e sem os outros cards); tocar abre o editor', async () => {
    const source = new FakeSource();

    source.hypothesis = null;
    const f = await setup(source);
    const root = f.nativeElement as HTMLElement;

    expect(text(f)).toContain('Toque aqui e insira o diagnóstico.');
    expect(root.querySelector('[aria-label="Editar diagnóstico"]')).toBeNull();
    expect(root.querySelector('textarea:not(.input-chat__field)')).toBeNull();
    expect(Array.from(root.querySelectorAll('app-section-header h2')).map(h => h.textContent.trim())).toEqual([
      'Diagnóstico',
    ]);

    root.querySelector<HTMLButtonElement>('app-empty-card button')?.click();
    f.detectChanges();

    expect(TestBed.inject(AiAssistantService).activeAction()?.id).toBe('diagnosis');
  });

  describe('% de adequação (FT-004-7, US3)', () => {
    it('o resumo do Hub mostra o resultado calculado', async () => {
      adequacy.result = AVAILABLE;
      const f = await setup(new FakeSource());

      expect(text(f)).toContain('76% da meta (1.875 kcal)');
      expect(text(f)).toContain('73% da meta (112,5 g)');
    });

    it('sem meta, o resumo fica indisponível com orientação, sem percentual', async () => {
      const f = await setup(new FakeSource());

      expect(text(f)).toContain('Defina a meta calórica e proteica no Plano de intervenção para realizar a prescrição');
      expect(text(f)).not.toContain('% da meta');
    });

    it('falha no cálculo mantém o que já estava exibido', async () => {
      adequacy.result = AVAILABLE;
      const f = await setup(new FakeSource());

      adequacy.fail = true;
      window.dispatchEvent(new Event('focus'));
      await f.whenStable();
      f.detectChanges();

      expect(text(f)).toContain('76% da meta (1.875 kcal)');
    });
  });

  describe('recarga do aporte (foco, visibilidade e puxar para atualizar)', () => {
    it('retomar o foco recarrega o aporte; falha mantém o que estava na tela', async () => {
      adequacy.result = AVAILABLE;
      const f = await setup(new FakeSource());
      const before = adequacy.calls;

      window.dispatchEvent(new Event('focus'));
      await f.whenStable();
      f.detectChanges();

      expect(adequacy.calls).toBeGreaterThan(before);
      adequacy.fail = true;
      window.dispatchEvent(new Event('focus'));
      await f.whenStable();
      f.detectChanges();

      expect(text(f)).toContain('76% da meta (1.875 kcal)');
    });

    it('regra de visibilidade: visível recarrega; oculto não', () => {
      expect(reloadsOnVisibility('visible')).toBeTrue();
      expect(reloadsOnVisibility('hidden')).toBeFalse();
    });

    it('sem id na rota não busca o aporte', async () => {
      adequacy.calls = 0;
      await setup(new FakeSource(), null);

      expect(adequacy.calls).toBe(0);
    });

    it('o tratador de visibilidade e o puxar com a página rolada percorrem os dois ramos', async () => {
      const f = await setup(new FakeSource());
      const before = adequacy.calls;
      let state: DocumentVisibilityState = 'visible';

      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
      const hub = f.componentInstance as unknown as { onVisibility(): void };

      hub.onVisibility();
      const afterVisible = adequacy.calls;

      state = 'hidden';
      hub.onVisibility();
      delete (document as unknown as Record<string, unknown>)['visibilityState'];

      expect(afterVisible).toBeGreaterThan(before);
      spyOnProperty(window, 'scrollY', 'get').and.returnValue(120);
      const el = f.nativeElement as HTMLElement;
      const point = new Touch({ clientX: 0, clientY: 10, identifier: 1, target: el });

      el.dispatchEvent(new TouchEvent('touchstart', { changedTouches: [point], touches: [point] }));
      await f.whenStable();
    });

    it('arrasto curto ou sem toque inicial não recarrega', async () => {
      const f = await setup(new FakeSource());
      const before = adequacy.calls;
      const el = f.nativeElement as HTMLElement;
      const touch = (type: string, y: number): TouchEvent => {
        const point = new Touch({ clientX: 0, clientY: y, identifier: 1, target: el });

        return new TouchEvent(type, { changedTouches: [point], touches: type === 'touchstart' ? [point] : [] });
      };

      el.dispatchEvent(touch('touchstart', 10));
      el.dispatchEvent(touch('touchend', 50));
      el.dispatchEvent(touch('touchend', 300));
      await f.whenStable();

      expect(adequacy.calls).toBe(before);
    });

    it('puxar para atualizar (arrasto > 80px a partir do topo) recarrega', async () => {
      const f = await setup(new FakeSource());
      const before = adequacy.calls;
      const touch = (type: string, y: number): TouchEvent =>
        new TouchEvent(type, {
          changedTouches: [new Touch({ clientX: 0, clientY: y, identifier: 1, target: f.nativeElement })],
          touches:
            type === 'touchstart'
              ? [new Touch({ clientX: 0, clientY: y, identifier: 1, target: f.nativeElement })]
              : [],
        });

      (f.nativeElement as HTMLElement).dispatchEvent(touch('touchstart', 10));
      (f.nativeElement as HTMLElement).dispatchEvent(touch('touchend', 150));
      await f.whenStable();

      expect(adequacy.calls).toBeGreaterThan(before);
    });
  });

  it('indica paciente não encontrado', async () => {
    const source = new FakeSource();

    source.profile = null;

    expect(text(await setup(source))).toContain('Paciente não encontrado');
    TestBed.resetTestingModule();

    expect(text(await setup(new FakeSource(), null))).toContain('Paciente não encontrado');
  });

  it('indica erro de carregamento', async () => {
    const source = new FakeSource();

    source.fail = true;

    expect(text(await setup(source))).toContain('Não foi possível carregar');
  });

  it('formata terapia iniciada hoje e no singular, e volta ao histórico', async () => {
    const source = new FakeSource();

    source.profile = { ...PROFILE, birthDate: '1959-06-01', therapyStartDate: '2026-05-28' };
    const f = await setup(source);

    expect(text(f)).toContain('66 anos');
    expect(text(f)).toContain('Terapia iniciada hoje');

    TestBed.resetTestingModule();
    source.profile = { ...PROFILE, therapyStartDate: '2026-05-27' };

    expect(text(await setup(source))).toContain('Terapia há 1 dia');
  });

  it('calcula a idade no mês do aniversário e funciona sem hospital em contexto', async () => {
    const source = new FakeSource();

    source.profile = { ...PROFILE, birthDate: '1959-05-30' };

    expect(text(await setup(source, 'p1', []))).toContain('66 anos');

    TestBed.resetTestingModule();
    source.profile = { ...PROFILE, birthDate: '1959-05-10' };

    expect(text(await setup(source))).toContain('67 anos');
  });

  it('volta ao clicar na seta', async () => {
    const f = await setup(new FakeSource());

    locationMock.back.calls.reset();
    (f.nativeElement as HTMLElement).querySelector<HTMLElement>('.page-header__back button')?.click();

    expect(locationMock.back).toHaveBeenCalledOnceWith();
  });

  describe('Diagnóstico (FT-004-5)', () => {
    let f: ComponentFixture<PatientHubComponent>;
    let navigate: jasmine.Spy;
    const concluded = async (): Promise<void> => {
      await (f.componentInstance as unknown as { onAssessmentConcluded(): Promise<void> }).onAssessmentConcluded();
      f.detectChanges();
    };

    beforeEach(async () => {
      diagnosis.screening = true;
      diagnosis.fail = false;
      f = await setup(new FakeSource());
      navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    });

    it('concluir a avaliação com triagem positiva abre o Diagnóstico', async () => {
      await concluded();

      expect(navigate).toHaveBeenCalledOnceWith(['/patients', 'p1', 'diagnosis']);
    });

    it('concluir sem triagem positiva não abre o Diagnóstico', async () => {
      diagnosis.screening = false;
      await concluded();

      expect(navigate).not.toHaveBeenCalled();
    });

    it('offline: não calcula e avisa que precisa de conexão', async () => {
      TestBed.inject(ConnectivityService).online.set(false);
      await concluded();

      expect(navigate).not.toHaveBeenCalled();
      expect((f.nativeElement as HTMLElement).textContent).toContain(DIAGNOSIS_OFFLINE_HINT);
      TestBed.inject(ConnectivityService).online.set(true);
    });

    it('falha na leitura: avisa e não navega', async () => {
      diagnosis.fail = true;
      await concluded();

      expect(navigate).not.toHaveBeenCalled();
      expect((f.nativeElement as HTMLElement).textContent).toContain(DIAGNOSIS_FAILED_HINT);
    });

    it('o botão "Salvar avaliação" do formulário salva e dispara o fluxo do diagnóstico', async () => {
      const root = f.nativeElement as HTMLElement;

      const press = async (label: string): Promise<void> => {
        root.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)?.click();
        await f.whenStable();
        f.detectChanges();
        await f.whenStable();
      };

      // lápis abre o editor no painel; o ✓ salva e dispara o fluxo do diagnóstico
      await press('Editar avaliação nutricional e funcional');
      // o editor (renderizado no painel do app) avisa a tela pelo callback `saved` ao gravar
      const inputs = TestBed.inject(AiAssistantService).activeAction()?.editor?.inputs as { saved: () => void };

      inputs.saved();
      await f.whenStable();

      expect(navigate).toHaveBeenCalledOnceWith(['/patients', 'p1', 'diagnosis']);
    });

    it('o Hub dá acesso ao Diagnóstico a qualquer momento', () => {
      (f.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.hub__diagnosis')?.click();

      expect(navigate).toHaveBeenCalledOnceWith(['/patients', 'p1', 'diagnosis']);
    });
  });

  it('sem id de paciente, nada acontece', async () => {
    const g = await setup(new FakeSource(), null);
    const router = TestBed.inject(Router);

    spyOn(router, 'navigate');
    const c = g.componentInstance as unknown as { onAssessmentConcluded(): Promise<void>; openDiagnosis(): void };

    await c.onAssessmentConcluded();
    c.openDiagnosis();

    expect(router.navigate).not.toHaveBeenCalled();
  });

  describe('cadastro do Diagnóstico no painel lateral', () => {
    const el = (f: ComponentFixture<PatientHubComponent>): HTMLElement => f.nativeElement as HTMLElement;
    const open = async (f: ComponentFixture<PatientHubComponent>): Promise<void> => {
      f.detectChanges();
      await f.whenStable();
      f.detectChanges();
    };

    it('tocar no card vazio abre o editor no painel (sem campos dentro do card)', async () => {
      const source = new FakeSource();

      source.hypothesis = null;
      const f = await setup(source);
      const assistant = TestBed.inject(AiAssistantService);

      el(f).querySelector<HTMLButtonElement>('app-empty-card button')?.click();
      await open(f);

      expect(assistant.view()).toBe('editor');
      expect(assistant.activeAction()?.id).toBe('diagnosis');
      expect(el(f).querySelector('textarea:not(.input-chat__field)')).toBeNull();
    });

    it('o lápis abre o editor com o texto atual; o card ganha destaque e o lápis vira o ✓', async () => {
      const f = await setup(new FakeSource());
      const assistant = TestBed.inject(AiAssistantService);

      expect(el(f).querySelector('.hub__diag--editing')).toBeNull();
      await clickLabel(f, 'Editar diagnóstico');
      await open(f);

      const inputs = assistant.activeAction()?.editor?.inputs as { initialText: string; responsibleName: string };

      expect(assistant.activeAction()?.id).toBe('diagnosis');
      expect(inputs.initialText).toContain('Insuficiência respiratória aguda.');
      expect(inputs.responsibleName).toBe('Dr. Carlos Eduardo Lima');
      expect(el(f).querySelector('.hub__diag--editing')).not.toBeNull();
      expect(el(f).querySelector('[aria-label="Salvar diagnóstico"]')).not.toBeNull();
    });

    it('o ✓ do card pede o salvamento ao editor', async () => {
      const f = await setup(new FakeSource());

      spyOn(TestBed.inject(AssistantEditorController), 'run');

      await clickLabel(f, 'Editar diagnóstico');
      await open(f);
      await clickLabel(f, 'Salvar diagnóstico');

      expect(TestBed.inject(AssistantEditorController).run).toHaveBeenCalledWith('save');
    });

    it('o card Equipe responsável mostra o médico do cadastro: iniciais sem Dr., especialidade e WhatsApp', async () => {
      const f = await setup(new FakeSource());
      const root = el(f);

      expect(root.querySelector('.hub__team-name')?.textContent).toBe('Dr. Carlos Eduardo Lima');
      expect(root.querySelector('.hub__team-role')?.textContent).toBe('Nutrologia');
      expect(root.querySelector('.hub__team app-avatar')?.textContent.trim()).toBe('CL');
      const link = root.querySelector<HTMLAnchorElement>('.hub__team-contact');

      expect(link?.textContent).toBe('(11) 99999-8888');
      expect(link?.getAttribute('href')).toBe('https://wa.me/5511999998888');
    });

    it('no lugar da seta, o botão do WhatsApp abre a conversa com o médico', async () => {
      spyOn(window, 'open');
      const f = await setup(new FakeSource());
      const button = el(f).querySelector<HTMLElement>('.hub__team app-icon-button');

      expect(el(f).querySelector('.hub__team ph-icon[name="caret-right"]')).toBeNull();
      button?.click();

      expect(window.open).toHaveBeenCalledWith('https://wa.me/5511999998888', '_blank', 'noopener');
    });

    it('sem especialidade mostra "Médico responsável" e sem telefone não mostra o contato', async () => {
      const source = new FakeSource();

      source.profile = { ...PROFILE, responsibleDoctor: { name: 'Helena Prado', phone: null, specialty: null } };
      const f = await setup(source);

      expect(el(f).querySelector('.hub__team-role')?.textContent).toBe('Médico responsável');
      expect(el(f).querySelector('.hub__team-contact')).toBeNull();
    });

    it('paciente antigo, sem médico cadastrado, não mostra a equipe responsável', async () => {
      const source = new FakeSource();

      source.profile = { ...PROFILE, responsibleDoctor: null };
      const f = await setup(source);

      expect(text(f)).not.toContain('Equipe responsável');
    });

    it('depois de salvar, o card mostra o novo diagnóstico e libera a próxima etapa', async () => {
      const source = new FakeSource();

      source.hypothesis = null;
      const f = await setup(source);
      const assistant = TestBed.inject(AiAssistantService);

      el(f).querySelector<HTMLButtonElement>('app-empty-card button')?.click();
      await open(f);
      const inputs = assistant.activeAction()?.editor?.inputs as { saved: (text: string) => void };

      inputs.saved('Diagnóstico novo.');
      await open(f);

      expect(text(f)).toContain('Diagnóstico novo.');
      expect(text(f)).toContain('Equipe responsável');
      expect(text(f)).toContain('Avaliação clínica');
    });

    it('sem perfil carregado, o lápis não abre nada', async () => {
      const f = await setup(new FakeSource());
      const hub = f.componentInstance as unknown as { profile: { set(v: null): void }; editDiagnosis(): void };

      hub.profile.set(null);
      hub.editDiagnosis();

      expect(TestBed.inject(AiAssistantService).view()).toBe('chat');
    });
  });

  describe('layout do Figma (3 colunas) e evoluções', () => {
    let f: ComponentFixture<PatientHubComponent>;
    const el = (): HTMLElement => f.nativeElement as HTMLElement;

    beforeEach(async () => {
      f = await setup(new FakeSource());
    });

    it('mostra as seções em três colunas: avaliações, decisão e Evoluções com Mensagens', () => {
      const titles = Array.from(el().querySelectorAll('app-section-header h2')).map(h => h.textContent.trim());

      // Em teste: a coluna 2 reúne o que decide a conduta (metas, tolerância, dispositivos, exames e prescrição).
      expect(titles).toEqual([
        'Diagnóstico',
        'Avaliação clínica',
        'Avaliação nutricional e funcional',
        'Metas nutricionais',
        'Tolerância e parâmetros',
        'Exames recentes',
        'Prescrição ativa',
        'Evoluções',
        'Mensagens',
      ]);

      expect(el().querySelector('.hub__bed')?.textContent).toContain('Ala 2 · Leito 35');
      expect(el().querySelector('app-date-strip')).not.toBeNull();
    });

    it('Calorias e Proteína ganham a barrinha de sinalização: sempre cheia, verde e azul', () => {
      const hub = f.componentInstance as unknown as { adequacy: { set(v: unknown): void } };

      hub.adequacy.set({
        calories: { intake: 0, percent: 0, target: 1 },
        protein: { intake: 0, percent: 0, target: 1 },
        sources: { food: null, infusion: null },
        status: 'available',
        targets: { kcalPerDay: 1680, kcalPerKg: 25, proteinPerDay: 100, proteinPerKg: 1.5 },
      });
      f.detectChanges();
      const bars = Array.from(el().querySelectorAll<HTMLElement>('.hub__tile-bar'));

      expect(bars.map(b => b.dataset['nutrient'])).toEqual(['caloric', 'protein']);
      expect(bars.map(b => b.closest('.hub__tile')?.textContent)).toEqual([
        jasmine.stringContaining('Calorias'),
        jasmine.stringContaining('Proteína'),
      ] as unknown as string[]);
    });

    it('médico: tocar no card de uma meta (clique ou Enter) abre a Meta nutricional; os cards viram botões', () => {
      const hub = f.componentInstance as unknown as { adequacy: { set(v: unknown): void } };

      hub.adequacy.set({
        calories: { intake: 0, percent: 0, target: 1 },
        protein: { intake: 0, percent: 0, target: 1 },
        sources: { food: null, infusion: null },
        status: 'available',
        targets: { kcalPerDay: 1680, kcalPerKg: 25, proteinPerDay: 100, proteinPerKg: 1.5 },
      });
      f.detectChanges();
      const assistant = TestBed.inject(AiAssistantService);
      const tile = el().querySelector('.hub__tile') as HTMLElement;

      expect(tile.getAttribute('role')).toBe('button');
      tile.click();

      expect(assistant.activeAction()?.id).toBe('prescription-review');
      assistant.closePanel();
      tile.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

      expect(assistant.activeAction()?.id).toBe('prescription-review');
    });

    it('a tag do card fixo mostra "Hoje" ou a data escolhida com "há N dias"', () => {
      const tag = (): string => el().querySelector('.hub__pill--day')?.textContent.trim() ?? '';
      const hub = f.componentInstance as unknown as { day: { set(d: Date): void }; today: Date };
      const ago = (n: number): Date => new Date(hub.today.getFullYear(), hub.today.getMonth(), hub.today.getDate() - n);
      const label = (d: Date): string =>
        `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;

      expect(tag()).toBe('Hoje');
      hub.day.set(ago(2));
      f.detectChanges();

      expect(tag()).toBe(`${label(ago(2))} - há 2 dias`);
      hub.day.set(ago(1));
      f.detectChanges();

      expect(tag()).toBe(`${label(ago(1))} - há 1 dia`);
    });

    it('mobile: o card do paciente trava no topo ao rolar e se solta ao voltar ao lugar natural', () => {
      const card = el().querySelector('.hub__identity') as HTMLElement;
      const scroller = document.scrollingElement as Element;
      let rectTop = 116;
      let scrollTop = 0;

      spyOn(card, 'getBoundingClientRect').and.callFake(() => ({ top: rectTop }) as DOMRect);
      spyOnProperty(scroller, 'scrollTop', 'get').and.callFake(() => scrollTop);
      const scrollTo = (y: number, top: number): void => {
        scrollTop = y;
        rectTop = top;
        document.dispatchEvent(new Event('scroll'));
        f.detectChanges();
      };
      const back = (): HTMLElement => card.querySelector('.hub__identity-back') as HTMLElement;

      expect(back().getAttribute('aria-hidden')).toBe('true');
      scrollTo(500, 8);

      expect(card.classList).toContain('hub__identity--stuck');
      expect(back().getAttribute('aria-hidden')).toBe('false');
      // rolando de volta, o card continua travado até chegar ao lugar natural
      scrollTo(300, 8);

      expect(card.classList).toContain('hub__identity--stuck');
      locationMock.back.calls.reset();
      (back().querySelector('button') as HTMLButtonElement).click();

      expect(locationMock.back).toHaveBeenCalledTimes(1);
      scrollTo(0, 116);

      expect(card.classList).not.toContain('hub__identity--stuck');
      expect(back().getAttribute('aria-hidden')).toBe('true');
    });

    it('o lápis da Avaliação clínica abre o editor no painel; o card ganha destaque e o lápis vira o ✓ que salva', async () => {
      const assistant = TestBed.inject(AiAssistantService);

      expect(el().querySelector('.hub__diag--editing')).toBeNull();
      await clickLabel(f, 'Editar avaliação clínica');

      expect(assistant.view()).toBe('editor');
      expect(assistant.activeAction()?.id).toBe('clinical-assessment');
      expect(el().querySelector('.hub__diag--editing')).not.toBeNull();
      expect(el().querySelector('button[aria-label="Editar avaliação clínica"]')).toBeNull();
      expect(el().querySelector('button[aria-label="Salvar avaliação clínica"]')).not.toBeNull();
    });

    it('o ✓ salva pelo editor aberto, e ao fechar o painel o lápis volta', async () => {
      const assistant = TestBed.inject(AiAssistantService);
      const run = jasmine.createSpy('run');

      await clickLabel(f, 'Editar avaliação clínica');
      TestBed.inject(AssistantEditorController).attach({ actions: signal([]), placeholder: 'M', run });
      await clickLabel(f, 'Salvar avaliação clínica');

      expect(run).toHaveBeenCalledWith('save');
      assistant.closePanel();
      f.detectChanges();

      expect(el().querySelector('button[aria-label="Editar avaliação clínica"]')).not.toBeNull();
      expect(el().querySelector('.hub__diag--editing')).toBeNull();
    });

    it('chegando do cadastro do paciente (?avaliar=1) abre a avaliação clínica uma vez e limpa o parâmetro', async () => {
      TestBed.resetTestingModule();
      const navigate = spyOn(Router.prototype, 'navigate').and.resolveTo(true);
      const g = await setup(new FakeSource(), 'p1', undefined, undefined, { avaliar: '1' });
      const assistant = TestBed.inject(AiAssistantService);

      expect(assistant.view()).toBe('editor');
      expect(assistant.activeAction()?.id).toBe('clinical-assessment');
      expect(navigate).toHaveBeenCalledWith([], {
        queryParams: { avaliar: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });

      expect(g.nativeElement).toBeTruthy();
    });

    it('sem o parâmetro, a tela abre sem o editor', () => {
      expect(TestBed.inject(AiAssistantService).view()).toBe('chat');
    });

    it('o lápis da Avaliação nutricional e funcional abre o editor no painel e destaca o card; o ✓ fecha', async () => {
      const assistant = TestBed.inject(AiAssistantService);

      expect(el().querySelector('app-nutritional-functional-tiles')).not.toBeNull();
      expect(el().querySelector('.hub__diag--editing')).toBeNull();
      el().querySelector<HTMLButtonElement>('[aria-label="Editar avaliação nutricional e funcional"]')?.click();
      f.detectChanges();
      await f.whenStable();
      f.detectChanges();

      expect(assistant.activeAction()?.id).toBe('nutritional-functional');
      expect(el().querySelector('.hub__diag--editing')).not.toBeNull();
      expect(el().querySelector('[aria-label="Salvar avaliação nutricional e funcional"]')).not.toBeNull();
    });

    it('o editor da Avaliação clínica avisa a tela ao salvar: os cards são lidos de novo', async () => {
      const assistant = TestBed.inject(AiAssistantService);
      const hub = f.componentInstance as unknown as { clinicalVersion(): number };

      await clickLabel(f, 'Editar avaliação clínica');
      const before = hub.clinicalVersion();
      const inputs = assistant.activeAction()?.editor?.inputs as { saved: () => void };

      inputs.saved();

      expect(hub.clinicalVersion()).toBe(before + 1);
    });

    const openClinical = async (): Promise<unknown> => {
      await clickLabel(f, 'Editar avaliação clínica');

      return TestBed.inject(AiAssistantService).activeAction()?.editor?.inputs;
    };

    it('os gráficos de Peso e IMC vêm da fonte de medidas; salvar a avaliação clínica lê de novo e erro mantém os gráficos', async () => {
      const hub = f.componentInstance as unknown as {
        measures(): { weight: { caption: string } | null } | null;
      };
      const load = spyOn(TestBed.inject(MeasuresSource), 'load').and.callThrough();
      const inputs = (await openClinical()) as { saved: () => void };

      expect(hub.measures()?.weight?.caption).toContain('6 medições');
      // O Peso abre sozinho; o IMC nasce fechado (card com o valor), com a opção de abrir o gráfico.
      expect(el().querySelectorAll('app-measure-chart').length).toBe(1);
      expect(el().textContent).toContain('Peso');
      inputs.saved();

      expect(load).toHaveBeenCalledTimes(1);

      load.and.rejectWith(new Error('x'));
      inputs.saved();
      await f.whenStable();

      expect(hub.measures()?.weight?.caption).toContain('6 medições');
    });

    it('o atalho tracejado do card (NRS-2002, GLIM, SARC-F) abre a conversa compacta só desse dado', async () => {
      const hub = f.componentInstance as unknown as { addClinicalItem(title: string): void };
      const assistant = TestBed.inject(AiAssistantService);

      hub.addClinicalItem('GLIM');
      await f.whenStable();

      expect(assistant.activeAction()?.id).toBe('clinical-item');
      expect(assistant.activeAction()?.compact).toBeTrue();
    });

    it('salvar o dado do atalho recarrega o card e fecha a sidebar', async () => {
      const hub = f.componentInstance as unknown as { addClinicalItem(title: string): void };
      const assistant = TestBed.inject(AiAssistantService);

      spyOn(assistant, 'closePanel');

      hub.addClinicalItem('SARC-F');
      await assistant.activeAction()?.conversation?.submit({ value: '3' });

      expect(assistant.closePanel).toHaveBeenCalledWith();
    });

    it('sem avaliação clínica o estado vazio abre a conversa pergunta por pergunta, não o editor', () => {
      const hub = f.componentInstance as unknown as {
        clinicalFilled: { set(v: boolean): void };
        editClinicalAssessment(): void;
      };

      hub.clinicalFilled.set(false);
      hub.editClinicalAssessment();
      const action = TestBed.inject(AiAssistantService).activeAction();

      expect(action?.id).toBe('clinical-assessment');
      expect(action?.conversation?.steps[0].id).toBe('tnType');
      expect(action?.editor).toBeUndefined();
    });

    it('o primeiro dia da faixa de datas é o do cadastro (ou o início da terapia); sem nenhum, não há limite', () => {
      const hub = f.componentInstance as unknown as {
        profile: { set(p: unknown): void };
        firstDay(): Date | null;
      };

      hub.profile.set({ ...PROFILE, registeredAt: '2026-05-27' });

      expect(hub.firstDay()?.getDate()).toBe(27);
      hub.profile.set({ ...PROFILE, therapyStartDate: '2026-05-20' });

      expect(hub.firstDay()?.getDate()).toBe(20);
      hub.profile.set({ ...PROFILE, therapyStartDate: null });

      expect(hub.firstDay()).toBeNull();
    });

    it('abrindo com ?data= de um dia anterior, o paciente fica em somente leitura: com os dados e sem botões de editar', async () => {
      TestBed.resetTestingModule();
      const g = await setup(new FakeSource(), 'p1', undefined, undefined, { data: '2026-05-20' });
      const root = g.nativeElement as HTMLElement;
      const hub = g.componentInstance as unknown as { day(): Date; readOnly(): boolean };

      expect(hub.day().getDate()).toBe(20);
      expect(hub.readOnly()).toBeTrue();
      expect(root.textContent).toContain('Insuficiência respiratória aguda.');
      expect(root.querySelectorAll('app-section-header app-icon-button').length).toBe(0);
      expect(root.textContent).not.toContain('Evoluir Paciente');
      expect(root.querySelector('app-empty-card button:not(:disabled)')).toBeNull();
    });

    for (const raw of ['lixo', '2999-01-01', '2026-13-45']) {
      it(`?data=${raw} (inválida ou futura) abre em hoje, no modo normal`, async () => {
        TestBed.resetTestingModule();
        const g = await setup(new FakeSource(), 'p1', undefined, undefined, { data: raw });
        const hub = g.componentInstance as unknown as { readOnly(): boolean };

        expect(hub.readOnly()).toBeFalse();
      });
    }

    it('voltar no tempo pela faixa de datas também leva ao modo somente leitura', async () => {
      const hub = f.componentInstance as unknown as { day: { set(d: Date): void }; readOnly(): boolean };

      expect(el().textContent).toContain('Evoluir Paciente');

      hub.day.set(new Date(2026, 4, 20));
      f.detectChanges();

      expect(hub.readOnly()).toBeTrue();
      expect(el().textContent).not.toContain('Evoluir Paciente');
    });

    it('escolher outro dia na faixa de datas passa o dia às Evoluções', async () => {
      const before = el().querySelector('app-patient-evolutions');
      const strip = f.debugElement.query(By.directive(DateStripComponent)).componentInstance as DateStripComponent;
      const day = new Date(2026, 4, 20);

      strip.dateChange.emit(day);
      f.detectChanges();
      await f.whenStable();

      expect(before).not.toBeNull();
      expect((f.componentInstance as unknown as { day(): Date }).day()).toBe(day);
    });

    it('salvar a evolução lê as Evoluções de novo', () => {
      const hub = f.componentInstance as unknown as { evolutionsVersion(): number; editDailyRecord(): void };
      const before = hub.evolutionsVersion();

      hub.editDailyRecord();
      (TestBed.inject(AiAssistantService).activeAction()?.editor?.inputs as { saved: () => void }).saved();

      expect(hub.evolutionsVersion()).toBe(before + 1);
    });
  });

  describe('cabeçalho do Figma (4608:4893)', () => {
    let f: ComponentFixture<PatientHubComponent>;
    const el = (): HTMLElement => f.nativeElement as HTMLElement;

    beforeEach(async () => {
      f = await setup(new FakeSource());
    });

    it('há uma só faixa de datas, abaixo do card do paciente (Figma 4792:32862)', () => {
      const strips = el().querySelectorAll('app-date-strip');
      const identity = el().querySelector('.hub__identity') as HTMLElement;

      expect(strips.length).toBe(1);
      expect(el().querySelector('app-page-header app-date-strip')).toBeNull();
      expect(identity.nextElementSibling).toBe(strips[0]);
    });

    it('no mobile o cabeçalho não tem o sino (só os atalhos)', async () => {
      desktop.set(false);
      f.detectChanges();

      expect(el().querySelector('.page-header__bell')).toBeNull();
      desktop.set(true);
    });

    it('mostra o sino com as não lidas e abre as notificações', async () => {
      const router = TestBed.inject(Router);
      const navigate = spyOn(router, 'navigate').and.resolveTo(true);

      await clickLabel(f, 'Notificações');

      expect(el().querySelector('app-badge')?.textContent).toContain('3');
      expect(navigate).toHaveBeenCalledWith(['/notifications']);
    });
  });
});
