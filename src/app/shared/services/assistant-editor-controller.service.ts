import { Injectable, type Signal, signal, untracked } from '@angular/core';

/** Ação do editor mostrada como chip acima do campo de mensagem (ex.: "Adicionar novo item", "Salvar"). */
export interface EditorAction {
  readonly id: string;
  readonly label: string;
  /** Ação principal do cadastro (ex.: "Salvar"): chip preenchido; as demais são o chip outline. */
  readonly primary?: boolean;
  /** Finalizar cadastro (chip verde com ✓, último da linha, na extrema direita), ex.: "Salvar paciente". */
  readonly finish?: boolean;
}

/** O que o rodapé do painel precisa saber do editor aberto. */
export interface ActiveAssistantEditor {
  readonly actions: Signal<readonly EditorAction[]>;
  readonly run: (id: string) => void;
  readonly placeholder: string;
  /** Recebe o texto do campo de mensagem; ausente = o editor ainda não aceita pedidos por mensagem. */
  /** Devolver `false` = não pode receber agora: o texto continua no campo. */
  readonly send?: (message: string) => unknown;
  /**
   * Rótulo do CTA que substitui os chips enquanto há texto no campo de mensagem (ex.: "Buscar fórmulas"): digitar em
   * qualquer entrada do painel troca os atalhos pelo CTA da ação (Thiago, 2026-11-29). Exige `send`.
   */
  readonly messageCta?: string;
}

export const EDITOR_ASSIST_UNAVAILABLE_HINT =
  'A alteração por mensagem ou áudio ainda não está disponível. Use os campos acima.';

/**
 * Ponte entre o editor (dentro do painel) e o rodapé do painel (chips de ação + campo de mensagem/áudio): dois pontos
 * diferentes da árvore do assistente. O editor se registra ao nascer e se remove ao ser destruído.
 */
@Injectable({ providedIn: 'root' })
export class AssistantEditorController {
  readonly active: Signal<ActiveAssistantEditor | null>;
  readonly hint: Signal<string | null>;

  private readonly activeSignal = signal<ActiveAssistantEditor | null>(null);
  private readonly hintSignal = signal<string | null>(null);
  /** Frase do chat à espera do editor, que só nasce depois do texto de abertura do painel. */
  private queued: string | null = null;

  constructor() {
    this.active = this.activeSignal.asReadonly();
    this.hint = this.hintSignal.asReadonly();
  }

  /** Registra o editor aberto e devolve a função que o remove (só se ainda for o atual). */
  attach(editor: ActiveAssistantEditor): () => void {
    this.activeSignal.set(editor);
    this.hintSignal.set(null);
    const queued = this.queued;

    if (queued !== null) {
      this.queued = null;
      // `attach` roda no efeito do editor: sem `untracked`, o que o envio lê faria o efeito registrar tudo de novo.
      untracked(() => this.message(queued));
    }

    return (): void => {
      if (this.activeSignal() === editor) {
        this.activeSignal.set(null);
        this.hintSignal.set(null);
      }
    };
  }

  /** Guarda a frase para o próximo editor que se registrar. */
  queue(message: string): void {
    this.queued = message;
  }

  discardQueued(): void {
    this.queued = null;
  }

  run(id: string): void {
    this.hintSignal.set(null);
    this.activeSignal()?.run(id);
  }

  /**
   * Mensagem ou áudio do rodapé. Texto vai para o editor que sabe recebê-lo (`send`) e devolve `true`; senão avisa que
   * a alteração por mensagem ainda não existe e deixa o preenchimento manual.
   */
  message(text = ''): boolean {
    const send = this.activeSignal()?.send;

    if (send && text.trim()) {
      this.hintSignal.set(null);

      return send(text.trim()) !== false;
    }
    this.hintSignal.set(EDITOR_ASSIST_UNAVAILABLE_HINT);

    return false;
  }
}
