import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { ClinicalParamsService, toClinicalParams } from './clinical-params.service';
import { DEFAULT_CLINICAL_PARAMS } from './clinical-rules';

describe('ClinicalParamsService', () => {
  it('traduz os nomes do backend e usa o padrão no que faltar', () => {
    expect(toClinicalParams({ corteEmMetaPct: 85, diaAtencao: 3, altoDebitoSngMl: Number.NaN })).toEqual({
      ...DEFAULT_CLINICAL_PARAMS,
      attentionDay: 3,
      targetCutoffPct: 85,
    });
  });

  describe('com HTTP', () => {
    let http: HttpTestingController;
    let service: ClinicalParamsService;

    beforeEach(() => {
      TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
      http = TestBed.inject(HttpTestingController);
      service = TestBed.inject(ClinicalParamsService);
    });

    it('lê uma vez por hospital e guarda', async () => {
      const first = service.forHospital(7);
      const again = service.forHospital(7);

      http.expectOne(req => req.url.endsWith('/v1/hospitais/7/parametros-clinicos')).flush({ recebidoBaixoPct: 70 });

      expect((await first).lowReceivedPct).toBe(70);
      expect(await again).toBe(await first);
      http.verify();
    });

    it('falha de rede ou de permissão volta ao padrão', async () => {
      const result = service.forHospital(8);

      http
        .expectOne(req => req.url.endsWith('/v1/hospitais/8/parametros-clinicos'))
        .flush(null, { status: 403, statusText: 'Forbidden' });

      expect(await result).toEqual(DEFAULT_CLINICAL_PARAMS);
    });
  });

  it('sem HTTP disponível vale o padrão', async () => {
    TestBed.configureTestingModule({});

    expect(await TestBed.inject(ClinicalParamsService).forHospital(1)).toEqual(DEFAULT_CLINICAL_PARAMS);
  });
});
