import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';

import { ClinicalParamsService } from '../../../shared/clinical-rules/clinical-params.service';
import { ButtonComponent } from '../../../shared/components/button/button.component';
import { FieldCardComponent } from '../../../shared/components/field-card/field-card.component';
import { LaunchService } from '../../../shared/launch/launch.service';
import { AiAssistantService } from '../../../shared/services/ai-assistant.service';
import {
  AssistantEditorController,
  type EditorAction,
} from '../../../shared/services/assistant-editor-controller.service';
import { ConnectivityService } from '../../../shared/services/connectivity.service';
import { NOW, ProfessionalProfileReader } from '../../home/professional-profile';
import { FormulasApi } from '../../pharmacy/formulas-api';
import { DynamicLayoutSource } from '../dynamic-area/dynamic-layout-source';
import { NutritionTargetsReader } from '../plan/nutrition-targets-reader';
import { formatNumber } from '../plan/plan-targets';
import { CONDUCT_OPTIONS, type ConductAction, conductNeedsReason, conductRecordId, describeConduct } from './conduct';
import { prescriptionLaunchText } from './launch-text';
import {
  AdministrationModality,
  CONTINUOUS_HOURS,
  DEFAULT_PRESCRIPTION_ROUTES,
  evaluatePrescription,
  IntakeTargets,
  MODALITY_OPTIONS,
  PrescriptionDraft,
  PrescriptionFormula,
  toPrescription,
} from './prescription.models';
import { PrescriptionSource } from './prescription-source';

export const PRESCRIPTION_OFFLINE_HINT =
  'Conexão necessária para ajustar a prescrição. Reconecte para editar e salvar.';
export const PRESCRIPTION_SAVE_FAILED_HINT =
  'Não foi possível salvar a prescrição. O que você digitou foi mantido; tente novamente.';
export const PRESCRIPTION_LOAD_FAILED_HINT = 'Não foi possível carregar as fórmulas do hospital agora.';
export const NO_TARGET_HINT = 'Sem meta definida: a comparação com a meta está indisponível.';
export const EMPTY_CATALOG_HINT = 'Nenhuma fórmula padronizada para este hospital.';
export const CONDUCT_DATE_HINT = 'Informe o início previsto como dd/mm/aaaa, ou deixe em branco.';
export const CONDUCT_REASON_HINT = 'Informe o motivo para registrar esta conduta.';
export const NO_LAST_PRESCRIPTION_HINT = 'Este paciente ainda não tem prescrição anterior.';

/** Atalhos de vazão (mL/h) acima do campo de mensagem. */
const RATE_SHORTCUTS: Readonly<Record<string, number>> = { 'rate+10': 10, 'rate+20': 20, 'rate-10m': -10 };
/** Passo dos botões − e + (mL/h) e intervalos do segurar: o repeat acelera. */
const RATE_STEP = 5;
const HOLD_DELAY_MS = 400;
const HOLD_FAST_AFTER = 6;
const HOLD_SLOW_MS = 150;
const HOLD_FAST_MS = 60;

/** dd/mm/aaaa → AAAA-MM-DD; vazio → ''; data inexistente ou fora do formato → null. */
export function isoOfBrDate(text: string): string | null {
  const value = text.trim();

  if (value === '') {
    return '';
  }
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/u.exec(value);

  if (match === null) {
    return null;
  }
  const [, day, month, year] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  const valid =
    date.getFullYear() === Number(year) && date.getMonth() === Number(month) - 1 && date.getDate() === Number(day);

  return valid ? `${year}-${month}-${day}` : null;
}

const EMPTY: PrescriptionDraft = {
  formula: null,
  modality: 'continuous',
  nursingNotes: '',
  pauseTimes: [],
  startTime: '',
  volume: '',
};

/**
 * Prescrição no painel lateral conversacional (Thiago, 2026-11-25): fórmula, volume, modalidade, horários e orientações
 * em cards de um por linha, com o aporte calculado frente à meta. "Usar a última prescrição" e "Adicionar horário de
 * pausa" ficam como atalhos acima do campo de mensagem; a IA ainda não funciona. Substitui o antigo bottom sheet.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonComponent, FieldCardComponent],
  selector: 'app-prescription-editor',
  styleUrl: './prescription-editor.component.scss',
  templateUrl: './prescription-editor.component.html',
})
export class PrescriptionEditorComponent {
  readonly patientId = input.required<string>();
  readonly hospitalId = input.required<number>();
  /** Chamado depois de a prescrição virar a vigente. */
  readonly saved = input<() => void>(() => undefined);
  /** Chamado ao marcar como lançado: na revisão em sequência, é o fim do paciente e avança a fila. */
  readonly launched = input<() => void>(() => undefined);

  protected readonly online = inject(ConnectivityService).online;
  protected readonly modalityLabels = MODALITY_OPTIONS.map(o => o.label);
  protected readonly formulas = signal<readonly PrescriptionFormula[]>([]);
  protected readonly formulaNames = computed(() => this.formulas().map(f => f.name));
  protected readonly draft = signal<PrescriptionDraft>(EMPTY);
  protected readonly busy = signal(false);
  protected readonly hint = signal<string | null>(null);
  protected readonly touched = signal(false);
  protected readonly targets = signal<IntakeTargets | null>(null);
  protected readonly conductOptions = CONDUCT_OPTIONS;
  /** Conduta escolhida hoje para a via; só é gravada ao salvar. */
  protected readonly conduct = signal<ConductAction | null>(null);
  protected readonly conductReason = signal('');
  /** Início previsto de uma terapia prescrita e "não iniciada" (dd/mm/aaaa); vazio = presumido no D1. */
  protected readonly startDate = signal('');
  protected readonly lastConduct = signal<string | null>(null);
  /** Percentuais da meta antes do ajuste (prescrição vigente), para mostrar o efeito ao vivo. */
  protected readonly baseline = signal<{ readonly kcal: number | null; readonly protein: number | null } | null>(null);
  protected readonly effect = computed(() => {
    const before = this.baseline();
    const now = this.evaluation().intake;

    if (before === null || now === null) {
      return null;
    }
    const part = (label: string, a: number | null, b: number | null): string | null =>
      a === null || b === null ? null : `${a}% → ${b}% da meta ${label}`;

    return [part('calórica', before.kcal, now.kcalPercent), part('proteica', before.protein, now.proteinPercent)]
      .filter((text): text is string => text !== null)
      .join(' · ');
  });
  /** Vazão atual (mL/h) para os botões − e +; sem volume válido, zero. */
  protected readonly rate = computed(() => this.evaluation().intake?.rateMlPerHour ?? 0);
  /** O atalho verde de salvar só aparece com algum campo preenchido (Thiago, 2026-12-07). */
  protected readonly hasInput = computed(() => {
    const d = this.draft();

    return (
      d.formula !== null ||
      d.volume.trim() !== '' ||
      d.startTime !== '' ||
      d.nursingNotes.trim() !== '' ||
      this.conduct() !== null
    );
  });
  protected readonly evaluation = computed(() => evaluatePrescription(this.draft(), this.targets()));
  protected readonly modalityLabel = computed(
    () => MODALITY_OPTIONS.find(o => o.id === this.draft().modality)?.label ?? '',
  );
  protected readonly continuous = computed(() => this.draft().modality === 'continuous');
  protected readonly density = computed(() => {
    const f = this.draft().formula;

    return f ? `${f.kcalPerMl ?? 0} kcal/mL · ${f.proteinPerMl ?? 0} g de proteína/mL` : '';
  });
  protected readonly intakeLines = computed(() => {
    const intake = this.evaluation().intake;

    if (intake === null) {
      return null;
    }
    const percent = (value: number | null): string => (value === null ? 'meta indisponível' : `${value}% da meta`);

    return {
      kcal: `${formatNumber(intake.kcal)} kcal (${percent(intake.kcalPercent)})`,
      protein: `${formatNumber(intake.protein)} g de proteína (${percent(intake.proteinPercent)})`,
      rate: `${formatNumber(intake.rateMlPerHour)} mL/h em ${formatNumber(intake.hours)} h de administração`,
    };
  });
  protected readonly emptyCatalogHint = EMPTY_CATALOG_HINT;
  protected readonly noTargetHint = NO_TARGET_HINT;

  private readonly catalog = inject(FormulasApi);
  private readonly targetsReader = inject(NutritionTargetsReader);
  private readonly prescriptions = inject(PrescriptionSource);
  private readonly professional = inject(ProfessionalProfileReader);
  private readonly assistant = inject(AiAssistantService);
  private readonly editor = inject(AssistantEditorController);
  private readonly now = inject(NOW);
  private readonly layout = inject(DynamicLayoutSource);
  private readonly launch = inject(LaunchService);
  private readonly params = inject(ClinicalParamsService);
  private loaded = false;
  private holdTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => {
      const patient = this.patientId();
      const hospital = this.hospitalId();

      if (!this.loaded) {
        this.loaded = true;
        void this.load(patient, hospital);
      }
    });
    effect(onCleanup => {
      const actions = computed<readonly EditorAction[]>(() => [
        { id: 'last', label: 'Usar a última prescrição' },
        { id: 'rate-10m', label: '−10' },
        { id: 'rate+10', label: '+10' },
        { id: 'rate+20', label: '+20' },
        ...(this.continuous() ? [] : [{ id: 'pause', label: 'Adicionar horário de pausa' }]),
        { id: 'copy', label: 'Copiar para o sistema do hospital' },
        ...(this.launch.statusOf(this.patientId()) === 'to-launch'
          ? [{ id: 'launched', label: 'Marcar como lançado' }]
          : []),
        ...(this.hasInput() ? [{ finish: true, id: 'save', label: 'Salvar prescrição' }] : []),
      ]);

      onCleanup(
        this.editor.attach({
          actions,
          placeholder: 'Escreva a sua mensagem',
          run: (action): void => {
            if (action === 'last') {
              void this.useLast();
            } else if (action.startsWith('rate')) {
              this.adjustRate(RATE_SHORTCUTS[action]);
            } else if (action === 'copy') {
              void this.copyText();
            } else if (action === 'launched') {
              void this.markLaunched();
            } else if (action === 'pause') {
              this.patch({ pauseTimes: [...this.draft().pauseTimes, ''] });
            } else {
              void this.save();
            }
          },
        }),
      );
    });
  }

  protected selectFormula(name: string): void {
    this.patch({ formula: this.formulas().find(f => f.name === name) ?? null });
  }

  protected setModality(label: string): void {
    const modality: AdministrationModality = MODALITY_OPTIONS.find(o => o.label === label)?.id ?? 'continuous';

    this.patch({ modality, pauseTimes: modality === 'continuous' ? [] : this.draft().pauseTimes });
  }

  /** Soma `delta` mL/h à vazão atual; o volume diário acompanha (vazão × horas), nunca abaixo de zero. */
  protected adjustRate(delta: number): void {
    const hours = this.evaluation().intake?.hours ?? CONTINUOUS_HOURS;
    const next = Math.max(0, this.rate() + delta);

    this.patch({ volume: next === 0 ? '' : String(Math.round(next * hours * 100) / 100).replace('.', ',') });
  }

  /** Segurar − ou +: repete depois de um instante e acelera (Thiago: segurar acelera). */
  protected startHold(direction: -1 | 1): void {
    this.stopHold();
    this.adjustRate(direction * RATE_STEP);
    let ticks = 0;
    const tick = (): void => {
      this.adjustRate(direction * RATE_STEP);
      ticks++;
      this.holdTimer = setTimeout(tick, ticks >= HOLD_FAST_AFTER ? HOLD_FAST_MS : HOLD_SLOW_MS);
    };

    this.holdTimer = setTimeout(tick, HOLD_DELAY_MS);
  }

  protected stopHold(): void {
    if (this.holdTimer !== null) {
      clearTimeout(this.holdTimer);
      this.holdTimer = null;
    }
  }

  protected chooseConduct(action: ConductAction): void {
    this.conduct.set(this.conduct() === action ? null : action);
    this.hint.set(null);
  }

  protected setReason(text: string): void {
    this.conductReason.set(text);
    this.hint.set(null);
  }

  protected setStartDate(text: string): void {
    this.startDate.set(text);
    this.hint.set(null);
  }

  protected needsReason(): boolean {
    const action = this.conduct();

    return action !== null && conductNeedsReason(action);
  }

  protected setVolume(volume: string): void {
    this.patch({ volume });
  }

  protected setStart(startTime: string): void {
    this.patch({ startTime });
  }

  protected setNotes(nursingNotes: string): void {
    this.patch({ nursingNotes });
  }

  protected setPause(index: number, value: string): void {
    this.patch({ pauseTimes: this.draft().pauseTimes.map((p, i) => (i === index ? value : p)) });
  }

  protected removePause(index: number): void {
    this.patch({ pauseTimes: this.draft().pauseTimes.filter((_, i) => i !== index) });
  }

  /** Preenche o formulário com a última prescrição da via, para ajustar só o que mudou. */
  protected async useLast(): Promise<void> {
    try {
      const route = DEFAULT_PRESCRIPTION_ROUTES[0];
      const last = (await this.prescriptions.load(this.patientId())).find(p => p.route === route);

      if (!last) {
        this.hint.set(NO_LAST_PRESCRIPTION_HINT);

        return;
      }
      this.draft.set({
        formula: this.formulas().find(f => f.id === last.formulaId) ?? null,
        modality: last.modality,
        nursingNotes: last.nursingNotes,
        pauseTimes: last.pauseTimes,
        startTime: last.startTime,
        volume: String(last.volumeMl).replace('.', ','),
      });
      this.hint.set(null);
    } catch {
      this.hint.set(PRESCRIPTION_LOAD_FAILED_HINT);
    }
  }

  /** Copia o texto consolidado (o que está no formulário ou, sem ele, a prescrição vigente da via) para colar no hospital. */
  protected async copyText(): Promise<void> {
    const route = DEFAULT_PRESCRIPTION_ROUTES[0];
    const conduct = this.conduct();

    try {
      const typed = toPrescription(this.draft(), {
        at: this.now().toISOString(),
        author: this.professional.read().name,
        route,
      });
      const prescription = typed ?? (await this.prescriptions.load(this.patientId())).find(p => p.route === route);

      if (prescription === undefined) {
        this.hint.set('Ainda não há prescrição para copiar.');

        return;
      }
      await navigator.clipboard.writeText(
        prescriptionLaunchText(
          prescription,
          conduct === null ? undefined : { action: conduct, reason: this.conductReason() },
        ),
      );
      this.hint.set('Texto copiado. Cole no sistema do hospital e marque como lançado.');
    } catch {
      this.hint.set('Não foi possível copiar. Tente de novo.');
    }
  }

  /** O profissional colou no sistema do hospital: sai da fila "a lançar". */
  protected async markLaunched(): Promise<void> {
    await this.launch.markLaunched(this.patientId(), DEFAULT_PRESCRIPTION_ROUTES[0], this.now());
    this.hint.set('Marcado como lançado.');
    this.launched()();
  }

  /** Confirma: a prescrição passa a ser a vigente. Falha ou offline mantém o formulário e o que foi digitado. */
  protected async save(): Promise<void> {
    this.touched.set(true);
    if (this.busy()) {
      return;
    }
    if (!this.online()) {
      this.hint.set(PRESCRIPTION_OFFLINE_HINT);

      return;
    }
    const route = DEFAULT_PRESCRIPTION_ROUTES[0];
    const conduct = this.conduct();

    if (conduct !== null && conductNeedsReason(conduct) && this.conductReason().trim() === '') {
      this.hint.set(CONDUCT_REASON_HINT);

      return;
    }
    const startIso = conduct === 'not-started' ? isoOfBrDate(this.startDate()) : '';

    if (startIso === null) {
      this.hint.set(CONDUCT_DATE_HINT);

      return;
    }
    const prescription = toPrescription(this.draft(), {
      at: this.now().toISOString(),
      author: this.professional.read().name,
      route,
    });

    // Só a conduta (ex.: "Manter") não muda a prescrição: grava a conduta e fecha.
    if (prescription === null && conduct === null) {
      return;
    }
    this.busy.set(true);
    try {
      if (prescription !== null) {
        // Substitui só a prescrição desta via; as demais vias ativas seguem como estavam.
        const others = (await this.prescriptions.load(this.patientId())).filter(p => p.route !== route);

        await this.prescriptions.save({ patientId: this.patientId(), prescriptions: [...others, prescription] });
      }
      if (conduct !== null) {
        await this.layout.addEntry(this.patientId(), conductRecordId(route), {
          day: this.now().toISOString().slice(0, 10),
          fields: {
            action: conduct,
            ...(this.conductReason().trim() === '' ? {} : { reason: this.conductReason().trim() }),
            ...(startIso === '' ? {} : { startDate: startIso }),
          },
          note: null,
          time: this.now().toISOString().slice(11, 16),
        });
      }
      // Fila de lançar: nunca segura o fechamento do painel.
      void this.queueLaunch(route, prescription !== null, conduct);
      this.saved()();
      this.assistant.closePanel();
    } catch {
      this.hint.set(PRESCRIPTION_SAVE_FAILED_HINT);
    } finally {
      this.busy.set(false);
    }
  }

  /** Conduta ou prescrição nova entra na fila de lançar no sistema do hospital (o gestor pode dispensar o "manter"). */
  private async queueLaunch(route: string, changedPrescription: boolean, conduct: ConductAction | null): Promise<void> {
    if (
      !changedPrescription &&
      conduct === 'keep' &&
      (await this.params.forHospital(this.hospitalId())).keptNoLaunch === 1
    ) {
      return;
    }
    await this.launch.markToLaunch(this.patientId(), route, this.now());
  }

  private patch(change: Partial<PrescriptionDraft>): void {
    this.draft.update(d => ({ ...d, ...change }));
    this.hint.set(null);
  }

  private async load(patientId: string, hospitalId: number): Promise<void> {
    try {
      const [catalog, targets] = await Promise.all([
        this.catalog.listStandardizedForPatient(patientId, hospitalId),
        this.targetsReader.current(patientId),
      ]);

      // A prescrição é por volume (mL): pós e módulos medidos em gramas dariam um aporte errado.
      this.formulas.set(catalog.filter(f => f.standardized && f.unit !== 'g'));
      this.targets.set(targets);
      await this.loadBaseline(patientId, targets);
    } catch {
      this.hint.set(PRESCRIPTION_LOAD_FAILED_HINT);
    }
  }

  /** Efeito ao vivo: percentuais da prescrição vigente e a última conduta registrada da via. */
  private async loadBaseline(patientId: string, targets: IntakeTargets | null): Promise<void> {
    const route = DEFAULT_PRESCRIPTION_ROUTES[0];
    const current = (await this.prescriptions.load(patientId)).find(p => p.route === route);

    if (current !== undefined && targets !== null) {
      const intake = evaluatePrescription(
        {
          formula: {
            id: current.formulaId,
            kcalPerMl: current.kcalPerMl,
            name: current.formulaName,
            proteinPerMl: current.proteinPerMl,
          },
          modality: current.modality,
          nursingNotes: '',
          pauseTimes: current.pauseTimes,
          startTime: current.startTime,
          volume: String(current.volumeMl),
        },
        targets,
      ).intake;

      this.baseline.set(intake === null ? null : { kcal: intake.kcalPercent, protein: intake.proteinPercent });
    }
    const entries = await this.layout.entries(patientId, conductRecordId(route));

    this.lastConduct.set(entries.length === 0 ? null : describeConduct(entries[0]));
  }
}
