import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { ActiveHospital } from './active-hospital';
import { ConnectivityService } from './connectivity.service';
import { FormAssistant } from './form-assistant';
import { ASSIST_FIRST_USE_TIMEOUT_MS, ASSIST_TIMEOUT_MS, HttpFormAssistant } from './http-form-assistant';

const FILL = '/api/v1/assistente/preenchimentos';
const WARM = '/api/v1/assistente/aquecer';
const BODY = { avisos: [{ campo: 'doctor', codigo: 'NOME_AMBIGUO' }], valores: { bedNumber: '2' }, versao: '1' };

describe('HttpFormAssistant', () => {
  let assistant: FormAssistant;
  let http: HttpTestingController;
  let hospital: number | null;

  beforeEach(() => {
    hospital = 3;
    TestBed.configureTestingModule({
      providers: [
        { provide: FormAssistant, useClass: HttpFormAssistant },
        { provide: ActiveHospital, useValue: { id: (): number | null => hospital } },
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    assistant = TestBed.inject(FormAssistant);
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(ConnectivityService).online.set(true);
  });

  afterEach(() => http.verify());

  it('envia o cadastro, o hospital e o texto, e devolve valores e avisos', async () => {
    const result = assistant.fill('cadastrar-paciente', 'leito dois');
    const req = http.expectOne(FILL);

    expect(req.request.body).toEqual({ formId: 'cadastrar-paciente', hospitalId: 3, texto: 'leito dois' });
    req.flush(BODY);

    expect(await result).toEqual({
      values: { bedNumber: '2' },
      version: '1',
      warnings: [{ code: 'NOME_AMBIGUO', field: 'doctor' }],
    });
  });

  it('aviso sem campo vale para o ditado todo', async () => {
    const result = assistant.fill('cadastrar-paciente', 'x');

    http.expectOne(FILL).flush({ avisos: [{ codigo: 'CONFIRA_CORRECAO' }], valores: {}, versao: '1' });

    expect((await result)?.warnings).toEqual([{ code: 'CONFIRA_CORRECAO', field: null }]);
  });

  it('sem hospital escolhido não chama o servidor', async () => {
    hospital = null;

    expect(await assistant.fill('cadastrar-paciente', 'x')).toBeNull();
    assistant.warmUp('cadastrar-paciente');
  });

  it('sem conexão rejeita sem chamar o servidor', async () => {
    TestBed.inject(ConnectivityService).online.set(false);

    await expectAsync(assistant.fill('cadastrar-paciente', 'x')).toBeRejected();
    assistant.warmUp('cadastrar-paciente');
  });

  it('503 rejeita (preenchimento manual)', async () => {
    const result = assistant.fill('cadastrar-paciente', 'x');

    http.expectOne(FILL).flush({ message: 'x' }, { status: 503, statusText: 'erro' });

    await expectAsync(result).toBeRejected();
  });

  it('formulário fechado cancela o pedido', async () => {
    const closed = new AbortController();
    const result = assistant.fill('cadastrar-paciente', 'x', closed.signal);
    const req = http.expectOne(FILL);

    closed.abort();

    await expectAsync(result).toBeRejected();

    expect(req.cancelled).toBeTrue();
  });

  it('desiste depois de 60 segundos', async () => {
    jasmine.clock().install();
    try {
      const result = assistant.fill('cadastrar-paciente', 'x');
      const req = http.expectOne(FILL);

      jasmine.clock().tick(ASSIST_TIMEOUT_MS + 1);

      await expectAsync(result).toBeRejected();

      expect(req.cancelled).toBeTrue();
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('enquanto o serviço acorda, espera mais; depois volta aos 60 segundos', async () => {
    jasmine.clock().install();
    try {
      assistant.warmUp('cadastrar-paciente');
      const warm = http.expectOne(WARM);

      expect(warm.request.body).toEqual({ formId: 'cadastrar-paciente', hospitalId: 3 });
      const first = assistant.fill('cadastrar-paciente', 'x');
      const req = http.expectOne(FILL);

      jasmine.clock().tick(ASSIST_TIMEOUT_MS + 1);

      expect(req.cancelled).toBeFalse();
      expect(ASSIST_FIRST_USE_TIMEOUT_MS).toBeGreaterThan(ASSIST_TIMEOUT_MS);
      req.flush(BODY);
      await first;
      warm.flush(null);
      const second = assistant.fill('cadastrar-paciente', 'x');
      const next = http.expectOne(FILL);

      jasmine.clock().tick(ASSIST_TIMEOUT_MS + 1);

      await expectAsync(second).toBeRejected();

      expect(next.cancelled).toBeTrue();
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('falha no aquecimento é ignorada', () => {
    assistant.warmUp('cadastrar-paciente');

    const warm = http.expectOne(WARM);

    warm.flush(null, { status: 500, statusText: 'erro' });

    expect(warm.request.method).toBe('POST');
  });
});
