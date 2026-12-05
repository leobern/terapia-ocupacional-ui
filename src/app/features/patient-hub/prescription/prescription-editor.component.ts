import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';

import { ButtonComponent } from '../../../shared/components/button/button.component';
import { FieldCardComponent } from '../../../shared/components/field-card/field-card.component';
import { AiAssistantService } from '../../../shared/services/ai-assistant.service';
import {
  AssistantEditorController,
  type EditorAction,
} from '../../../shared/services/assistant-editor-controller.service';
import { ConnectivityService } from '../../../shared/services/connectivity.service';
import { NOW, ProfessionalProfileReader } from '../../home/professional-profile';
import { FormulasApi } from '../../pharmacy/formulas-api';
import { NutritionTargetsReader } from '../plan/nutrition-targets-reader';
import { formatNumber } from '../plan/plan-targets';
import {
  AdministrationModality,
  continuousHours,
  DEFAULT_PRESCRIPTION_ROUTE,
  EMPTY_DRAFT,
  evaluatePrescription,
  InfusionRoute,
  IntakeTargets,
  isLegacyPrescription,
  MODALITY_OPTIONS,
  Prescription,
  PrescriptionDraft,
  PrescriptionFormula,
  routeTitle,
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
export const NO_LAST_PRESCRIPTION_HINT = 'Este paciente ainda não tem prescrição anterior.';

export const legacyOtherRouteHint = (route: string): string =>
  `A prescrição ${route} é anterior aos campos por modalidade. Salve a ${route} novamente antes desta.`;

const ROUTE_OPTIONS = (['NE', 'NP'] as const).map(id => ({ id, label: routeTitle(id) }));

/** Campos de texto do rascunho, editados direto pelo card. */
type TextField = Exclude<keyof PrescriptionDraft, 'formula' | 'modality' | 'route'>;

type CatalogFormula = PrescriptionFormula & { readonly category?: string };

const typed = (value: number | null | undefined): string => (value ?? '').toString().replace('.', ',');

/**
 * Prescrição no painel lateral conversacional (Thiago, 2026-11-25): via, fórmula, modalidade (Contínua já selecionada),
 * os campos da modalidade e orientações em cards de um por linha, com o volume diário e o aporte calculados. "Usar a
 * última prescrição" fica como atalho acima do campo de mensagem; a IA ainda não funciona.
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

  protected readonly online = inject(ConnectivityService).online;
  protected readonly modalityLabels = MODALITY_OPTIONS.map(o => o.label);
  protected readonly routeLabels = ROUTE_OPTIONS.map(o => o.label);
  protected readonly catalogFormulas = signal<readonly CatalogFormula[]>([]);
  protected readonly draft = signal<PrescriptionDraft>(EMPTY_DRAFT);
  /** A via parenteral só aceita fórmulas parenterais, e elas só entram na parenteral. */
  protected readonly formulas = computed(() =>
    this.catalogFormulas().filter(f => (f.category === 'parenteral') === (this.draft().route === 'NP')),
  );
  protected readonly formulaNames = computed(() => this.formulas().map(f => f.name));
  protected readonly routeLabel = computed(() => routeTitle(this.draft().route));
  protected readonly busy = signal(false);
  protected readonly hint = signal<string | null>(null);
  protected readonly touched = signal(false);
  protected readonly targets = signal<IntakeTargets | null>(null);
  protected readonly evaluation = computed(() => evaluatePrescription(this.draft(), this.targets()));
  protected readonly modalityLabel = computed(
    () => MODALITY_OPTIONS.find(o => o.id === this.draft().modality)?.label ?? '',
  );
  protected readonly modalityCaption = computed(() => {
    const { modality, route } = this.draft();

    if (modality === 'continuous') {
      return `Contínua: ${continuousHours(route)} h de infusão por dia.`;
    }

    return modality === 'cyclic'
      ? 'Cíclica: infusão concentrada em um período do dia.'
      : 'Intermitente: etapas em períodos definidos, com intervalos.';
  });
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
      volume: `${formatNumber(intake.volumeMl, 0, 1)} mL/dia`,
      kcal: `${formatNumber(intake.kcal)} kcal (${percent(intake.kcalPercent)})`,
      protein: `${formatNumber(intake.protein)} g de proteína (${percent(intake.proteinPercent)})`,
      rate: `${formatNumber(intake.rateMlPerHour, 0, 1)} mL/h em ${formatNumber(intake.hours, 0, 2)} h de infusão`,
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
  private loaded = false;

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
        { id: 'save', label: 'Salvar' },
      ]);

      onCleanup(
        this.editor.attach({
          actions,
          placeholder: 'Escreva a sua mensagem',
          run: (action): void => {
            if (action === 'last') {
              void this.useLast();
            } else {
              void this.save();
            }
          },
        }),
      );
    });
  }

  protected selectRoute(label: string): void {
    const route: InfusionRoute = ROUTE_OPTIONS.find(o => o.label === label)?.id ?? DEFAULT_PRESCRIPTION_ROUTE;

    if (route !== this.draft().route) {
      this.patch({ formula: null, route });
    }
  }

  protected selectFormula(name: string): void {
    this.patch({ formula: this.formulas().find(f => f.name === name) ?? null });
  }

  protected setModality(label: string): void {
    const modality: AdministrationModality = MODALITY_OPTIONS.find(o => o.label === label)?.id ?? 'continuous';

    this.patch({ modality });
  }

  protected set(field: TextField, value: string): void {
    this.patch({ [field]: value });
  }

  /** Preenche o formulário com a última prescrição da via, para ajustar só o que mudou. */
  protected async useLast(): Promise<void> {
    try {
      const route = this.draft().route;
      const last = (await this.prescriptions.load(this.patientId())).find(p => p.route === route);

      if (!last) {
        this.hint.set(NO_LAST_PRESCRIPTION_HINT);

        return;
      }
      this.draft.set(this.toDraft(last));
      this.hint.set(null);
    } catch {
      this.hint.set(PRESCRIPTION_LOAD_FAILED_HINT);
    }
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
    const prescription = toPrescription(this.draft(), {
      at: this.now().toISOString(),
      author: this.professional.read().name,
    });

    if (prescription === null) {
      return;
    }
    this.busy.set(true);
    try {
      // Substitui só a prescrição desta via; as demais vias ativas seguem como estavam.
      const others = (await this.prescriptions.load(this.patientId())).filter(p => p.route !== prescription.route);
      const legacy = others.find(isLegacyPrescription);

      // O servidor recalcula o volume de cada via: uma antiga, sem vazão, não pode ser reenviada.
      if (legacy) {
        this.hint.set(legacyOtherRouteHint(legacy.route));

        return;
      }

      await this.prescriptions.save({ patientId: this.patientId(), prescriptions: [...others, prescription] });
      this.saved()();
      this.assistant.closePanel();
    } catch {
      this.hint.set(PRESCRIPTION_SAVE_FAILED_HINT);
    } finally {
      this.busy.set(false);
    }
  }

  private toDraft(last: Prescription): PrescriptionDraft {
    return {
      endTime: last.endTime ?? '',
      formula: this.formulas().find(f => f.id === last.formulaId) ?? null,
      intervalHours: typed(last.intervalHours),
      modality: last.modality,
      nursingNotes: last.nursingNotes,
      rate: typed(last.rateMlPerHour),
      route: this.draft().route,
      stageCount: typed(last.stageCount),
      stageMinutes: typed(last.stageMinutes),
      stageVolume: typed(last.stageVolumeMl),
      startTime: last.startTime,
    };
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
      this.catalogFormulas.set(catalog.filter(f => f.standardized && f.unit !== 'g'));
      this.targets.set(targets);
    } catch {
      this.hint.set(PRESCRIPTION_LOAD_FAILED_HINT);
    }
  }
}
