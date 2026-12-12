import { computed, inject, Injectable, type Signal, signal } from '@angular/core';

import { hasRegistrationData, recognizeAction, resolveAction } from './assistant-action-router';
import { AssistantConversationService } from './assistant-conversation.service';
import { AssistantEditorController } from './assistant-editor-controller.service';
import {
  ASSISTANT_QUERY_RESOLVERS,
  type AssistantAnswer,
  type AssistantQueryResolver,
  GENERIC_ERROR_MESSAGE,
  UNRECOGNIZED_ANSWER,
} from './assistant-query-resolver';
import { ConnectivityService } from './connectivity.service';
import { type ScreenAction, ScreenActionsService, type ScreenCommand } from './screen-actions.service';

/**
 * O que o painel do assistente está mostrando:
 * - `chat`: saudação e perguntas rápidas (botão da logo / "Como eu posso te ajudar?");
 * - `shortcuts`: "Atalhos" — as ações da tela atual (botão de ações da tela);
 * - `conversation`: cadastro conduzido por conversa, um dado por vez (ex.: paciente);
 * - `form`: formulário em cards de uma ação de cadastro (padrão de cadastro);
 * - `editor`: editor com componente próprio (ex.: Avaliação clínica);
 * - `unavailable`: ação listada que ainda não existe.
 */
/** Pergunta do botão central e o atalho que fica em primeiro lugar. */
export interface AssistantChoose {
  readonly firstActionId: string | null;
  readonly prompt: string;
}

export type AssistantView = 'chat' | 'shortcuts' | 'form' | 'editor' | 'conversation' | 'unavailable' | 'details';

/** Pergunta do profissional e o andamento da resposta (sem histórico entre aberturas do painel). */
export interface AssistantConversation {
  readonly question: string;
  readonly status: 'loading' | 'answered' | 'failed';
  readonly answer: AssistantAnswer | null;
}

export const OFFLINE_COMMAND_MESSAGE = 'Conexão necessária para enviar comandos à IA.';
export const COMMAND_SENT_MESSAGE = 'Comando enviado à IA.';
export const AI_UNAVAILABLE_MESSAGE = 'IA indisponível no momento.';
export const AUDIO_COMMAND_LABEL = 'Comando de áudio';
/** Tempo máximo à espera da camada de IA antes de tratar como indisponível. */
export const COMMAND_TIMEOUT_MS = 15000;

/**
 * Estado do assistente de IA — compartilhado entre o shell da aplicação (que monta
 * `app-drawer`/`app-bottom-sheet`, únicos, em `app.component.html`) e qualquer tela que
 * precise abrir o painel (ex.: botão de atalhos do cabeçalho da Home).
 *
 * Um serviço em vez de `@Output` porque não existe caminho de evento entre uma tela
 * roteada e `app.component` — o `<router-outlet>` não propaga eventos do componente filho
 * para o pai. Mesmo formato dos outros serviços de estado do app
 * (`ViewportBreakpointService`, `KeyboardFocusService`): `providedIn: 'root'`, sinal
 * privado + `Signal` público somente leitura.
 */
@Injectable({ providedIn: 'root' })
export class AiAssistantService {
  readonly isOpen: Signal<boolean>;
  /** O cadastro/ação aberto tem algo digitado e não enviado: trocar de tela ou fechar pede confirmação. */
  readonly contentDirty: Signal<boolean>;
  /** Quantas vezes o painel foi aberto (fechado → aberto): a saudação da tela se escreve de novo a cada abertura. */
  readonly openCount: Signal<number>;
  /** Abertura pelo botão central da barra: a pergunta "o que você gostaria de realizar?" e o atalho que vem primeiro. */
  readonly choose: Signal<AssistantChoose | null>;
  /**
   * A sidebar sistêmica de Atalhos está aberta: os botões que a abrem ficam desabilitados. O chat e os cadastros
   * conversacionais (formulário, editor, conversa, aviso) não contam: o botão segue ativo (Thiago, 2026-11-25).
   */
  readonly shortcutsOpen: Signal<boolean>;
  readonly view: Signal<AssistantView>;
  /** Ação cujo formulário (ou aviso) está aberto; `null` fora dessas visões. */
  readonly activeAction: Signal<ScreenAction | null>;

  /** Última pergunta enviada (chip ou campo de mensagem); ponto de integração com o motor de IA. */
  readonly lastQuestion: Signal<string | null>;

  /** Conversa atual: `null` até a primeira pergunta; limpa a cada fechamento do painel. */
  readonly conversation: Signal<AssistantConversation | null>;

  private readonly screenActions = inject(ScreenActionsService);
  private readonly connectivity = inject(ConnectivityService);
  private readonly flow = inject(AssistantConversationService);
  private readonly editor = inject(AssistantEditorController);
  private lastCommand: ScreenCommand | null = null;
  private readonly resolvers = inject(ASSISTANT_QUERY_RESOLVERS);
  private readonly conversationSignal = signal<AssistantConversation | null>(null);
  private requestId = 0;
  private readonly lastQuestionSignal = signal<string | null>(null);
  private readonly isOpenSignal = signal(false);
  private readonly contentDirtySignal = signal(false);
  private readonly openCountSignal = signal(0);
  private readonly chooseSignal = signal<AssistantChoose | null>(null);
  private readonly viewSignal = signal<AssistantView>('chat');
  private readonly activeActionSignal = signal<ScreenAction | null>(null);

  constructor() {
    this.contentDirty = this.contentDirtySignal.asReadonly();
    this.isOpen = this.isOpenSignal.asReadonly();
    this.openCount = this.openCountSignal.asReadonly();
    this.choose = this.chooseSignal.asReadonly();
    this.shortcutsOpen = computed(() => this.isOpenSignal() && this.viewSignal() === 'shortcuts');
    this.lastQuestion = this.lastQuestionSignal.asReadonly();
    this.conversation = this.conversationSignal.asReadonly();
    this.view = this.viewSignal.asReadonly();
    this.activeAction = this.activeActionSignal.asReadonly();
  }

  /**
   * Único ponto de entrada de perguntas: usado pelos chips de sugestão e pelo campo de
   * mensagem (texto/áudio). Procura o resolvedor da intenção; sem nenhum, responde que ainda
   * não sabe. O motor de IA é outro escopo.
   */
  ask(question: string): void {
    // Cadastro por conversa aberto: a mensagem é a resposta à pergunta atual, não uma consulta.
    if (this.viewSignal() === 'conversation') {
      this.flow.answer(question);

      return;
    }
    // Tela com camada de IA própria (ex.: lista, FT-003-4): só encaminha, não interpreta.
    // Pedidos de ação já especificados (cadastro/leito) seguem o fluxo de formulário, que não é filtro/ordenação.
    if (this.screenActions.commandHandler() && !recognizeAction(question)) {
      this.lastQuestionSignal.set(question);
      void this.forward({ kind: 'text', text: question }, question);

      return;
    }
    const id = ++this.requestId;
    const resolver = this.resolvers.find(r => r.matches(question));

    this.lastQuestionSignal.set(question);

    // Pedido de ação (cadastro/movimentação): leva ao MESMO formulário do atalho de ações da tela
    // (padrão de cadastro). Só o que não é pedido de ação segue para os resolvedores de consulta.
    const known = recognizeAction(question);

    if (known) {
      this.conversationSignal.set(null);
      const action = resolveAction(known, this.screenActions.actions());

      this.openAction(action);
      // O pedido já traz a resposta da primeira pergunta (ex.: o leito): responde-a sem perguntar de novo.
      if (action.conversation?.seedFromMessage) {
        this.flow.answer(action.conversation.seedFromMessage(question), question);
      }
      // Cadastro com editor próprio: a mesma frase preenche os campos quando ele nascer (FR-020). Nada é salvo.
      if (action.editor && hasRegistrationData(question)) {
        this.editor.queue(question);
      }

      return;
    }
    if (!resolver) {
      this.conversationSignal.set({ answer: UNRECOGNIZED_ANSWER, question, status: 'answered' });

      return;
    }
    this.conversationSignal.set({ answer: null, question, status: 'loading' });
    void this.settle(id, question, this.run(resolver, question));
  }

  /** Comando por áudio (gravação enviada como está). Sem handler na tela, não há o que fazer com ele. */
  askAudio(audio: Blob): void {
    if (this.screenActions.commandHandler()) {
      void this.forward({ audio, kind: 'audio' }, AUDIO_COMMAND_LABEL);
    }
  }

  /** "Tentar novamente": reenvia o mesmo comando (ou repete a pergunta comum). */
  retry(question: string): void {
    if (this.lastCommand && this.conversationSignal()?.question === question) {
      void this.forward(this.lastCommand, question);
    } else {
      this.ask(question);
    }
  }

  /** Abre o painel no chat (saudação). */
  openPanel(): void {
    this.chooseSignal.set(null);
    this.show('chat', null);
  }

  /**
   * Toque no botão central da barra (Thiago, 2026-11-29): em vez de executar a sugestão que estava na legenda, abre o chat
   * perguntando o que a pessoa quer realizar, com os atalhos da tela: o da legenda primeiro e os outros em ordem alfabética.
   */
  openChoose(prompt: string, firstActionId: string | null): void {
    this.chooseSignal.set({ firstActionId, prompt });
    this.show('chat', null);
  }

  /** Abre o painel nas ações da tela atual ("Atalhos"). */
  openShortcuts(): void {
    this.show('shortcuts', null);
  }

  /** Volta à camada de origem da ação aberta (botão Voltar do cabeçalho); sem camada anterior, não faz nada. */
  goBack(): void {
    const parent = this.activeActionSignal()?.parent;

    if (parent) {
      this.openAction(parent);
    }
  }

  /** Abre a ação escolhida: navega (fechando o painel) se for de outro fluxo, formulário se for um cadastro, aviso se ainda não existir. */
  openAction(action: ScreenAction): void {
    if (action.navigate) {
      this.closePanel();
      action.navigate();

      return;
    }
    if (action.conversation) {
      this.flow.start(action.conversation);
      this.show('conversation', action);

      return;
    }
    if (action.editor) {
      this.show('editor', action);

      return;
    }
    this.show(action.form ? 'form' : 'unavailable', action);
  }

  /**
   * Abre uma VISUALIZAÇÃO (não é cadastro) no painel lateral do padrão de Atalhos: título no lugar do logo, sem a borda azul,
   * sem a digitação, sem campo de mensagem e abrindo na meia sidebar. Cadastro segue em `openAction` (conversacional, 100%).
   */
  openDetails(action: ScreenAction): void {
    this.show('details', action);
  }

  /** Volta de um formulário/aviso para as ações da tela. */
  back(): void {
    this.flow.reset();
    this.show('shortcuts', null);
  }

  /** Quem tem entrada do usuário no painel (formulário, editor) informa se há algo não enviado. */
  setContentDirty(dirty: boolean): void {
    this.contentDirtySignal.set(dirty);
  }

  closePanel(): void {
    this.editor.discardQueued();
    this.contentDirtySignal.set(false);
    this.requestId++;
    this.flow.reset();
    this.lastQuestionSignal.set(null);
    this.conversationSignal.set(null);
    this.isOpenSignal.set(false);
    this.chooseSignal.set(null);
    this.viewSignal.set('chat');
    this.activeActionSignal.set(null);
  }

  private async forward(command: ScreenCommand, label: string): Promise<void> {
    const id = ++this.requestId;
    const handler = this.screenActions.commandHandler();

    this.lastCommand = command;
    if (!this.connectivity.online() || !handler) {
      this.conversationSignal.set({
        answer: { summary: handler ? OFFLINE_COMMAND_MESSAGE : AI_UNAVAILABLE_MESSAGE },
        question: label,
        status: 'failed',
      });

      return;
    }
    this.conversationSignal.set({ answer: null, question: label, status: 'loading' });
    let timer: ReturnType<typeof setTimeout> | undefined;
    let next: AssistantConversation;

    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), COMMAND_TIMEOUT_MS);
      });

      await Promise.race([Promise.resolve().then(() => handler(command)), timeout]);
      next = { answer: { summary: COMMAND_SENT_MESSAGE }, question: label, status: 'answered' };
    } catch {
      next = { answer: { summary: AI_UNAVAILABLE_MESSAGE }, question: label, status: 'failed' };
    } finally {
      clearTimeout(timer);
    }
    if (id === this.requestId) {
      this.conversationSignal.set(next);
    }
  }

  private async run(resolver: AssistantQueryResolver, question: string): Promise<AssistantAnswer> {
    return resolver.resolve(question);
  }

  private async settle(id: number, question: string, pending: Promise<AssistantAnswer>): Promise<void> {
    let next: AssistantConversation;

    try {
      next = { answer: await pending, question, status: 'answered' };
    } catch {
      next = { answer: { summary: GENERIC_ERROR_MESSAGE }, question, status: 'failed' };
    }
    if (id === this.requestId) {
      this.conversationSignal.set(next);
    }
  }

  private show(view: AssistantView, action: ScreenAction | null): void {
    this.editor.discardQueued();
    this.viewSignal.set(view);
    this.activeActionSignal.set(action);
    if (!this.isOpenSignal()) {
      this.openCountSignal.update(count => count + 1);
    }
    this.isOpenSignal.set(true);
  }
}
