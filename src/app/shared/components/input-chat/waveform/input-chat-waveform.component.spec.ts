import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { type AudioCaptureHandle, WAVEFORM_BAR_COUNT } from '../../../services/audio-capture.service';
import {
  BAR_HEIGHT_MAX,
  BAR_HEIGHT_MIN,
  computeLevelHeight,
  HISTORY_BAR_COUNT,
  InputChatWaveformComponent,
} from './input-chat-waveform.component';

/**
 * Handle sintético: substitui microfone real por um nível conhecido, o que é
 * o que torna SC-005 verificável de forma determinística (research.md §5/§9).
 */
function fakeHandle(level: number): AudioCaptureHandle {
  return {
    dispose: () => undefined,
    readFrame: (out: Float32Array) => out.fill(level),
    stopAndCollect: () => Promise.resolve(new Blob()),
  };
}

function stubVisibility(state: DocumentVisibilityState): void {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
}

const frame = (level: number): Float32Array => new Float32Array(WAVEFORM_BAR_COUNT).fill(level);

describe('computeLevelHeight', () => {
  it('silêncio é o ponto, voz alta é o teto e nunca passa dele', () => {
    expect(computeLevelHeight(frame(0))).toBe(BAR_HEIGHT_MIN);
    expect(computeLevelHeight(frame(1))).toBe(BAR_HEIGHT_MAX);
  });

  it('cresce com o volume', () => {
    expect(computeLevelHeight(frame(0.125))).toBeCloseTo((BAR_HEIGHT_MIN + BAR_HEIGHT_MAX) / 2, 5);
  });
});

describe('InputChatWaveformComponent', () => {
  let fixture: ComponentFixture<InputChatWaveformComponent>;

  function bars(): HTMLElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll('.input-chat-waveform__bar'));
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [InputChatWaveformComponent] }).compileComponents();

    fixture = TestBed.createComponent(InputChatWaveformComponent);
    fixture.detectChanges();
  });

  // Desfaz `stubVisibility`: sem isto o `document` seguia "escondido" para os
  // testes seguintes da suíte, e a recarga ao voltar a ficar visível falhava
  // conforme a ordem sorteada.
  afterEach(() => delete (document as unknown as Record<string, unknown>)['visibilityState']);

  it('desenha uma barra por amostra da linha do tempo', () => {
    expect(bars().length).toBe(HISTORY_BAR_COUNT);
  });

  it('marca as ondas como decorativas para leitores de tela', () => {
    const root: HTMLElement = fixture.nativeElement.querySelector('.input-chat-waveform');

    expect(root.getAttribute('aria-hidden')).toBe('true');
  });

  it('entra no fallback canonico quando nao ha sinal (FR-012)', () => {
    const root: HTMLElement = fixture.nativeElement.querySelector('.input-chat-waveform');

    expect(root.classList).toContain('input-chat-waveform--idle');
  });

  it('sai do fallback quando recebe um handle', () => {
    fixture.componentRef.setInput('handle', fakeHandle(0.5));
    fixture.detectChanges();

    const root: HTMLElement = fixture.nativeElement.querySelector('.input-chat-waveform');

    expect(root.classList).not.toContain('input-chat-waveform--idle');
  });

  /**
   * Espiar `requestAnimationFrame` global não serve para asseverar isto: o
   * próprio Angular agenda quadros durante a detecção de mudanças, então o spy
   * dispararia por motivos que não são o nosso loop. O que importa de verdade é
   * se há TRABALHO POR QUADRO — ou seja, se `readFrame` chega a ser chamado.
   * Este fake executa o primeiro quadro de forma síncrona (e só o primeiro,
   * para não recursar) e deixa a asserção recair sobre o comportamento real.
   */
  /**
   * Espiar `requestAnimationFrame` e simplesmente invocar o primeiro callback
   * NÃO funciona: o próprio Angular agenda quadros durante a detecção de
   * mudanças, então a invocação cairia no callback dele, não no nosso. Aqui
   * coletamos todos os callbacks e disparamos o ÚLTIMO registrado — o do
   * componente, agendado ao final do flush do `effect`.
   */
  function runOneFrame(visibility: DocumentVisibilityState = 'visible'): jasmine.Spy {
    // Helper de teste: o espião vive só nesta chamada e é devolvido ao teste que a usou.
    // eslint-disable-next-line jasmine/no-unsafe-spy
    const readFrame = jasmine.createSpy('readFrame');
    const scheduled: FrameRequestCallback[] = [];

    // O Chrome headless reporta `visibilityState: 'hidden'`, e a guarda de
    // FR-011 barraria o quadro — por isso a visibilidade é explícita aqui.
    stubVisibility(visibility);
    // eslint-disable-next-line jasmine/no-unsafe-spy
    spyOn(globalThis, 'requestAnimationFrame').and.callFake((cb: FrameRequestCallback) => {
      scheduled.push(cb);

      return scheduled.length;
    });

    fixture.componentRef.setInput('handle', { ...fakeHandle(0.5), readFrame });
    fixture.detectChanges();

    // `1e9` como timestamp: qualquer valor bem acima do intervalo de 30fps
    // serve para o throttle não descartar este quadro.
    scheduled.at(-1)?.(1e9);

    return readFrame;
  }

  it('roda o loop de animacao ao receber um handle', () => {
    expect(runOneFrame()).toHaveBeenCalledWith(jasmine.any(Float32Array));
  });

  it('NAO executa nenhum quadro sob prefers-reduced-motion (SC-007, regra dura)', () => {
    spyOn(globalThis, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);

    expect(runOneFrame()).not.toHaveBeenCalled();
  });

  it('escreve apenas `transform` nas barras — nunca `height` (FR-010)', () => {
    runOneFrame();

    const styled = bars().filter(bar => bar.style.transform !== '');

    expect(styled.length).toBeGreaterThan(0);
    styled.forEach(bar => {
      expect(bar.style.transform).toMatch(/^scaleY\(/);
      expect(bar.style.height).toBe('');
    });
  });

  it('a amostra nova entra à direita e as anteriores seguem como estavam', () => {
    runOneFrame();

    const styled = bars().map(bar => bar.style.transform);

    expect(styled[0]).toMatch(/^scaleY\(0\.0769/);
    expect(styled.at(-1)).toMatch(/^scaleY\(1\)$|^scaleY\(0\.[0-9]+\)$/);
  });

  it('pausa o trabalho por quadro quando a aba nao esta visivel (FR-011)', () => {
    expect(runOneFrame('hidden')).not.toHaveBeenCalled();
  });

  it('cancela o loop ao perder o handle', () => {
    spyOn(globalThis, 'requestAnimationFrame').and.returnValue(7);

    spyOn(globalThis, 'cancelAnimationFrame');

    fixture.componentRef.setInput('handle', fakeHandle(0.5));
    fixture.detectChanges();
    fixture.componentRef.setInput('handle', null);
    fixture.detectChanges();

    expect(globalThis.cancelAnimationFrame).toHaveBeenCalledWith(7);
  });

  it('cancela o loop ao destruir o componente (nao deixa rAF orfao)', () => {
    spyOn(globalThis, 'requestAnimationFrame').and.returnValue(9);

    spyOn(globalThis, 'cancelAnimationFrame');

    fixture.componentRef.setInput('handle', fakeHandle(0.5));
    fixture.detectChanges();
    fixture.destroy();

    expect(globalThis.cancelAnimationFrame).toHaveBeenCalledWith(9);
  });
});
