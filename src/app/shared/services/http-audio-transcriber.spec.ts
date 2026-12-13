import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { AudioTranscriber } from './audio-transcriber';
import { ConnectivityService } from './connectivity.service';
import { HttpAudioTranscriber, TRANSCRIBE_TIMEOUT_MS } from './http-audio-transcriber';

describe('HttpAudioTranscriber', () => {
  let transcriber: AudioTranscriber;
  let http: HttpTestingController;
  let online: ReturnType<typeof TestBed.inject<ConnectivityService>>['online'];

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        { provide: AudioTranscriber, useClass: HttpAudioTranscriber },
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    transcriber = TestBed.inject(AudioTranscriber);
    http = TestBed.inject(HttpTestingController);
    online = TestBed.inject(ConnectivityService).online;
    online.set(true);
  });

  afterEach(() => http.verify());

  const audio = (type = 'audio/webm;codecs=opus'): Blob => new Blob(['voz'], { type });

  it('envia o áudio com o tipo do gravador e devolve o texto para revisão', async () => {
    const result = transcriber.transcribe(audio());
    const req = http.expectOne('/api/v1/transcricoes');

    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Content-Type')).toBe('audio/webm;codecs=opus');
    expect(req.request.body instanceof Blob).toBeTrue();
    req.flush({ semFala: false, text: '  dieta oral a 70%  ' });

    expect(await result).toBe('dieta oral a 70%');
  });

  it('usa o tipo genérico quando o gravador não informa o tipo', async () => {
    const result = transcriber.transcribe(audio(''));
    const req = http.expectOne('/api/v1/transcricoes');

    expect(req.request.headers.get('Content-Type')).toBe('application/octet-stream');
    req.flush({ semFala: false, text: 'ok' });
    await result;
  });

  it('só silêncio devolve texto vazio, sem rejeitar', async () => {
    const result = transcriber.transcribe(audio('audio/mp4'));

    http.expectOne('/api/v1/transcricoes').flush({ semFala: true, text: '' });

    expect(await result).toBe('');
  });

  it('gravação vazia devolve texto vazio sem chamar o servidor', async () => {
    expect(await transcriber.transcribe(new Blob([], { type: 'audio/webm' }))).toBe('');
    http.expectNone('/api/v1/transcricoes');
  });

  it('sem conexão rejeita sem chamar o servidor (o usuário digita)', async () => {
    online.set(false);

    await expectAsync(transcriber.transcribe(audio())).toBeRejected();
    http.expectNone('/api/v1/transcricoes');
  });

  for (const status of [401, 403, 413, 415, 422, 500, 503]) {
    it(`HTTP ${status} rejeita para o consumidor manter a digitação`, async () => {
      const result = transcriber.transcribe(audio());

      http.expectOne('/api/v1/transcricoes').flush({ message: 'x' }, { status, statusText: 'erro' });

      const error = await result.catch((e: unknown) => e);

      expect(error instanceof HttpErrorResponse).toBeTrue();
      expect((error as HttpErrorResponse).status).toBe(status);
    });
  }

  it('falha de rede rejeita', async () => {
    const result = transcriber.transcribe(audio());

    http.expectOne('/api/v1/transcricoes').error(new ProgressEvent('error'));

    await expectAsync(result).toBeRejected();
  });

  it('estourar o tempo (partida a frio longa) rejeita e cancela o pedido', async () => {
    jasmine.clock().install();
    try {
      const result = transcriber.transcribe(audio());
      const req = http.expectOne('/api/v1/transcricoes');

      jasmine.clock().tick(TRANSCRIBE_TIMEOUT_MS + 1);

      await expectAsync(result).toBeRejected();

      expect(req.cancelled).toBeTrue();
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('warmUp envia um WAV curto de silêncio', async () => {
    const pending = TestBed.inject(AudioTranscriber).warmUp?.();
    const request = TestBed.inject(HttpTestingController).expectOne(r => r.url.endsWith('/v1/transcricoes'));

    expect((request.request.body as Blob).type).toBe('audio/wav');
    expect((request.request.body as Blob).size).toBe(3244);

    request.flush({ semFala: true, text: '' });
    await pending;
  });
});
