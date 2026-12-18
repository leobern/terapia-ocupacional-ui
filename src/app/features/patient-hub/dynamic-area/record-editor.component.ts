import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';

import { ButtonComponent } from '../../../shared/components/button/button.component';
import {
  type EditableRange,
  StatusRangesEditorComponent,
} from '../../../shared/components/status-ranges-editor/status-ranges-editor.component';
import {
  AssistantEditorController,
  type EditorAction,
} from '../../../shared/services/assistant-editor-controller.service';
import { parseClinicalValue, type StatusRange } from '../clinical-assessment/clinical-assessment.models';
import { type DynamicLayout } from './dynamic-layout.models';
import { addRecord, summarizeChange } from './dynamic-layout.ops';
import { DynamicLayoutSource } from './dynamic-layout-source';
import { availableTypes, freeRecord, matchType, recordFromType, type RecordType } from './record-types';

/**
 * Cadastro do registro no painel lateral (padrão conversacional, sem IA por ora): ou escolhe um tipo pré-pronto, ou cria
 * do zero (título, unidade e valor), ou, com `recordId`, informa o valor do dia de um registro que já está na tela.
 * Nada é obrigatório além do necessário para existir (um título, ou um tipo escolhido).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonComponent, StatusRangesEditorComponent],
  selector: 'app-record-editor',
  styleUrl: './record-editor.component.scss',
  templateUrl: './record-editor.component.html',
})
export class RecordEditorComponent {
  readonly patientId = input.required<string>();
  /** Grupo que recebe o registro novo (modo cadastro). */
  readonly groupId = input<string | null>(null);
  /** Registro cujo valor do dia é informado (modo valor). */
  readonly recordId = input<string | null>(null);
  readonly day = input.required<string>();
  readonly saved = input<() => void>(() => undefined);

  protected readonly typeId = signal<string | null>(null);
  protected readonly title = signal('');
  protected readonly unit = signal('');
  protected readonly value = signal('');
  /** Faixas de status do card livre (opcionais: sem faixa o card guarda só nome e valor). */
  protected readonly ranges = signal<readonly EditableRange[]>([]);
  protected readonly failed = signal(false);
  protected readonly types = signal<readonly RecordType[]>([]);
  protected readonly heading = signal('');
  protected readonly mode = computed(() => (this.recordId() === null ? 'add' : 'value'));
  /** Tipo do catálogo reconhecido pelo título digitado e ainda não escolhido (RN-010). */
  protected readonly suggestion = computed<RecordType | null>(() => {
    const title = this.title().trim();

    if (this.mode() !== 'add' || this.typeId() !== null || this.declinedFor() === title) {
      return null;
    }

    return matchType(title, this.types());
  });
  protected readonly canSave = computed(() =>
    this.mode() === 'value' ? this.value().trim() !== '' : this.typeId() !== null || this.title().trim() !== '',
  );

  /** O usuário recusou a sugestão do tipo para o título digitado (volta a valer quando o título muda). */
  private readonly declinedFor = signal<string | null>(null);
  private readonly source = inject(DynamicLayoutSource);
  private readonly editor = inject(AssistantEditorController);
  private readonly actions = computed<readonly EditorAction[]>(() => {
    const suggested = this.suggestion();

    if (suggested !== null) {
      // Um único CTA primário por etapa: aceitar e recusar vivem dentro do card; fora dele só cancelar.
      return [{ id: 'cancel', label: 'Cancelar' }];
    }

    return this.canSave()
      ? [{ finish: true, id: 'save', label: this.mode() === 'value' ? 'Salvar valor' : 'Salvar registro' }]
      : [];
  });

  constructor() {
    effect(() => {
      const id = this.patientId();

      void this.source.load(id).then(layout => this.fill(layout));
    });
    effect(onCleanup => {
      onCleanup(
        this.editor.attach({
          actions: this.actions,
          placeholder: 'Escreva a sua mensagem',
          run: (action): void => {
            if (action === 'save') {
              void this.save();
            } else if (action === 'cancel') {
              this.saved()();
            }
          },
        }),
      );
    });
  }

  /** Confirma a sugestão: o card nasce do catálogo (unidade, faixas e detalhe prontos); o título digitado deixa de valer. */
  protected accept(): void {
    const suggested = this.suggestion();

    if (suggested !== null) {
      this.typeId.set(suggested.id);
      this.title.set('');
    }
  }

  /** Recusa a sugestão: o card some e aparecem os campos do card livre (e o salvar). */
  protected decline(): void {
    this.declinedFor.set(this.title().trim());
  }

  protected pick(type: RecordType): void {
    this.typeId.set(this.typeId() === type.id ? null : type.id);
  }

  protected onInput(field: 'title' | 'unit' | 'value', event: Event): void {
    const text = (event.target as HTMLInputElement).value;

    this[field].set(text);
  }

  private fill(layout: DynamicLayout): void {
    const records = layout.groups.flatMap(g => g.records);
    const record = records.find(r => r.id === this.recordId());

    this.types.set(availableTypes(records.map(r => r.typeId)));
    this.heading.set(record?.title ?? '');
    this.unit.set(record?.unit ?? '');
  }

  private async save(): Promise<void> {
    if (!this.canSave()) {
      return;
    }
    this.failed.set(false);
    try {
      const layout = await this.source.load(this.patientId());

      const recordId = this.recordId();

      if (recordId !== null) {
        await this.source.saveValue(this.patientId(), recordId, this.day(), this.value());
      } else {
        const id = `r-${Date.now().toString(36)}`;
        const type = this.types().find(t => t.id === this.typeId());
        const record =
          type === undefined
            ? freeRecord(id, { ranges: this.toRanges(), title: this.title(), unit: this.unit() })
            : recordFromType(type, id);
        const groups = addRecord(layout.groups, this.groupId() ?? '', record);

        await this.source.save(
          this.patientId(),
          groups,
          layout.columns,
          layout.version,
          summarizeChange(layout.groups, groups),
        );

        if (this.value().trim() !== '') {
          await this.source.saveValue(this.patientId(), record.id, this.day(), this.value());
        }
      }
      this.saved()();
    } catch {
      this.failed.set(true);
    }
  }

  /** Só entram as faixas com nome e os dois limites numéricos; o resto é descartado. */
  private toRanges(): readonly StatusRange[] {
    return this.ranges().flatMap(r => {
      const from = parseClinicalValue(r.from);
      const to = parseClinicalValue(r.to);

      return from === null || to === null || r.label.trim() === ''
        ? []
        : [{ from, label: r.label.trim(), to, tone: r.tone }];
    });
  }
}
