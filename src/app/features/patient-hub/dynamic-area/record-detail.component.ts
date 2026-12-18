import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';

import { ClinicalParamsService } from '../../../shared/clinical-rules/clinical-params.service';
import { DEFAULT_CLINICAL_PARAMS, lowReceived } from '../../../shared/clinical-rules/clinical-rules';
import { DropdownSelectComponent } from '../../../shared/components/dropdown-select/dropdown-select.component';
import { IconButtonComponent } from '../../../shared/components/icon-button/icon-button.component';
import {
  AssistantEditorController,
  type EditorAction,
} from '../../../shared/services/assistant-editor-controller.service';
import { MeasureChartComponent, type MeasurePoint } from '../charts/measure-chart.component';
import { PrescriptionSource } from '../prescription/prescription-source';
import { type DynamicRecord } from './dynamic-layout.models';
import { DynamicLayoutSource } from './dynamic-layout-source';
import {
  deviceSummary,
  type EntryField,
  entryNumber,
  type EntrySchema,
  entrySchemaOf,
  entrySeries,
  lastEntries,
  type RecordEntry,
} from './record-entries.models';

/** Registros mostrados por padrão (os 7 últimos, não 7 dias); a internação toda vem sob pedido (RN-011). */
const RECENT = 7;

interface ChartView {
  readonly title: string;
  readonly series: readonly MeasurePoint[];
}

/**
 * Detalhe de um card com entradas (glicemia, hábito intestinal, débitos, exames, handgrip...) no painel lateral: gráfico
 * só com série de 2 ou mais dias, os 7 últimos registros (quem, hora e observação) e o formulário para registrar uma nova
 * entrada. Qualquer profissional registra a qualquer hora; salvar é o chip verde, que só aparece com o dado informado.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DropdownSelectComponent, IconButtonComponent, MeasureChartComponent],
  selector: 'app-record-detail',
  styleUrl: './record-detail.component.scss',
  templateUrl: './record-detail.component.html',
})
export class RecordDetailComponent {
  readonly patientId = input.required<string>();
  readonly record = input.required<DynamicRecord>();
  /** AAAA-MM-DD do dia mostrado na tela; a entrada nasce nele. */
  readonly day = input.required<string>();
  readonly readOnly = input(false);
  /** Hospital do paciente, para os parâmetros do gestor; ausente = padrão. */
  readonly hospitalId = input<number | null>(null);
  readonly saved = input<() => void>(() => undefined);

  protected readonly entries = signal<readonly RecordEntry[]>([]);
  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);
  protected readonly showAll = signal(false);
  protected readonly values = signal<Readonly<Record<string, string>>>({});
  protected readonly time = signal('');
  protected readonly note = signal('');
  protected readonly schema = computed<EntrySchema | null>(() => entrySchemaOf(this.record().typeId));
  protected readonly visible = computed(() =>
    this.showAll() ? lastEntries(this.entries(), this.entries().length) : lastEntries(this.entries(), RECENT),
  );
  protected readonly hiddenCount = computed(() => Math.max(0, this.entries().length - RECENT));
  /** Um gráfico por linha (e por lado, quando o tipo separa); só com 2 ou mais dias. */
  protected readonly charts = computed<readonly ChartView[]>(() => {
    const schema = this.schema();

    if (schema === null) {
      return [];
    }
    const sides = schema.sideField === undefined ? [null] : ['Direito', 'Esquerdo'];

    return schema.lines.flatMap(line =>
      sides.flatMap(side => {
        const series = entrySeries(this.entries(), line.key, side, schema.sideField);

        return series.length < 2
          ? []
          : [{ series, title: [line.label, side].filter(part => part !== null).join(' · ') }];
      }),
    );
  });
  /** Há dado novo para registrar: o primeiro campo obrigatório preenchido libera o salvar. */
  protected readonly canSave = computed(() => {
    const schema = this.schema();

    if (schema === null || this.readOnly()) {
      return false;
    }
    // Esquema só de seleções (tolerância, dispositivo): as opções padrão já são um registro válido.
    if (schema.fields.every(f => f.kind === 'select')) {
      return true;
    }

    return (
      schema.fields.filter(f => f.required === true && f.kind === 'number').every(f => this.has(f)) &&
      schema.fields.some(f => f.kind === 'number' && this.has(f))
    );
  });

  /** Previsto do dia (mL) pela prescrição ativa de NE e NP; `null` = sem prescrição ou sem leitura. */
  protected readonly expectedMl = signal<number | null>(null);
  protected readonly lowThreshold = signal(DEFAULT_CLINICAL_PARAMS.lowReceivedPct);
  /** Recebido do dia mostrado × previsto; só no card "Recebido". Abaixo do corte é destacado. */
  protected readonly receivedSummary = computed(() => {
    const expected = this.expectedMl();

    if (this.record().typeId !== 'received' || expected === null || expected <= 0) {
      return null;
    }
    const day = this.day();
    const received = this.entries()
      .filter(e => e.day === day)
      .reduce((sum, e) => sum + (entryNumber(e, 'value') ?? 0), 0);
    const percent = Math.round((received / expected) * 100);

    return {
      low:
        received > 0 && lowReceived('NE', percent, { ...DEFAULT_CLINICAL_PARAMS, lowReceivedPct: this.lowThreshold() }),
      text: `Recebido ${received} de ${expected} mL previstos (${percent}%)`,
    };
  });

  private readonly source = inject(DynamicLayoutSource);
  private readonly prescriptions = inject(PrescriptionSource, { optional: true });
  private readonly params = inject(ClinicalParamsService);
  private readonly editor = inject(AssistantEditorController);
  private readonly actions = computed<readonly EditorAction[]>(() =>
    this.canSave() ? [{ finish: true, id: 'save', label: this.schema()?.actionLabel ?? 'Registrar' }] : [],
  );

  constructor() {
    effect(() => {
      void this.load(this.patientId(), this.record().id);
    });
    effect(() => {
      if (this.record().typeId === 'received') {
        void this.loadExpected(this.patientId(), this.hospitalId());
      }
    });
    effect(onCleanup => {
      onCleanup(
        this.editor.attach({
          actions: this.actions,
          placeholder: 'Escreva a sua mensagem',
          run: (action): void => {
            if (action === 'save') {
              void this.save();
            }
          },
        }),
      );
    });
  }

  protected value(field: EntryField): string {
    return this.values()[field.key] ?? (field.kind === 'select' ? (field.options?.[0] ?? '') : '');
  }

  protected setValue(field: EntryField, text: string): void {
    this.values.update(v => ({ ...v, [field.key]: text }));
  }

  protected onNumber(field: EntryField, event: Event): void {
    this.setValue(field, (event.target as HTMLInputElement).value);
  }

  protected onText(target: 'note' | 'time', event: Event): void {
    this[target].set((event.target as HTMLInputElement).value);
  }

  /** "70 / 180 mg/dL", "Direito · 32 kgf": os campos preenchidos da entrada, na ordem do esquema. */
  protected summary(entry: RecordEntry): string {
    if (this.record().typeId === 'device') {
      return deviceSummary(entry, this.schema()?.fields ?? []);
    }
    const parts: string[] = [];

    for (const field of this.schema()?.fields ?? []) {
      const text = entry.fields[field.key] ?? '';

      if (text !== '') {
        const unit = field.kind === 'number' && field.unit !== undefined ? ' ' + field.unit : '';

        parts.push(text + unit);
      }
    }

    return parts.join(' · ');
  }

  protected dayLabel(entry: RecordEntry): string {
    const date = `${entry.day.slice(8, 10)}/${entry.day.slice(5, 7)}`;

    return entry.time === null ? date : `${date} ${entry.time}`;
  }

  protected async remove(entry: RecordEntry): Promise<void> {
    await this.source.removeEntry(this.patientId(), this.record().id, entry.id);
    await this.load(this.patientId(), this.record().id);
  }

  private has(field: EntryField): boolean {
    return (this.values()[field.key] ?? '').trim() !== '';
  }

  /** Previsto pela prescrição ativa de NE e NP (soma dos volumes) e o corte de "recebido baixo" do hospital. */
  private async loadExpected(patientId: string, hospitalId: number | null): Promise<void> {
    try {
      const active = (await this.prescriptions?.load(patientId)) ?? [];
      const total = active.filter(p => p.route === 'NE' || p.route === 'NP').reduce((sum, p) => sum + p.volumeMl, 0);

      this.expectedMl.set(total > 0 ? total : null);
      if (hospitalId !== null) {
        this.lowThreshold.set((await this.params.forHospital(hospitalId)).lowReceivedPct);
      }
    } catch {
      this.expectedMl.set(null);
    }
  }

  private async load(patientId: string, recordId: string): Promise<void> {
    try {
      this.entries.set(await this.source.entries(patientId, recordId));
      this.failed.set(false);
    } catch {
      this.failed.set(true);
    } finally {
      this.loaded.set(true);
    }
  }

  private async save(): Promise<void> {
    const schema = this.schema();

    if (schema === null || !this.canSave()) {
      return;
    }
    const fields = Object.fromEntries(
      schema.fields.map(f => [f.key, this.value(f).trim()] as const).filter(([, v]) => v !== ''),
    );

    try {
      await this.source.addEntry(this.patientId(), this.record().id, {
        day: this.day(),
        fields,
        note: this.note().trim() === '' ? null : this.note().trim(),
        time: this.time().trim() === '' ? null : this.time().trim(),
      });
      this.values.set({});
      this.time.set('');
      this.note.set('');
      await this.load(this.patientId(), this.record().id);
      this.saved()();
    } catch {
      this.failed.set(true);
    }
  }
}
