import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal } from '@angular/core';

import { PhIconComponent } from '../../icons/ph-icon/ph-icon.component';
import { AiAssistantService } from '../../services/ai-assistant.service';
import { AssistantEditorController, type EditorAction } from '../../services/assistant-editor-controller.service';
import { FormAssistant, type FormAssistResult, type FormAssistWarning } from '../../services/form-assistant';
import { FieldCardComponent } from '../field-card/field-card.component';
import { TipComponent } from '../tip/tip.component';
import { proposalOf, warningText } from './record-form-assist';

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
  /** A mesma regra do salvamento: a mensagem de erro, ou `null`. Usada para apontar valor inválido vindo da IA. */
  readonly check?: (value: string) => string | null;
}

/** Falha de envio com a mensagem a mostrar no formulário (as respostas ficam). */
export class RecordFormError extends Error {}

export const RECORD_FORM_EMPTY_HINT = 'Informe ao menos um dado para salvar.';
export const RECORD_FORM_FAILED_HINT = 'Não foi possível salvar. Os dados foram mantidos; tente novamente.';
export const RECORD_FORM_ASSIST_BUSY = 'Entendendo…';
export const RECORD_FORM_ASSIST_FAILED =
  'Não consegui preencher agora. Os campos ficaram como estavam; preencha à mão.';
export const RECORD_FORM_ASSIST_NOTHING = 'Não encontrei dados novos para os campos.';
export const RECORD_FORM_AI_MARK = 'Preenchido pela IA';

function filledMessage(count: number): string {
  return count === 1
    ? '1 campo preenchido pela IA. Confira antes de salvar.'
    : `${count} campos preenchidos pela IA. Confira antes de salvar.`;
}

function suggestedMessage(count: number): string {
  return count === 1
    ? '1 campo já preenchido tem outro valor no texto: escolha no campo.'
    : `${count} campos já preenchidos têm outro valor no texto: escolha em cada um.`;
}

/**
 * Cadastro em formulário, com todos os campos à vista (Thiago, 2026-12-07): campo aberto para texto, seleção para uma
 * opção e seleção múltipla para várias. Nada é obrigatório; o atalho verde de salvar fica sempre ao alcance e só pede
 * ao menos um dado. Os valores de seleção múltipla vão separados por vírgula.
 *
 * Com `formId`, a mensagem do rodapé preenche os campos por IA (spec 002): o que veio da IA fica marcado até salvar,
 * um valor já preenchido só troca com aceite e nada é salvo sozinho.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FieldCardComponent, NgTemplateOutlet, PhIconComponent, TipComponent],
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
  /** Cadastro no backend do assistente; ausente = sem preenchimento por IA. */
  readonly formId = input<string>();

  protected readonly aiMark = RECORD_FORM_AI_MARK;
  protected readonly fieldList = computed(() => {
    const fields = this.fields();

    return typeof fields === 'function' ? fields() : fields;
  });
  protected readonly values = signal<Readonly<Record<string, string>>>({});
  protected readonly hint = signal<string | null>(null);
  protected readonly busy = signal(false);
  /** Campos cujo valor veio da IA. */
  protected readonly fromAi = signal<ReadonlySet<string>>(new Set());
  /** Valores da IA que esperam aceite, por campo. */
  protected readonly suggestions = signal<Readonly<Record<string, string>>>({});
  protected readonly assisting = signal(false);
  /** O texto enviado à IA fica à vista para conferência. */
  protected readonly sentText = signal('');
  protected readonly status = signal('');
  private readonly warnings = signal<readonly FormAssistWarning[]>([]);
  /** Algum campo foi inserido ou editado em relação ao que o formulário abriu (Thiago, 2026-12-07). */
  private readonly changed = computed(() => {
    const initial = this.initial();

    return Object.entries(this.values()).some(([id, value]) => value.trim() !== (initial[id] ?? '').trim());
  });

  private readonly editor = inject(AssistantEditorController);
  private readonly assistant = inject(AiAssistantService);
  private readonly formAssistant = inject(FormAssistant, { optional: true });
  /** Abortado quando o formulário fecha: a resposta que chegar depois é descartada. */
  private readonly closed = new AbortController();
  private seeded = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.closed.abort());
    effect(() => {
      const initial = this.initial();

      if (!this.seeded) {
        this.seeded = true;
        this.values.set({ ...initial });
      }
    });
    effect(() => {
      const formId = this.formId();

      if (formId) {
        this.formAssistant?.warmUp(formId);
      }
    });
    effect(onCleanup => {
      const label = this.submitLabel();
      const formId = this.formId();
      // O atalho de salvar nunca vem pronto: só aparece depois que um campo é inserido ou editado.
      const actions = computed<readonly EditorAction[]>(() =>
        this.changed() ? [{ finish: true, id: 'save', label }] : [],
      );

      onCleanup(
        this.editor.attach({
          actions,
          placeholder: formId ? 'Fale ou escreva os dados' : 'Escreva a sua mensagem',
          run: (): void => void this.save(),
          ...(formId && this.formAssistant ? { send: (text: string): boolean => this.fill(formId, text) } : {}),
        }),
      );
    });
  }

  protected value(field: RecordField): string {
    return this.values()[field.id] ?? '';
  }

  /** Erro do valor que veio da IA, pelas regras do salvamento. */
  protected errorOf(field: RecordField): string {
    return this.fromAi().has(field.id) ? (field.check?.(this.value(field)) ?? '') : '';
  }

  protected warningOf(field: RecordField): string {
    const warning = this.warnings().find(w => w.field === field.id);

    return warning ? warningText(warning.code) : '';
  }

  protected generalWarnings(): readonly string[] {
    return this.warnings()
      .filter(w => w.field === null)
      .map(w => warningText(w.code));
  }

  /** O valor sugerido como aparece na tela (o rótulo, numa seleção). */
  protected suggestionLabel(field: RecordField): string {
    const value = this.suggestions()[field.id] ?? '';

    return field.options?.find(o => o.value === value)?.label ?? value;
  }

  protected accept(field: RecordField): void {
    const value = this.suggestions()[field.id];

    this.set(field, value);
    this.fromAi.update(marked => new Set(marked).add(field.id));
  }

  protected dismiss(field: RecordField): void {
    this.suggestions.update(all => Object.fromEntries(Object.entries(all).filter(([id]) => id !== field.id)));
  }

  /** Texto mostrado no campo de seleção: o rótulo da opção escolhida. */
  protected selectedLabel(field: RecordField): string {
    return field.options?.find(o => o.value === this.value(field))?.label ?? '';
  }

  protected labels(field: RecordField): readonly string[] {
    return (field.options ?? []).map(o => o.label);
  }

  /** Edição do profissional: o campo deixa de ser da IA e a sugestão some. */
  protected set(field: RecordField, value: string): void {
    this.hint.set(null);
    this.values.update(values => ({ ...values, [field.id]: value }));
    this.fromAi.update(marked => new Set([...marked].filter(id => id !== field.id)));
    this.warnings.update(all => all.filter(w => w.field !== field.id));
    this.dismiss(field);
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

  /** Mensagem do rodapé. `false` = ainda entendendo a anterior: o texto continua no campo. */
  private fill(formId: string, text: string): boolean {
    if (this.assisting()) {
      return false;
    }
    this.assisting.set(true);
    this.sentText.set(text);
    this.status.set(RECORD_FORM_ASSIST_BUSY);
    this.warnings.set([]);
    void this.request(formId, text);

    return true;
  }

  private async request(formId: string, text: string): Promise<void> {
    let result: FormAssistResult | null = null;

    try {
      result = (await this.formAssistant?.fill(formId, text, this.closed.signal)) ?? null;
    } catch {
      // indisponível, lenta ou sem rede: o aviso abaixo e o preenchimento manual segue
    }
    if (this.closed.signal.aborted) {
      return;
    }
    this.assisting.set(false);
    if (result === null) {
      this.status.set(RECORD_FORM_ASSIST_FAILED);

      return;
    }
    this.apply(result);
  }

  private apply(result: FormAssistResult): void {
    const { applied, suggested } = proposalOf(this.fieldList(), this.values(), this.fromAi(), result.values);
    const filled = Object.keys(applied).length;
    const waiting = Object.keys(suggested).length;

    this.hint.set(null);
    this.values.update(values => ({ ...values, ...applied }));
    this.fromAi.update(marked => new Set([...marked, ...Object.keys(applied)]));
    this.suggestions.set(suggested);
    this.warnings.set(result.warnings);
    this.status.set(
      [filled > 0 ? filledMessage(filled) : '', waiting > 0 ? suggestedMessage(waiting) : '']
        .filter(Boolean)
        .join(' ') || RECORD_FORM_ASSIST_NOTHING,
    );
  }
}
