import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  NgZone,
  viewChildren,
} from '@angular/core';

import { type AudioCaptureHandle, WAVEFORM_BAR_COUNT } from '../../../services/audio-capture.service';

/** Altura em silêncio: um ponto. A barra nunca some. */
export const BAR_HEIGHT_MIN = 2;
/** Altura do grupo no Figma (nó 4054:3375) — teto da barra. */
export const BAR_HEIGHT_MAX = 26;
/** Quantas amostras de volume cabem na linha do tempo. */
export const HISTORY_BAR_COUNT = 48;
/** RMS a partir do qual a barra chega ao teto. */
const RMS_REFERENCE = 0.25;

/** Uma barra nova a cada passo: é a velocidade com que a linha anda. */
export const STEP_INTERVAL_MS = 100;

/** Só para o template iterar. */
export const HISTORY_BARS = Array.from({ length: HISTORY_BAR_COUNT }, (_, index) => index);

/** Altura da barra para um quadro de áudio: proporcional ao volume (RMS), entre o ponto e o teto. */
export function computeLevelHeight(raw: Float32Array): number {
  let energy = 0;

  for (const amplitude of raw) {
    energy += amplitude * amplitude;
  }

  const level = Math.min(Math.sqrt(energy / raw.length) / RMS_REFERENCE, 1);

  return BAR_HEIGHT_MIN + (BAR_HEIGHT_MAX - BAR_HEIGHT_MIN) * level;
}

function prefersReducedMotion(): boolean {
  return globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Linha do tempo do volume captado, como no ditado: a amostra nova entra à direita e as anteriores andam para a
 * esquerda; silêncio é uma fileira de pontos, voz faz as barras crescerem.
 *
 * Vive num componente separado porque tem ciclo de vida próprio
 * (`requestAnimationFrame`, cleanup) e é a única parte cujo teste depende de
 * sinal sintético — isolá-la mantém o spec do `input-chat` livre de Web Audio.
 *
 * `handle = null` ⇒ fallback canônico (animação CSS pura): é o estado enquanto
 * a permissão do microfone é resolvida e o estado final quando ela é negada.
 * As barras nunca ficam achatadas/estáticas (FR-012).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-input-chat-waveform',
  styleUrl: './input-chat-waveform.component.scss',
  templateUrl: './input-chat-waveform.component.html',
})
export class InputChatWaveformComponent {
  readonly handle = input<AudioCaptureHandle | null>(null);

  protected readonly slots = HISTORY_BARS;

  private readonly bars = viewChildren<ElementRef<HTMLElement>>('bar');
  private readonly zone = inject(NgZone);

  private readonly raw = new Float32Array(WAVEFORM_BAR_COUNT);
  private readonly history = new Float32Array(HISTORY_BAR_COUNT).fill(BAR_HEIGHT_MIN);

  private frameId: number | null = null;
  private lastFrameAt = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopLoop());

    effect(() => {
      const handle = this.handle();

      this.stopLoop();
      this.history.fill(BAR_HEIGHT_MIN);

      // Sob `prefers-reduced-motion`, NENHUM loop roda e nenhum keyframe fica
      // ativo — regra dura (FR-013), não degradação parcial. O CSS fixa as
      // barras em scaleY(0.5) e o estado é comunicado por `aria-live` no pai.
      if (handle && !prefersReducedMotion()) {
        this.startLoop(handle);
      }
    });
  }

  private startLoop(handle: AudioCaptureHandle): void {
    const tick = (now: number): void => {
      this.frameId = requestAnimationFrame(tick);

      // Um passo por STEP_INTERVAL_MS e pausa quando a aba não está visível (FR-011) — sem
      // isto o loop consumiria bateria com o componente fora de vista.
      if (now - this.lastFrameAt < STEP_INTERVAL_MS || document.visibilityState !== 'visible') {
        return;
      }
      this.lastFrameAt = now;

      handle.readFrame(this.raw);
      this.paint();
    };

    // FORA da zona do Angular, deliberadamente: dentro dela, cada quadro
    // agendaria um ciclo de change detection — 30 por segundo, para uma
    // animação que só escreve `transform` direto no DOM e não altera nenhum
    // estado ligado a template. Rodar dentro da zona também a mantém
    // permanentemente instável, o que trava qualquer `whenStable()`.
    this.zone.runOutsideAngular(() => {
      this.frameId = requestAnimationFrame(tick);
    });
  }

  private stopLoop(): void {
    if (this.frameId !== null) {
      cancelAnimationFrame(this.frameId);
      this.frameId = null;
    }
  }

  private paint(): void {
    this.history.copyWithin(0, 1);
    this.history[HISTORY_BAR_COUNT - 1] = computeLevelHeight(this.raw);

    this.bars().forEach((bar, index) => {
      // Só `transform` — nunca `height`: mantém a animação no compositor, sem layout nem paint por quadro.
      bar.nativeElement.style.setProperty('transform', `scaleY(${this.history[index] / BAR_HEIGHT_MAX})`);
    });
  }
}
