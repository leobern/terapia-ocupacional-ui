import { TestBed } from '@angular/core/testing';

import { NOW } from '../../home/professional-profile';
import { LayoutConflictError, LayoutLockedError } from './dynamic-layout-source';
import { ProvisionalDynamicLayoutSource } from './provisional-dynamic-layout-source';

describe('ProvisionalDynamicLayoutSource', () => {
  let clock: Date;
  let source: ProvisionalDynamicLayoutSource;

  beforeEach(() => {
    localStorage.clear();
    clock = new Date('2026-12-14T10:00:00Z');
    TestBed.configureTestingModule({ providers: [{ provide: NOW, useValue: (): Date => clock }] });
    source = TestBed.inject(ProvisionalDynamicLayoutSource);
  });

  afterEach(() => localStorage.clear());

  it('cria a estrutura do preset padrão na primeira leitura e a mantém', async () => {
    const first = await source.load('p1');
    const again = await source.load('p1');

    expect(first.version).toBe(1);
    expect(first.groups.length).toBe(4);
    expect(again).toEqual(first);
  });

  it('recomeça do preset quando o dado guardado está corrompido', async () => {
    localStorage.setItem('conductia:dynamic-layout:v1:p1', '{ruim');

    expect((await source.load('p1')).groups.length).toBe(4);
  });

  it('grava a estrutura, sobe a versão e registra o histórico', async () => {
    const layout = await source.load('p1');
    const saved = await source.save('p1', layout.groups.slice(0, 1), layout.columns, 1, '2 grupos apagados');

    expect(saved.version).toBe(2);
    expect(saved.groups.length).toBe(1);
    expect((await source.load('p1')).version).toBe(2);
    const history = await source.history('p1');

    expect(history.length).toBe(1);
    expect(history[0]).toEqual(jasmine.objectContaining({ summary: '2 grupos apagados', version: 2 }));
  });

  it('rejeita a gravação sobre uma versão antiga', async () => {
    const layout = await source.load('p1');

    await source.save('p1', layout.groups, layout.columns, 1, 'a');

    await expectAsync(source.save('p1', layout.groups, layout.columns, 1, 'b')).toBeRejectedWithError(
      LayoutConflictError,
    );
  });

  it('grava valores sem mudar a versão', async () => {
    const layout = await source.load('p1');
    const record = layout.groups[0].records[2];
    const next = await source.saveValue('p1', record.id, '2026-12-14', '51,0');

    expect(next.version).toBe(1);
    expect(next.groups[0].records[2].values).toEqual({ '2026-12-14': '51,0' });
  });

  it('bloqueia a edição de outra pessoa e libera o próprio bloqueio', async () => {
    const mine = await source.acquireLock('p1');

    expect(new Date(mine.until).getTime()).toBeGreaterThan(clock.getTime());
    expect((await source.currentLock('p1'))?.holder).toBe(mine.holder);

    await source.releaseLock('p1');

    expect(await source.currentLock('p1')).toBeNull();
  });

  it('recusa quando outra pessoa está com o bloqueio e ignora bloqueio vencido', async () => {
    const until = new Date(clock.getTime() + 60_000).toISOString();

    localStorage.setItem('conductia:dynamic-layout-lock:v1:p1', JSON.stringify({ holder: 'Dr. João', until }));
    const layout = await source.load('p1');

    await expectAsync(source.acquireLock('p1')).toBeRejectedWithError(LayoutLockedError);
    await expectAsync(source.save('p1', layout.groups, layout.columns, 1, 'x')).toBeRejectedWithError(
      LayoutLockedError,
    );
    await source.releaseLock('p1');

    expect((await source.currentLock('p1'))?.holder).toBe('Dr. João');

    clock = new Date('2026-12-14T10:05:00Z');

    expect(await source.currentLock('p1')).toBeNull();
    expect((await source.acquireLock('p1')).holder).not.toBe('Dr. João');
  });

  it('trata histórico e bloqueio corrompidos como vazios', async () => {
    localStorage.setItem('conductia:dynamic-layout-history:v1:p1', 'xx');
    localStorage.setItem('conductia:dynamic-layout-lock:v1:p1', 'xx');

    expect(await source.history('p1')).toEqual([]);
    expect(await source.currentLock('p1')).toBeNull();
  });

  it('entradas: várias por dia, da mais recente à mais antiga, com o autor; remover tira só a escolhida', async () => {
    const first = await source.addEntry('p1', 'r1', {
      day: '2026-12-14',
      fields: { min: '70' },
      note: null,
      time: '08:00',
    });
    const second = await source.addEntry('p1', 'r1', {
      day: '2026-12-14',
      fields: { min: '90' },
      note: 'x',
      time: '20:00',
    });

    expect(first.author).toBeTruthy();
    expect((await source.entries('p1', 'r1')).map(e => e.id)).toEqual([second.id, first.id]);

    await source.removeEntry('p1', 'r1', first.id);

    expect((await source.entries('p1', 'r1')).map(e => e.id)).toEqual([second.id]);
    expect(await source.entries('p1', 'outro')).toEqual([]);
  });

  it('entradas: dado corrompido volta vazio', async () => {
    localStorage.setItem('dynamic-entries:p1:r1', '{ruim');

    expect(await source.entries('p1', 'r1')).toEqual([]);
  });
});
