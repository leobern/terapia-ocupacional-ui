import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { ApiShiftSource, toShift } from './api-shift-source';

const DTO = {
  hospitalId: 3,
  id: 9,
  iniciadoEm: '2026-12-18T08:00:00Z',
  nome: 'Dra. A',
  pacienteIds: [1, 2],
  perfil: 'MEDICO',
  usuarioId: 7,
};

describe('ApiShiftSource', () => {
  let source: ApiShiftSource;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [ApiShiftSource, provideHttpClient(), provideHttpClientTesting()],
    });
    source = TestBed.inject(ApiShiftSource);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('converte o turno do backend (ids em texto e perfil legível)', () => {
    expect(toShift(DTO)).toEqual({
      hospitalId: 3,
      id: '9',
      patientIds: ['1', '2'],
      professionalName: 'Dra. A',
      professionalRole: 'Médico',
      profile: 'MEDICO',
      startedAt: '2026-12-18T08:00:00Z',
      userId: 7,
    });

    expect(toShift({ ...DTO, perfil: 'OUTRO' }).professionalRole).toBe('OUTRO');
  });

  it('lista, inicia, escolhe e encerra pelos endpoints de turno', async () => {
    const listed = source.listActive(3);

    http.expectOne(r => r.method === 'GET' && r.params.get('hospitalId') === '3').flush([DTO]);

    expect((await listed).map(s => s.id)).toEqual(['9']);

    const started = source.start({ hospitalId: 3, professionalName: 'x', professionalRole: 'y', startedAt: 'z' });

    http.expectOne(r => r.method === 'POST' && r.params.get('hospitalId') === '3').flush(DTO);

    expect((await started).userId).toBe(7);

    const picked = source.selectPatients('9', ['1', '2']);
    const put = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('/9/pacientes'));

    expect(put.request.body).toEqual({ pacienteIds: [1, 2] });
    put.flush(DTO);
    await picked;

    const ended = source.end('9');

    http.expectOne(r => r.method === 'DELETE' && r.url.endsWith('/9')).flush(null);
    await ended;
  });
});
