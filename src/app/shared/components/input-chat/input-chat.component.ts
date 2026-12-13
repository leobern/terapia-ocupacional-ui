import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  type ElementRef,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { AutoResizeTextareaDirective } from '../../directives/auto-resize-textarea.directive';
import {
  type AudioCaptureErrorReason,
  AudioCaptureFailure,
  type AudioCaptureHandle,
  AudioCaptureService,
} from '../../services/audio-capture.service';
import { AudioTranscriber } from '../../services/audio-transcriber';
import { KeyboardFocusService } from '../../services/keyboard-focus.service';
import {
  type IconButtonAppearance,
  IconButtonComponent,
  type IconButtonKind,
} from '../icon-button/icon-button.component';
import { InputChatWaveformComponent } from './waveform/input-chat-waveform.component';

/** Modo ativo do campo. Não há sub-estados: o componente é indiferente à rede. */
export type InputChatMode = 'text' | 'audio';

/** Abaixo disso o bloco só tem o cabeçalho do contêiner de áudio: não vale uma chamada. */
const MIN_SNAPSHOT_BYTES = 1024;

export type { AudioCaptureErrorReason as InputChatAudioError };

interface MainButtonFace {
  appearance: IconButtonAppearance;
  ariaLabel: string;
  icon: string;
  kind: IconButtonKind;
}

/**
 * Campo de mensagem da assistente de IA (DS-component-input-chat).
 *
 * Dois modos:
 *  - `text`  — `<textarea>` que cresce até `maxHeight` e então rola;
 *  - `audio` — grava a fala com as ondas reagindo à amplitude captada.
 *
 * O modo áudio é **ditado**: enquanto a pessoa fala, o texto reconhecido aparece no próprio campo; concluir
 * encerra a gravação e deixa o texto para revisar. Só o texto é enviado, por `send`. Com `dictate` desligado (ou
 * sem `AudioTranscriber`), o campo grava e entrega o `Blob` em `audioSend`.
 *
 * O componente é **indiferente à conectividade** (FR-018): não consulta
 * `navigator.onLine` nem escuta eventos de rede. Ele também não persiste nada
 * (FR-021) — persistência e fila de reenvio são da aplicação consumidora, sob
 * ADR próprio (Constituição, Princípios IV e V).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AutoResizeTextareaDirective, IconButtonComponent, InputChatWaveformComponent],
  selector: 'app-input-chat',
  styleUrl: './input-chat.component.scss',
  templateUrl: './input-chat.component.html',
})
export class InputChatComponent {
  readonly value = model<string>('');
  readonly mode = model<InputChatMode>('text');
  // Obrigatório, mesmo padrão de `input-select`: sem placeholder configurado, o
  // campo vazio fica sem nenhuma mensagem de instrução — falha de configuração
  // silenciosa que só aparece em teste manual. Falha em tempo de compilação.
  readonly placeholder = input.required<string>();
  // Teto de crescimento antes da rolagem. Default 160 vem do Figma
  // (`max-h-[160px]`, nó 4426:8736); exposto como prop porque um input-chat em
  // sidebar desktop pode querer outro teto.
  readonly maxHeight = input<number>(160);
  readonly disabled = input<boolean>(false);
  /** `false` quando quem consome precisa da gravação (ex.: a IA que sugere a evolução a partir do áudio). */
  readonly dictate = input<boolean>(true);

  /**
   * Nome acessível do `<textarea>` (Princípio X). Opcional porque cai no
   * `placeholder`, que já é obrigatório — nenhuma instância fica anônima.
   *
   * Mesmo motivo do `input-select`: o placeholder visual some ao focar
   * (`displayPlaceholder`), então sem isto o campo ficaria sem nome acessível
   * justamente enquanto o usuário digita.
   */
  readonly ariaLabel = input<string>('');

  readonly send = output<string>();
  readonly audioModeStart = output();
  readonly audioModeStop = output();
  /** Gravação crua: só é emitida quando não há `AudioTranscriber` para ditar no campo. */
  readonly audioSend = output<Blob>();
  readonly audioModeError = output<AudioCaptureErrorReason>();

  protected readonly focused = signal(false);
  /** Handle da captura ativa; `null` enquanto a permissão não resolveu. */
  protected readonly captureHandle = signal<AudioCaptureHandle | null>(null);
  /** Gravação encerrada, esperando a transcrição do trecho final. */
  protected readonly finishing = signal(false);
  protected readonly dictationFailed = signal(false);

  // `trim()`: um valor só com espaços/quebras de linha conta como vazio para
  // decidir a face do botão principal (FR-009) — mas NÃO é normalizado no
  // campo, o usuário continua vendo o que digitou.
  protected readonly hasValue = computed(() => this.value().trim().length > 0);

  // Mesmo comportamento do input-select: o placeholder some ao focar (mesmo
  // antes de digitar) e volta só ao perder o foco com o campo vazio.
  protected readonly displayPlaceholder = computed(() => {
    if (this.mode() === 'audio') {
      return 'Ouvindo…';
    }
    if (this.dictationFailed()) {
      return 'Não foi possível transcrever. Digite a mensagem.';
    }

    return this.focused() ? '' : this.placeholder();
  });

  // Nunca vazio: `placeholder` é obrigatório, então há sempre um nome acessível.
  protected readonly effectiveAriaLabel = computed(() => this.ariaLabel() || this.placeholder());

  /**
   * As três faces do MESMO botão — nunca três instâncias em `@if`. Um único nó
   * DOM garante que a posição não mude entre as faces (SC-004) e que o foco de
   * teclado não se perca no meio de uma transição.
   */
  protected readonly mainButtonFace = computed<MainButtonFace>(() => {
    if (this.mode() === 'audio') {
      return this.dictates()
        ? { appearance: 'solid', ariaLabel: 'Concluir ditado', icon: 'check', kind: 'primary' }
        : { appearance: 'solid', ariaLabel: 'Enviar áudio', icon: 'paper-plane-tilt', kind: 'primary' };
    }

    if (this.hasValue()) {
      return { appearance: 'solid', ariaLabel: 'Enviar mensagem', icon: 'paper-plane-tilt', kind: 'primary' };
    }

    return { appearance: 'tonal', ariaLabel: 'Gravar áudio', icon: 'waveform', kind: 'primary' };
  });

  // Anel rosa só quando o foco chega via teclado — ver KeyboardFocusService.
  protected readonly keyboardFocused = signal(false);

  private readonly keyboardFocusService = inject(KeyboardFocusService);
  private readonly audioCapture = inject(AudioCaptureService);
  private readonly transcriber = inject(AudioTranscriber, { optional: true });
  private readonly shell = viewChild<ElementRef<HTMLElement>>('shell');

  /** Identifica a gravação corrente: respostas de uma gravação cancelada ou antiga são ignoradas. */
  private dictation = 0;
  private pendingSnapshot: Blob | null = null;
  private inFlight: Promise<void> | null = null;
  private valueBeforeDictation = '';

  constructor() {
    // Sair da página com o microfone aberto deixaria o indicador de gravação do
    // navegador aceso indefinidamente (FR-011).
    inject(DestroyRef).onDestroy(() => {
      this.dictation += 1;
      this.releaseCapture();
    });
    // Durante o ditado o texto cresce sozinho: mantém o fim à vista.
    afterRenderEffect(() => {
      const shell = this.shell()?.nativeElement;

      if (shell && this.value() && this.mode() === 'audio') {
        shell.scrollTop = shell.scrollHeight;
      }
    });
  }

  protected onInput(event: Event): void {
    this.value.set((event.target as HTMLTextAreaElement).value);
  }

  protected onFocus(): void {
    this.focused.set(true);
    this.keyboardFocused.set(this.keyboardFocusService.isKeyboard());
  }

  protected onBlur(): void {
    this.focused.set(false);
    this.keyboardFocused.set(false);
  }

  /** Enter envia, Shift+Enter quebra linha — convenção de chat (FR-009). */
  protected onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.shiftKey) {
      return;
    }

    event.preventDefault();
    this.submitText();
  }

  protected onMainButtonClick(): void {
    if (this.disabled()) {
      return;
    }

    if (this.mode() === 'audio') {
      void this.submitAudio();

      return;
    }

    if (this.hasValue()) {
      this.submitText();

      return;
    }

    void this.startAudio();
  }

  /** Cancelar: descarta a gravação. Nunca envia (FR-020). */
  protected onCancelAudio(): void {
    this.releaseCapture();
    if (this.dictates()) {
      this.dictation += 1;
      this.pendingSnapshot = null;
      this.value.set(this.valueBeforeDictation);
    }
    this.mode.set('text');
    this.audioModeStop.emit();
  }

  protected dictates(): boolean {
    return this.dictate() && this.transcriber !== null;
  }

  private submitText(): void {
    if (!this.hasValue() || this.disabled() || this.mode() === 'audio' || this.finishing()) {
      return;
    }

    this.dictationFailed.set(false);
    this.send.emit(this.value());
    this.value.set('');
  }

  private async startAudio(): Promise<void> {
    // Entra no modo áudio ANTES de a permissão resolver: assim as ondas já
    // aparecem no fallback canônico em vez de um campo vazio piscando (FR-005).
    this.mode.set('audio');
    this.dictationFailed.set(false);
    this.valueBeforeDictation = this.value();
    this.pendingSnapshot = null;
    const session = ++this.dictation;

    this.warmUpEngine();

    try {
      const handle = await this.audioCapture.start(snapshot => this.onSnapshot(session, snapshot));

      // Cancelado enquanto a permissão era pedida: o microfone não pode ficar aberto.
      if (session !== this.dictation) {
        handle.dispose();

        return;
      }
      this.captureHandle.set(handle);
      this.audioModeStart.emit();
    } catch (error) {
      const reason: AudioCaptureErrorReason = error instanceof AudioCaptureFailure ? error.reason : 'unavailable';

      // Permanece em `mode="audio"` com o fallback animado — quem decide sair é
      // o consumidor ou o usuário (FR-012).
      this.audioModeError.emit(reason);
    }
  }

  private async submitAudio(): Promise<void> {
    const handle = this.captureHandle();

    // Inerte enquanto a gravação não começou de fato — evita emitir um Blob
    // vazio se o usuário clicar em enviar antes de conceder a permissão.
    if (!handle) {
      return;
    }

    this.captureHandle.set(null);

    const session = this.dictation;
    let blob: Blob;

    // Se `stopAndCollect()` rejeitar, o handle já saiu do signal: sem o `dispose()` aqui o microfone ficaria
    // aberto (FR-011).
    try {
      blob = await handle.stopAndCollect();
    } catch {
      handle.dispose();
      this.mode.set('text');
      this.audioModeError.emit('unavailable');

      return;
    }

    this.mode.set('text');

    if (!this.dictates()) {
      this.audioSend.emit(blob);
      this.value.set('');

      return;
    }

    await this.finishDictation(session, blob);
  }

  /** O motor desliga quando ocioso: liga já, e as parciais esperam na fila até ele responder. */
  private warmUpEngine(): void {
    if (!this.dictates() || this.inFlight || !this.transcriber?.warmUp) {
      return;
    }

    this.inFlight = this.transcriber
      .warmUp()
      .catch(() => undefined)
      .finally(() => {
        this.inFlight = null;
        this.transcribePending();
      });
  }

  private onSnapshot(session: number, snapshot: Blob): void {
    if (!this.dictates() || session !== this.dictation || snapshot.size < MIN_SNAPSHOT_BYTES) {
      return;
    }

    // Só o mais recente importa: cada snapshot contém os anteriores.
    this.pendingSnapshot = snapshot;
    this.transcribePending();
  }

  /** Uma transcrição parcial por vez; o que chegar durante ela espera a próxima rodada. */
  private transcribePending(): void {
    const snapshot = this.pendingSnapshot;

    if (this.inFlight || !snapshot) {
      return;
    }

    this.pendingSnapshot = null;
    this.inFlight = this.transcribePartial(this.dictation, snapshot).finally(() => {
      this.inFlight = null;
      this.transcribePending();
    });
  }

  private async transcribePartial(session: number, snapshot: Blob): Promise<void> {
    try {
      const text = (await this.transcriber?.transcribe(snapshot))?.trim();

      if (text && session === this.dictation) {
        this.value.set(text);
      }
    } catch {
      // Falha intermediária não encerra a gravação: o trecho final ainda será transcrito.
    }
  }

  /** O fim da fala ainda não passou por nenhuma parcial: transcreve o áudio completo para o campo. */
  private async finishDictation(session: number, audio: Blob): Promise<void> {
    this.pendingSnapshot = null;
    this.finishing.set(true);

    try {
      await this.inFlight;
      const text = (await this.transcriber?.transcribe(audio))?.trim();

      if (session !== this.dictation) {
        return;
      }
      if (text) {
        this.value.set(text);
      } else {
        this.dictationFailed.set(!this.hasValue());
      }
    } catch {
      this.dictationFailed.set(true);
    } finally {
      this.finishing.set(false);
    }
  }

  private releaseCapture(): void {
    this.captureHandle()?.dispose();
    this.captureHandle.set(null);
  }
}
