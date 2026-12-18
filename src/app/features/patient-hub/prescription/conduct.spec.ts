import { conductLabel, conductNeedsReason, conductRecordId, describeConduct } from './conduct';

describe('conduct', () => {
  it('reduzir, suspender e "não iniciou" exigem motivo; manter, progredir e desmamar não', () => {
    expect(['reduce', 'suspend', 'not-started'].every(a => conductNeedsReason(a as never))).toBeTrue();
    expect(['keep', 'progress', 'wean'].some(a => conductNeedsReason(a as never))).toBeFalse();
  });

  it('rótulo conhecido e desconhecido; id por via', () => {
    expect(conductLabel('progress')).toBe('Progredir');
    expect(conductLabel('x')).toBe('x');
    expect(conductRecordId('NP')).toBe('conduct:NP');
  });

  it('descreve quem e quando, com ou sem hora, sem o tratamento', () => {
    const base = { author: 'Dra. Michelle Souza', day: '2026-12-17', fields: { action: 'keep' }, id: '1', note: null };

    expect(describeConduct({ ...base, time: '09:40' })).toBe('Manter · Michelle · 17/12 09:40');
    expect(describeConduct({ ...base, fields: { action: 'not-started', startDate: '2026-12-20' }, time: null })).toBe(
      'Não iniciou · início 20/12 · Michelle · 17/12',
    );

    expect(describeConduct({ ...base, author: 'Bruna', fields: {}, time: null })).toBe(' · Bruna · 17/12');
  });
});
