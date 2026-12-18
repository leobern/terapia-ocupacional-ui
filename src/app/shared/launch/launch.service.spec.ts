import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { LaunchService } from './launch.service';

const DAY = new Date(2026, 11, 18);

describe('LaunchService', () => {
  let service: LaunchService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(LaunchService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lê o dia do hospital e resume por paciente (a lançar vence)', async () => {
    const done = service.refresh(3, DAY);
    const req = http.expectOne(r => r.params.get('hospitalId') === '3' && r.params.get('dia') === '2026-12-18');

    req.flush([
      { estado: 'LANCADO', pacienteId: 1, via: 'NE' },
      { estado: 'A_LANCAR', pacienteId: 1, via: 'NP' },
      { estado: 'LANCADO', pacienteId: 2, via: 'NE' },
    ]);
    await done;

    expect(service.statusOf('1')).toBe('to-launch');
    expect(service.statusOf('2')).toBe('launched');
    expect(service.statusOf('3')).toBeNull();
    expect(service.toLaunchCount()).toBe(1);
  });

  it('marcar a lançar e lançado grava e atualiza o estado local', async () => {
    const first = service.markToLaunch('5', 'NE', DAY);
    const put = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('/5/NE'));

    expect(put.request.body).toEqual({ estado: 'A_LANCAR' });
    put.flush({});
    await first;

    expect(service.statusOf('5')).toBe('to-launch');
    const second = service.markLaunched('5', 'NE', DAY);

    http.expectOne(r => r.method === 'PUT').flush({});
    await second;

    expect(service.statusOf('5')).toBe('launched');
  });

  it('falha de rede não bloqueia nem muda o estado', async () => {
    const refresh = service.refresh(3, DAY);

    http.expectOne(() => true).error(new ProgressEvent('x'));
    await refresh;
    const mark = service.markToLaunch('7', 'NE', DAY);

    http.expectOne(() => true).error(new ProgressEvent('x'));
    await mark;

    expect(service.statusOf('7')).toBeNull();
  });
});
