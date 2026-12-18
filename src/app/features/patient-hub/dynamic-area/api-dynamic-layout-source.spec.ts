import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { ApiDynamicLayoutSource } from './api-dynamic-layout-source';
import { type DynamicGroup } from './dynamic-layout.models';
import { LayoutConflictError, LayoutLockedError } from './dynamic-layout-source';

describe('ApiDynamicLayoutSource', () => {
  let source: ApiDynamicLayoutSource;
  let http: HttpTestingController;
  const url = '/api/v1/pacientes/42/layout';
  const groups: readonly DynamicGroup[] = [{ id: 'g1', records: [], title: 'Monitorização' }];
  const dto = (versao: number): object => ({
    atualizadoEm: '2026-12-18T10:00:00Z',
    atualizadoPor: 'Dra. Mariana',
    colunas: [['patient', 'g1'], [], []],
    grupos: groups,
    pacienteId: 42,
    versao,
  });

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [ApiDynamicLayoutSource, provideHttpClient(), provideHttpClientTesting()],
    });
    source = TestBed.inject(ApiDynamicLayoutSource);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('lê a estrutura gravada e traduz para o modelo da tela', async () => {
    const result = source.load('42');

    http.expectOne(url).flush(dto(3));
    const layout = await result;

    expect(layout.version).toBe(3);
    expect(layout.groups).toEqual(groups);
    expect(layout.updatedBy).toBe('Dra. Mariana');
  });

  it('sem estrutura (versão 0) nasce do padrão, ainda na versão 0', async () => {
    const result = source.load('42');

    http.expectOne(url).flush({ colunas: [], grupos: [], pacienteId: 42, versao: 0 });
    const layout = await result;

    expect(layout.version).toBe(0);
    expect(layout.groups.length).toBeGreaterThan(0);
  });

  it('id de exemplo segue no provisório, sem chamar a API', async () => {
    const layout = await source.load('p1');

    expect(layout.patientId).toBe('p1');
    expect(await source.currentLock('p1')).toBeNull();
    expect(await source.history('p1')).toBeDefined();
    http.expectNone(() => true);
  });

  it('grava a estrutura com a versão lida e devolve a nova', async () => {
    const result = source.save('42', groups, [['patient'], [], []], 2, 'Grupo criado');
    const req = http.expectOne(url);

    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      colunas: [['patient'], [], []],
      grupos: groups,
      resumo: 'Grupo criado',
      versaoEsperada: 2,
    });
    req.flush(dto(3));

    expect((await result).version).toBe(3);
  });

  it('409 vira conflito, 423 vira bloqueio e outro erro sobe como está', async () => {
    const conflict = source.save('42', groups, [], 1, 's');

    http.expectOne(url).flush('x', { status: 409, statusText: 'Conflict' });
    await expectAsync(conflict).toBeRejectedWithError(LayoutConflictError);

    const locked = source.save('42', groups, [], 1, 's');

    http.expectOne(url).flush('x', { status: 423, statusText: 'Locked' });
    await expectAsync(locked).toBeRejectedWithError(LayoutLockedError);

    const failed = source.save('42', groups, [], 1, 's');

    http.expectOne(url).flush('x', { status: 500, statusText: 'Error' });
    await expectAsync(failed).toBeRejected();
  });

  it('grava o valor do dia', async () => {
    const result = source.saveValue('42', 'r1', '2026-12-14', '142');
    const req = http.expectOne(`${url}/valores`);

    expect(req.request.body).toEqual({ dia: '2026-12-14', registroId: 'r1', valor: '142' });
    req.flush(dto(2));

    expect((await result).version).toBe(2);
  });

  it('valor sem estrutura gravada cria a do padrão e repete o valor', async () => {
    const result = source.saveValue('42', 'r1', '2026-12-14', '142');

    http.expectOne(`${url}/valores`).flush('x', { status: 404, statusText: 'Not Found' });
    await Promise.resolve();
    await Promise.resolve();
    http.expectOne(`${url}/bloqueio`).flush({ ate: '2026-12-18T10:05:00Z', titular: 'Dra. Mariana' });
    await new Promise(resolve => setTimeout(resolve));
    const save = http.expectOne(url);

    expect(save.request.body.versaoEsperada).toBe(0);
    save.flush(dto(1));
    await new Promise(resolve => setTimeout(resolve));
    http.expectOne(`${url}/bloqueio`).flush(null);
    await new Promise(resolve => setTimeout(resolve));
    http.expectOne(`${url}/valores`).flush(dto(1));

    expect((await result).version).toBe(1);
  });

  it('valor com outro erro sobe sem tentar criar a estrutura', async () => {
    const result = source.saveValue('42', 'r1', '2026-12-14', '142');

    http.expectOne(`${url}/valores`).flush('x', { status: 500, statusText: 'Error' });

    await expectAsync(result).toBeRejected();
  });

  it('bloqueio: pede, consulta (204 = ninguém), solta e informa quem está com ele no 423', async () => {
    const acquired = source.acquireLock('42');

    http.expectOne(`${url}/bloqueio`).flush({ ate: '2026-12-18T10:05:00Z', titular: 'Dra. Mariana' });

    expect(await acquired).toEqual({ holder: 'Dra. Mariana', until: '2026-12-18T10:05:00Z' });

    const none = source.currentLock('42');

    http.expectOne(`${url}/bloqueio`).flush(null, { status: 204, statusText: 'No Content' });

    expect(await none).toBeNull();

    const held = source.currentLock('42');

    http.expectOne(`${url}/bloqueio`).flush({ ate: 'x', titular: 'Dr. Paulo' });

    expect((await held)?.holder).toBe('Dr. Paulo');

    const released = source.releaseLock('42');

    http.expectOne(`${url}/bloqueio`).flush(null, { status: 204, statusText: 'No Content' });
    await released;

    const locked = source.acquireLock('42');

    http.expectOne(`${url}/bloqueio`).flush('x', { status: 423, statusText: 'Locked' });
    await new Promise(resolve => setTimeout(resolve));
    http.expectOne(`${url}/bloqueio`).flush({ ate: 'x', titular: 'Dr. Paulo' });

    await expectAsync(locked).toBeRejectedWithError(LayoutLockedError, /Dr\. Paulo/u);

    const other = source.acquireLock('42');

    http.expectOne(`${url}/bloqueio`).flush('x', { status: 500, statusText: 'Error' });

    await expectAsync(other).toBeRejected();
  });

  it('423 sem titular conhecido usa "Outra pessoa"', async () => {
    const locked = source.acquireLock('42');

    http.expectOne(`${url}/bloqueio`).flush('x', { status: 423, statusText: 'Locked' });
    await new Promise(resolve => setTimeout(resolve));
    http.expectOne(`${url}/bloqueio`).flush(null, { status: 204, statusText: 'No Content' });

    await expectAsync(locked).toBeRejectedWithError(LayoutLockedError, /Outra pessoa/u);
  });

  it('histórico traduz as versões', async () => {
    const result = source.history('42');

    http
      .expectOne(`${url}/historico`)
      .flush([{ em: '2026-12-18T10:00:00Z', grupos: groups, por: 'Dra. Mariana', resumo: 'Grupo criado', versao: 2 }]);

    expect(await result).toEqual([
      { at: '2026-12-18T10:00:00Z', by: 'Dra. Mariana', groups, summary: 'Grupo criado', version: 2 },
    ]);
  });

  it('o ponteiro de bloqueio e a gravação de id de exemplo vão para o provisório', async () => {
    const lock = await source.acquireLock('p1');

    expect(lock.holder).toBeTruthy();
    await source.releaseLock('p1');
    const layout = await source.load('p1');
    const saved = await source.save('p1', layout.groups, layout.columns, layout.version, 'x');

    expect(saved.version).toBeGreaterThan(layout.version);
    await source.saveValue('p1', layout.groups[0]?.records[0]?.id ?? 'x', '2026-12-14', '1').catch(() => undefined);
  });

  it('entradas: lista, registra e remove pela API; id de exemplo vai ao provisório', async () => {
    const list = source.entries('42', 'r 1');
    const get = http.expectOne(`${url}/registros/r%201/entradas`);

    get.flush([
      { autor: 'Enf. Ana', campos: { min: '70' }, dia: '2026-12-14', hora: '08:00:00', id: 5, observacao: null },
    ]);

    expect(await list).toEqual([
      { author: 'Enf. Ana', day: '2026-12-14', fields: { min: '70' }, id: '5', note: null, time: '08:00' },
    ]);

    const added = source.addEntry('42', 'r1', { day: '2026-12-14', fields: { min: '70' }, note: 'x', time: null });
    const post = http.expectOne(`${url}/registros/r1/entradas`);

    expect(post.request.body).toEqual({ campos: { min: '70' }, dia: '2026-12-14', hora: null, observacao: 'x' });
    post.flush({ autor: 'Enf. Ana', campos: { min: '70' }, dia: '2026-12-14', id: 6, observacao: 'x' });

    expect((await added).time).toBeNull();

    const removed = source.removeEntry('42', 'r1', '6');

    http.expectOne(`${url}/registros/r1/entradas/6`).flush(null, { status: 204, statusText: 'No Content' });
    await removed;

    const local = await source.addEntry('p1', 'r1', {
      day: '2026-12-14',
      fields: { min: '1' },
      note: null,
      time: null,
    });

    expect((await source.entries('p1', 'r1')).map(e => e.id)).toContain(local.id);
    await source.removeEntry('p1', 'r1', local.id);
  });
});
