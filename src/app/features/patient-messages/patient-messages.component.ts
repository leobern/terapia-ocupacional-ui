import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';

import {
  CardNotifyComponent,
  CardNotifyReply,
  CardNotifyType,
} from '../../shared/components/card-notify/card-notify.component';
import { ConfirmDialogComponent } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { type StateKind, stateKindOfError } from '../../shared/components/state-message/state-kind';
import { StateMessageComponent } from '../../shared/components/state-message/state-message.component';
import { ConnectivityService } from '../../shared/services/connectivity.service';
import { NOW, ProfessionalProfileReader } from '../home/professional-profile';
import {
  formatDateTime,
  isOverdue,
  MessageThread,
  REPLY_AUDIO_EMPTY_HINT,
  REPLY_AUDIO_FAILED_HINT,
  REPLY_FAILED_HINT,
  ReplyOrigin,
  RESOLVE_FAILED_HINT,
  RESOLVE_FORBIDDEN_HINT,
  RESOLVE_OFFLINE_HINT,
  THREADS_EMPTY_TEXT,
  THREADS_LOAD_FAILED_HINT,
} from './patient-messages.models';
import { PatientMessagesSource, PatientMessagesWriter, ReplyTranscriber } from './patient-messages-source';

type LoadState = 'loading' | 'ready' | 'error';

/**
 * Mensagens do paciente no Hub (FT-005-1, US-005-1-02): um card por thread, visível a qualquer profissional
 * vinculado e aprovado (inclusive quem não foi mencionado), com resposta por texto ou áudio transcrito sem
 * passar pelo assistente de IA. Sem desenho no Figma: desenho do agente com componentes v2 existentes.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CardNotifyComponent, ConfirmDialogComponent, StateMessageComponent],
  selector: 'app-patient-threads',
  styleUrl: './patient-messages.component.scss',
  templateUrl: './patient-messages.component.html',
})
export class PatientThreadsComponent {
  readonly patientId = input.required<string>();
  /** Muda a cada mensagem enviada pelo assistente; faz a lista recarregar. */
  readonly refreshKey = input(0);
  /** Quantas mensagens (threads) o paciente tem; o Hub mostra no título da seção. */
  readonly countChange = output<number>();

  protected readonly state = signal<LoadState>('loading');
  /** Tipo do erro: sem rede quando o navegador está offline; senão erro ao carregar. */
  protected readonly errorKind = computed<StateKind>(() => stateKindOfError(null));
  protected readonly threads = signal<readonly MessageThread[]>([]);
  /** Rascunhos de resposta por thread (preservados em caso de falha). */
  protected readonly drafts = signal<Readonly<Record<string, string>>>({});
  protected readonly origins = signal<Readonly<Record<string, ReplyOrigin>>>({});
  protected readonly notices = signal<Readonly<Record<string, string>>>({});
  /** Thread com o campo de resposta aberto (só uma por vez, como nas Notificações). */
  protected readonly answeringId = signal<string | null>(null);
  protected readonly expandedIds = signal<ReadonlySet<string>>(new Set());
  protected readonly sendingId = signal<string | null>(null);
  protected readonly transcribingId = signal<string | null>(null);
  /** Thread aguardando a confirmação de "Resolver" (null = diálogo fechado). */
  protected readonly resolveConfirmId = signal<string | null>(null);
  protected readonly resolveNotices = signal<Readonly<Record<string, string>>>({});
  protected readonly resolveOfflineHint = RESOLVE_OFFLINE_HINT;
  protected readonly connectivity = inject(ConnectivityService);
  protected readonly authorName = inject(ProfessionalProfileReader).read().name;
  protected readonly loadFailedHint = THREADS_LOAD_FAILED_HINT;
  protected readonly emptyText = THREADS_EMPTY_TEXT;
  protected readonly ordered = computed(() =>
    [...this.threads()].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()),
  );

  private readonly source = inject(PatientMessagesSource);
  private readonly writer = inject(PatientMessagesWriter);
  private readonly transcriber = inject(ReplyTranscriber);
  private readonly profile = inject(ProfessionalProfileReader);
  private readonly now = inject(NOW);

  constructor() {
    effect(() => {
      this.patientId();
      this.refreshKey();
      untracked(() => void this.load());
    });
  }

  /** Falha com threads já carregadas (ex.: offline) mantém o que está na tela. */
  protected async load(): Promise<void> {
    if (this.threads().length === 0) {
      this.state.set('loading');
    }
    try {
      this.threads.set(await this.source.list(this.patientId()));
      this.countChange.emit(this.threads().length);
      this.state.set('ready');
    } catch {
      this.state.set(this.threads().length > 0 ? 'ready' : 'error');
    }
  }

  protected draft(id: string): string {
    return this.drafts()[id] ?? '';
  }

  protected canSend(id: string): boolean {
    return this.connectivity.online() && this.sendingId() === null && this.draft(id).trim() !== '';
  }

  protected onDraft(id: string, text: string): void {
    this.drafts.update(d => ({ ...d, [id]: text }));
    this.origins.update(o => ({ ...o, [id]: 'text' }));
  }

  protected overdue(thread: MessageThread): boolean {
    return isOverdue(thread, this.now());
  }

  protected stamp(author: string, at: string): string {
    return author === '' ? formatDateTime(at) : `${author} · ${formatDateTime(at)}`;
  }

  protected statusLabel(thread: MessageThread): string {
    return thread.resolved ? 'Resolvida' : 'Ativa';
  }

  protected canResolve(thread: MessageThread): boolean {
    // O backend não devolve os destinatários de mensagem comum e só aceita participantes (403): ele decide.
    return !thread.resolved;
  }

  protected onResolveClick(thread: MessageThread): void {
    if (this.connectivity.online() && this.canResolve(thread)) {
      this.resolveConfirmId.set(thread.id);
    }
  }

  protected onCancelResolve(): void {
    this.resolveConfirmId.set(null);
  }

  /** "Sim": grava a resolução; se falhar, a thread continua ativa e o erro aparece em texto. */
  protected async onConfirmResolve(): Promise<void> {
    const id = this.resolveConfirmId();
    const thread = this.threads().find(t => t.id === id);

    this.resolveConfirmId.set(null);
    if (thread === undefined || !this.connectivity.online() || !this.canResolve(thread)) {
      return;
    }
    this.setResolveNotice(thread.id, null);
    try {
      const updated = await this.writer.resolve({
        at: this.now().toISOString(),
        author: this.profile.read().name,
        patientId: this.patientId(),
        threadId: thread.id,
      });

      this.threads.update(list => list.map(t => (t.id === updated.id ? updated : t)));
    } catch (error) {
      this.setResolveNotice(
        thread.id,
        error instanceof HttpErrorResponse && error.status === 403 ? RESOLVE_FORBIDDEN_HINT : RESOLVE_FAILED_HINT,
      );
    }
  }

  protected async send(thread: MessageThread): Promise<void> {
    if (!this.canSend(thread.id)) {
      return;
    }
    const text = this.draft(thread.id).trim();

    this.sendingId.set(thread.id);
    this.setNotice(thread.id, null);
    try {
      const updated = await this.writer.reply({
        at: this.now().toISOString(),
        author: this.profile.read().name,
        origin: this.origins()[thread.id] ?? 'text',
        patientId: this.patientId(),
        text,
        threadId: thread.id,
      });

      this.threads.update(list => list.map(t => (t.id === updated.id ? updated : t)));
      this.drafts.update(d => ({ ...d, [thread.id]: '' }));
      this.origins.update(o => ({ ...o, [thread.id]: 'text' }));
      this.answeringId.set(null);
    } catch {
      // O campo se esvazia ao enviar; na falha o texto volta para o usuário tentar de novo.
      this.drafts.update(d => ({ ...d, [thread.id]: text }));
      this.setNotice(thread.id, REPLY_FAILED_HINT);
    } finally {
      this.sendingId.set(null);
    }
  }

  /** Áudio gravado: vira texto transcrito e editável no campo; nunca envia sozinho. */
  protected async onAudio(thread: MessageThread, audio: Blob): Promise<void> {
    if (!this.connectivity.online() || this.transcribingId() !== null) {
      return;
    }
    this.setNotice(thread.id, null);
    this.transcribingId.set(thread.id);
    try {
      const text = (await this.transcriber.transcribe(audio)).trim();

      if (text === '') {
        this.setNotice(thread.id, REPLY_AUDIO_EMPTY_HINT);

        return;
      }
      const current = this.draft(thread.id).trim();

      this.drafts.update(d => ({ ...d, [thread.id]: current === '' ? text : `${current} ${text}` }));
      this.origins.update(o => ({ ...o, [thread.id]: 'audio' }));
    } catch {
      this.setNotice(thread.id, REPLY_AUDIO_FAILED_HINT);
    } finally {
      this.transcribingId.set(null);
    }
  }

  /** Mesmo `type` do card de Notificações: respondendo, rascunho, respostas abertas ou recolhido. */
  protected cardType(thread: MessageThread): CardNotifyType {
    if (this.answeringId() === thread.id) {
      return 'answering';
    }
    if (this.draft(thread.id) !== '') {
      return 'draft';
    }

    return this.expandedIds().has(thread.id) ? 'answer-open' : 'detail';
  }

  protected authorSubtitle(thread: MessageThread): string {
    return thread.recipients.length > 0 ? `Para: ${thread.recipients.join(', ')}` : 'Mensagem do paciente';
  }

  protected toReplies(thread: MessageThread): CardNotifyReply[] {
    return thread.replies.map(reply => ({
      authorName: (reply.author || 'Conductia') + (reply.origin === 'audio' ? ' · áudio transcrito' : ''),
      authorPhotoUrl: null,
      authorSpecialty: '',
      text: reply.text,
      time: formatDateTime(reply.at),
    }));
  }

  protected answerError(id: string): string | null {
    return this.answeringId() === id ? (this.notices()[id] ?? null) : null;
  }

  protected onAnswer(id: string): void {
    this.answeringId.set(id);
    this.expandedIds.update(set => new Set(set).add(id));
  }

  /** "Cancelar": fecha o campo; o texto digitado fica como rascunho da thread. */
  protected onCancelAnswer(): void {
    this.answeringId.set(null);
  }

  protected onViewReplies(id: string): void {
    this.expandedIds.update(set => new Set(set).add(id));
  }

  protected onCollapse(id: string): void {
    this.expandedIds.update(set => new Set([...set].filter(i => i !== id)));
  }

  private setResolveNotice(id: string, message: string | null): void {
    this.resolveNotices.update(n => {
      const rest = Object.fromEntries(Object.entries(n).filter(([key]) => key !== id));

      return message === null ? rest : { ...rest, [id]: message };
    });
  }

  private setNotice(id: string, message: string | null): void {
    this.notices.update(n => {
      const rest = Object.fromEntries(Object.entries(n).filter(([key]) => key !== id));

      return message === null ? rest : { ...rest, [id]: message };
    });
  }
}
