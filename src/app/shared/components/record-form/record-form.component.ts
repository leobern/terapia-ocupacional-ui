import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';

import { AiAssistantService } from '../../services/ai-assistant.service';
import { AssistantEditorController, type EditorAction } from '../../services/assistant-editor-controller.service';
import { FieldCardComponent } from '../field-card/field-card.component';

export type RecordFieldKind = 'area' | 'multi' | 'select' | 'text';

export interface RecordFieldOption {
  readonly value: string;
  readonly label: string;
}

/** Um campo do cadastro. Nenhum campo é obrigatório: basta um para salvar (Thiago, 2026-12-07). */
export interface RecordField {
  readonly id: string;
  readonly label: string;
  readonly kind: RecordFieldKind;
  readonly placeholder?: string;
  /** Metade da linha: dois campos `half` seguidos ficam lado a lado. */
  readonly half?: boolean;
  /** `select` (uma opção) e `multi` (várias opções). */
  readonly options?: readonly RecordFieldOption[];
}

/** Falha de envio com a mensagem a mostrar no formulário (as respostas ficam). */
export class RecordFormError extends Error {}

export const RECORD_FORM_EMPTY_HINT = 'Informe ao menos um dado para salvar.';
export const RECORD_FORM_FAILED_HINT = 'Não foi possível salvar. Os dados foram mantidos; tente novamente.';

/**
 * Cadastro em formulário, com todos os campos à vista (Thiago, 2026-12-07): campo aberto para texto, seleção para uma
 * opção e seleção múltipla para várias. Nada é obrigatório; o atalho verde de salvar fica sempre ao alcance e só pede
 * ao menos um dado. Os valores de seleção múltipla vão separados por vírgula.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FieldCardComponent],
  selector: 'app-record-form',
  styleUrl: './record-form.component.scss',
  templateUrl: './record-form.component.html',
})
export class RecordFormComponent {
  /** Lista de campos; uma função permite opções carregadas depois (ex.: médicos). */
  readonly fields = input.required<readonly RecordField[] | (() => readonly RecordField[])>();
  /** Valores iniciais por id de campo (edição). */
  readonly initial = input<Readonly<Record<string, string>>>({});
  readonly submitLabel = input.required<string>();
  /** Grava; lançar `RecordFormError` mostra a mensagem e mantém o formulário aberto. */
  readonly submit = input.required<(values: Readonly<Record<string, string>>) => Promise<void> | void>();

  protected readonly fieldList = computed(() => {
    const fields = this.fields();

    return typeof fields === 'function' ? fields() : fields;
  });
  protected readonly values = signal<Readonly<Record<string, string>>>({});
  protected readonly hint = signal<string | null>(null);
  protected readonly busy = signal(false);
  /** Algum campo foi inserido ou editado em relação ao que o formulário abriu (Thiago, 2026-12-07). */
  private readonly changed = computed(() => {
    const initial = this.initial();

    return Object.entries(this.values()).some(([id, value]) => value.trim() !== (initial[id] ?? '').trim());
  });

  private readonly editor = inject(AssistantEditorController);
  private readonly assistant = inject(AiAssistantService);
  private seeded = false;

  constructor() {
    effect(() => {
      const initial = this.initial();

      if (!this.seeded) {
        this.seeded = true;
        this.values.set({ ...initial });
      }
    });
    effect(onCleanup => {
      const label = this.submitLabel();
      // O atalho de salvar nunca vem pronto: só aparece depois que um campo é inserido ou editado.
      const actions = computed<readonly EditorAction[]>(() =>
        this.changed() ? [{ finish: true, id: 'save', label }] : [],
      );

      onCleanup(
        this.editor.attach({
          actions,
          placeholder: 'Escreva a sua mensagem',
          run: (): void => void this.save(),
        }),
      );
    });
  }

  protected value(field: RecordField): string {
    return this.values()[field.id] ?? '';
  }

  /** Texto mostrado no campo de seleção: o rótulo da opção escolhida. */
  protected selectedLabel(field: RecordField): string {
    return field.options?.find(o => o.value === this.value(field))?.label ?? '';
  }

  protected labels(field: RecordField): readonly string[] {
    return (field.options ?? []).map(o => o.label);
  }

  protected set(field: RecordField, value: string): void {
    this.hint.set(null);
    this.values.update(values => ({ ...values, [field.id]: value }));
  }

  protected pick(field: RecordField, label: string): void {
    this.set(field, field.options?.find(o => o.label === label)?.value ?? '');
  }

  protected isChecked(field: RecordField, option: RecordFieldOption): boolean {
    return this.value(field).split(',').includes(option.value);
  }

  protected toggle(field: RecordField, option: RecordFieldOption): void {
    const current = this.value(field).split(',').filter(Boolean);
    const next = current.includes(option.value) ? current.filter(v => v !== option.value) : [...current, option.value];

    this.set(field, next.join(','));
  }

  protected async save(): Promise<void> {
    if (this.busy()) {
      return;
    }
    const filled = Object.fromEntries(
      Object.entries(this.values())
        .map(([id, value]) => [id, value.trim()] as const)
        .filter(([, value]) => value !== ''),
    );

    if (Object.keys(filled).length === 0) {
      this.hint.set(RECORD_FORM_EMPTY_HINT);

      return;
    }
    this.busy.set(true);
    try {
      await this.submit()(filled);
      this.assistant.closePanel();
    } catch (error) {
      this.hint.set(error instanceof RecordFormError && error.message ? error.message : RECORD_FORM_FAILED_HINT);
    } finally {
      this.busy.set(false);
    }
  }
}
