import { requestTimeLabel } from './request-time';

describe('requestTimeLabel', () => {
  const now = new Date(2026, 10, 28, 15, 0);

  it('hoje, ontem e outra data', () => {
    expect(requestTimeLabel(new Date(2026, 10, 28, 9, 5).toISOString(), now)).toBe('Hoje, 09:05');
    expect(requestTimeLabel(new Date(2026, 10, 27, 13, 33).toISOString(), now)).toBe('Ontem, 13:33');
    expect(requestTimeLabel(new Date(2026, 10, 3, 8, 0).toISOString(), now)).toBe('03/11, 08:00');
  });

  it('sem informar o agora usa a data atual', () => {
    expect(requestTimeLabel(new Date().toISOString())).toContain('Hoje, ');
  });
});
