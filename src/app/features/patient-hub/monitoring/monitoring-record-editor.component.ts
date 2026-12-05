import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';

import { FieldCardComponent } from '../../../shared/components/field-card/field-card.component';
import { AiAssistantService } from '../../../shared/services/ai-assistant.service';
import {
  AssistantEditorController,
  type EditorAction,
} from '../../../shared/services/assistant-editor-controller.service';
import { ConnectivityService } from '../../../shared/services/connectivity.service';
import { NOW, ProfessionalProfileReader } from '../../home/professional-profile';
import { ClinicalAssessmentSource } from '../clinical-assessment/clinical-assessment-source';
import {
  customParameterId,
  INVALID_VALUE_HINT,
  NewParameterEntry,
  NOTHING_TO_SAVE_HINT,
  parseParameterValue,
} from '../daily-record/daily-record.models';
import { DailyRecordWriter } from '../daily-record/daily-record-writer';
import { NewSignalRecord, SignalDefinition, signalsForRoute, SignalType } from './monitoring.models';
import { MonitoringSource } from './monitoring-source';

export const MONITORING_OFFLINE_HINT = 'Sem conexão: salvar fica indisponível. Os valores digitados serão mantidos.';
export const MONITORING_SAVE_FAILED_HINT = 'Não foi possível salvar. Os valores foram mantidos; tente novamente.';
export const EXAM_NAME_REQUIRED_HINT = 'Informe o nome do exame para salvar.';

type Group = 'values' | 'inspection' | 'event' | 'exam';

const GROUPS: readonly { readonly id: Group; readonly label: string; readonly types: readonly SignalType[] }[] = [
  { id: 'values', label: 'Volumes e episódios', types: ['volume', 'episode', 'measure'] },
  { id: 'inspection', label: 'Inspeção', types: ['inspection'] },
  { id: 'event', label: 'Intercorrências', types: ['event'] },
  { id: 'exam', label: 'Exame laboratorial', types: [] },
];

/** Cadastro de parâmetros, intercorrências e exames no painel lateral: os atalhos abrem os campos de cada grupo. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FieldCardComponent],
  selector: 'app-monitoring-record-editor',
  styleUrl: './monitoring-editor.scss',
  templateUrl: './monitoring-record-editor.component.html',
})
export class MonitoringRecordEditorComponent {
  readonly patientId = input.required<string>();
  readonly saved = input<() => void>(() => undefined);

  protected readonly values = signal<Readonly<Record<string, string>>>({});
  protected readonly errors = signal<Readonly<Record<string, string>>>({});
  protected readonly hint = signal<string | null>(null);
  /** Grupos na ordem em que foram abertos. Inspeção só existe se a via do paciente tiver itens. */
  protected readonly sections = computed(() =>
    this.open().map(id => ({
      id,
      signals: this.signalsOf(id),
    })),
  );

  private readonly open = signal<readonly Group[]>([]);
  private readonly route = signal('');
  private readonly busy = signal(false);
  private readonly dirty = computed(() => Object.values(this.values()).some(v => v.trim() !== ''));
  private readonly source = inject(MonitoringSource);
  private readonly writer = inject(DailyRecordWriter);
  private readonly clinical = inject(ClinicalAssessmentSource);
  private readonly assistant = inject(AiAssistantService);
  private readonly editor = inject(AssistantEditorController);
  private readonly connectivity = inject(ConnectivityService);
  private readonly professional = inject(ProfessionalProfileReader);
  private readonly now = inject(NOW);

  constructor() {
    effect(() => {
      void this.loadRoute(this.patientId());
    });
    effect(onCleanup => {
      const actions = computed<readonly EditorAction[]>(() => [
        ...GROUPS.filter(g => !this.open().includes(g.id) && (g.id === 'exam' || this.signalsOf(g.id).length > 0)),
        ...(this.dirty() ? [{ id: 'save', label: 'Salvar' }] : []),
      ]);

      onCleanup(
        this.editor.attach({
          actions,
          placeholder: 'Escreva a sua mensagem',
          run: (action): void => {
            if (action === 'save') {
              void this.save();
            } else {
              this.open.update(list => [...list, action as Group]);
            }
          },
        }),
      );
    });
  }

  protected valueOf(id: string): string {
    return this.values()[id] ?? '';
  }

  protected edit(id: string, value: string): void {
    this.values.update(v => ({ ...v, [id]: value }));
    this.errors.update(e => ({ ...e, [id]: '' }));
    this.hint.set(null);
  }

  protected async save(): Promise<void> {
    if (this.busy()) {
      return;
    }
    const meta = { at: this.now().toISOString(), author: this.professional.read().name };
    const records: NewSignalRecord[] = [];
    const entries: NewParameterEntry[] = [];
    const errors: Record<string, string> = {};

    for (const definition of signalsForRoute(this.route())) {
      this.collect(definition, meta, records, entries, errors);
    }
    this.collectExam(meta, entries, errors);
    this.errors.set(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }
    if (records.length === 0 && entries.length === 0) {
      this.hint.set(NOTHING_TO_SAVE_HINT);

      return;
    }
    if (!this.connectivity.online()) {
      this.hint.set(MONITORING_OFFLINE_HINT);

      return;
    }
    this.busy.set(true);
    try {
      if (entries.length > 0) {
        await this.writer.record(this.patientId(), entries);
      }
      if (records.length > 0) {
        await this.source.record(this.patientId(), records);
      }
      this.saved()();
      this.assistant.closePanel();
    } catch {
      this.hint.set(MONITORING_SAVE_FAILED_HINT);
    } finally {
      this.busy.set(false);
    }
  }

  private signalsOf(group: Group): readonly SignalDefinition[] {
    const types = GROUPS.find(g => g.id === group)?.types ?? [];

    return signalsForRoute(this.route()).filter(s => types.includes(s.type));
  }

  private collect(
    definition: SignalDefinition,
    meta: { readonly at: string; readonly author: string },
    records: NewSignalRecord[],
    entries: NewParameterEntry[],
    errors: Record<string, string>,
  ): void {
    const text = this.valueOf(definition.id).trim();

    if (text === '') {
      return;
    }
    if (definition.type === 'inspection') {
      records.push({ ...meta, option: text, signalId: definition.id });

      return;
    }
    if (definition.type === 'event') {
      records.push({ ...meta, note: text, signalId: definition.id });

      return;
    }
    const value = parseParameterValue(text);

    if (value === null) {
      errors[definition.id] = INVALID_VALUE_HINT;
    } else if (definition.daily === true) {
      entries.push({ ...meta, parameterId: definition.id, value });
    } else {
      records.push({ ...meta, signalId: definition.id, value });
    }
  }

  private collectExam(
    meta: { readonly at: string; readonly author: string },
    entries: NewParameterEntry[],
    errors: Record<string, string>,
  ): void {
    const text = this.valueOf('exam-value').trim();

    if (text === '') {
      return;
    }
    const name = this.valueOf('exam-name').trim();
    const value = parseParameterValue(text);

    if (name === '') {
      errors['exam-name'] = EXAM_NAME_REQUIRED_HINT;
    } else if (value === null) {
      errors['exam-value'] = INVALID_VALUE_HINT;
    } else {
      entries.push({
        ...meta,
        parameterId: customParameterId(name),
        parameterLabel: name,
        unit: this.valueOf('exam-unit').trim(),
        value,
      });
    }
  }

  private async loadRoute(patientId: string): Promise<void> {
    try {
      this.route.set((await this.clinical.load(patientId)).tnType);
    } catch {
      // sem a via, o cadastro oferece todos os sinais
    }
  }
}
