import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';

import { DropdownSelectComponent } from '../../../shared/components/dropdown-select/dropdown-select.component';
import { IconButtonComponent } from '../../../shared/components/icon-button/icon-button.component';
import {
  AssistantEditorController,
  type EditorAction,
} from '../../../shared/services/assistant-editor-controller.service';
import { MeasureChartComponent, type MeasurePoint } from '../charts/measure-chart.component';
import { type DynamicRecord } from './dynamic-layout.models';
import { DynamicLayoutSource } from './dynamic-layout-source';
import {
  type EntryField,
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

  private readonly source = inject(DynamicLayoutSource);
  private readonly editor = inject(AssistantEditorController);
  private readonly actions = computed<readonly EditorAction[]>(() =>
    this.canSave() ? [{ finish: true, id: 'save', label: 'Registrar' }] : [],
  );

  constructor() {
    effect(() => {
      void this.load(this.patientId(), this.record().id);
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
