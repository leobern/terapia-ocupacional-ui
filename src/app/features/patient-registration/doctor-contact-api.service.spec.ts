import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { DoctorContactApiService } from './doctor-contact-api.service';
import { type DoctorContact, DoctorFieldError } from './responsible-doctor';

describe('DoctorContactApiService', () => {
  let service: DoctorContactApiService;
  let http: HttpTestingController;
  const ana: DoctorContact = { id: 1, name: 'Ana Souza', onPlatform: true, phone: null, specialty: 'Cardiologia' };
  const request = { name: 'Paulo Mendes', phone: '11999998888', specialty: 'Nefrologia' };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [DoctorContactApiService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(DoctorContactApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('lista os médicos e contatos com GET /v1/medicos', async () => {
    const result = service.list();

    http.expectOne('/api/v1/medicos').flush([ana]);

    expect(await result).toEqual([ana]);
  });

  it('cria o contato com POST /v1/medicos', async () => {
    const result = service.create(request);
    const req = http.expectOne('/api/v1/medicos');

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(request);
    req.flush({ ...request, id: 9, onPlatform: false });

    expect((await result).id).toBe(9);
  });

  it('422 com campo vira DoctorFieldError (campo, código e texto do servidor)', async () => {
    const result = service.create(request);

    http
      .expectOne('/api/v1/medicos')
      .flush({ code: 'MSG-22', field: 'phone', message: 'Telefone inválido.' }, { status: 422, statusText: 'x' });

    await expectAsync(result).toBeRejectedWith(jasmine.any(DoctorFieldError));
    const error = (await result.catch((e: unknown) => e)) as DoctorFieldError;

    expect([error.field, error.code, error.message]).toEqual(['phone', 'MSG-22', 'Telefone inválido.']);
  });

  it('422 sem corpo reconhecível e outros erros sobem como estão', async () => {
    const unknownField = service.create(request);

    http.expectOne('/api/v1/medicos').flush({ field: 'outro' }, { status: 422, statusText: 'x' });
    await expectAsync(unknownField).toBeRejected();

    expect(await unknownField.catch((e: unknown) => e instanceof DoctorFieldError)).toBeFalse();

    const noBody = service.create(request);

    http.expectOne('/api/v1/medicos').flush(null, { status: 422, statusText: 'x' });

    expect(await noBody.catch((e: unknown) => e instanceof DoctorFieldError)).toBeFalse();

    const server = service.create(request);

    http.expectOne('/api/v1/medicos').flush({}, { status: 500, statusText: 'x' });
    await expectAsync(server).toBeRejected();
  });

  it('422 sem código nem texto usa vazios', async () => {
    const result = service.create(request);

    http.expectOne('/api/v1/medicos').flush({ field: 'name' }, { status: 422, statusText: 'x' });
    const error = (await result.catch((e: unknown) => e)) as DoctorFieldError;

    expect([error.field, error.code, error.message]).toEqual(['name', '', '']);
  });

  it('troca o médico do paciente com PUT /v1/pacientes/{id}/medico-responsavel', async () => {
    const result = service.assign('42', ana);
    const req = http.expectOne('/api/v1/pacientes/42/medico-responsavel');

    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ responsibleDoctorId: 1 });
    req.flush(ana);

    expect(await result).toEqual(ana);
  });

  it('paciente de exemplo não chama a API', async () => {
    expect(await service.assign('p1', ana)).toEqual(ana);
    http.expectNone('/api/v1/pacientes/p1/medico-responsavel');
  });
});
