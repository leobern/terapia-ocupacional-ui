import {
  continuousHours,
  DAILY_VOLUME_TOO_HIGH_HINT,
  EMPTY_DRAFT,
  END_REQUIRED_HINT,
  END_SAME_AS_START_HINT,
  evaluatePrescription,
  FORMULA_NO_DENSITY_HINT,
  INTERVAL_REQUIRED_HINT,
  INTERVAL_TOO_SHORT_HINT,
  minutesOf,
  Prescription,
  PrescriptionDraft,
  routeTitle,
  scheduleText,
  STAGES_OVER_DAY_HINT,
  toActivePrescription,
  toPrescription,
  totalIntake,
} from './prescription.models';

const formula = { id: 'f1', kcalPerMl: 1.5, name: 'Hiper', proteinPerMl: 0.06 };
const targets = { kcalPerDay: 1800, proteinPerDay: 90 };
const base: PrescriptionDraft = { ...EMPTY_DRAFT, formula, rate: '50', startTime: '08:00' };
const cyclic: PrescriptionDraft = { ...base, endTime: '06:00', modality: 'cyclic', rate: '100', startTime: '20:00' };
const intermittent: PrescriptionDraft = {
  ...base,
  intervalHours: '6',
  modality: 'intermittent',
  stageCount: '4',
  stageMinutes: '60',
  stageVolume: '250',
};

describe('evaluatePrescription', () => {
  it('o formulário em branco já vem com a modalidade contínua', () => {
    expect(EMPTY_DRAFT.modality).toBe('continuous');
  });

  it('contínua enteral: volume = vazão × 22 h, e compara com a meta', () => {
    const r = evaluatePrescription(base, targets);

    expect(r.valid).toBe(true);
    expect(r.intake).toEqual({
      hours: 22,
      kcal: 1650,
      kcalPercent: 92,
      protein: 66,
      proteinPercent: 73,
      rateMlPerHour: 50,
      volumeMl: 1100,
    });
  });

  it('contínua parenteral usa 24 h; aceita vírgula na vazão', () => {
    expect(continuousHours('NP')).toBe(24);
    expect(evaluatePrescription({ ...base, rate: '62,5', route: 'NP' }, null).intake?.volumeMl).toBe(1500);
  });

  it('cíclica: volume = vazão × período, atravessando a meia-noite', () => {
    const intake = evaluatePrescription(cyclic, null).intake;

    expect(intake?.hours).toBe(10);
    expect(intake?.volumeMl).toBe(1000);
    expect(intake?.kcalPercent).toBeNull();
  });

  it('cíclica exige um fim diferente do início', () => {
    expect(evaluatePrescription({ ...cyclic, endTime: '' }, null).errors.endTime).toBe(END_REQUIRED_HINT);
    expect(evaluatePrescription({ ...cyclic, endTime: '20:00' }, null).errors.endTime).toBe(END_SAME_AS_START_HINT);
  });

  it('intermitente: volume = volume por etapa × etapas', () => {
    const intake = evaluatePrescription(intermittent, null).intake;

    expect(intake?.volumeMl).toBe(1000);
    expect(intake?.hours).toBe(4);
    expect(intake?.rateMlPerHour).toBe(250);
  });

  it('intermitente de uma etapa dispensa o intervalo', () => {
    expect(evaluatePrescription({ ...intermittent, intervalHours: '', stageCount: '1' }, null).valid).toBe(true);
  });

  it('intermitente valida o intervalo e o que cabe no dia', () => {
    const of = (change: Partial<PrescriptionDraft>): string | undefined =>
      evaluatePrescription({ ...intermittent, ...change }, null).errors.intervalHours;

    expect(of({ intervalHours: '' })).toBe(INTERVAL_REQUIRED_HINT);
    expect(of({ intervalHours: '1' })).toBe(INTERVAL_TOO_SHORT_HINT);
    expect(of({ stageCount: '5' })).toBe(STAGES_OVER_DAY_HINT);
  });

  it('etapas fracionadas ou campos vazios não geram volume', () => {
    const r = evaluatePrescription({ ...intermittent, stageCount: '2,5', stageMinutes: '', stageVolume: '' }, null);

    expect(r.intake).toBeNull();
    expect(r.errors.stageCount).toBeDefined();
    expect(r.errors.stageMinutes).toBeDefined();
    expect(r.errors.stageVolume).toBeDefined();
  });

  for (const rate of ['', '0', '-5', 'abc', '2001']) {
    it(`vazão "${rate}" não gera aporte`, () => {
      const r = evaluatePrescription({ ...base, rate }, targets);

      expect(r.valid).toBe(false);
      expect(r.intake).toBeNull();
      expect(r.errors.rate).toBeDefined();
    });
  }

  it('limita o volume diário', () => {
    expect(evaluatePrescription({ ...base, rate: '1000' }, null).errors.rate).toBe(DAILY_VOLUME_TOO_HIGH_HINT);
  });

  it('exige fórmula, densidade e horário de início', () => {
    expect(evaluatePrescription({ ...base, formula: null }, targets).errors.formula).toBeDefined();
    const semDensidade = evaluatePrescription({ ...base, formula: { ...formula, kcalPerMl: null } }, targets);

    expect(semDensidade.errors.formula).toBe(FORMULA_NO_DENSITY_HINT);
    expect(evaluatePrescription({ ...base, startTime: '' }, targets).errors.startTime).toBeDefined();
  });
});

describe('minutesOf', () => {
  it('converte HH:MM e rejeita o inválido', () => {
    expect(minutesOf('08:30')).toBe(510);
    expect(minutesOf('24:00')).toBeNull();
  });
});

describe('toPrescription', () => {
  const ctx = { at: '2026-11-21T10:00:00Z', author: 'Dra. Ana' } as const;

  it('monta a prescrição com autor, volume calculado e só os campos da modalidade', () => {
    const p = toPrescription({ ...base, nursingNotes: '  não desconectar  ', stageCount: '4' }, ctx);

    expect(p).toEqual(
      jasmine.objectContaining({
        author: 'Dra. Ana',
        formulaId: 'f1',
        nursingNotes: 'não desconectar',
        rateMlPerHour: 50,
        route: 'NE',
        stageCount: null,
        volumeMl: 1100,
      }),
    );
  });

  it('descreve os horários conforme a modalidade', () => {
    expect(scheduleText(toPrescription(base, ctx) as Prescription)).toBe('Início 08:00 · 50 mL/h por 22 h');
    expect(scheduleText(toPrescription(cyclic, ctx) as Prescription)).toBe('Das 20:00 às 06:00 · 100 mL/h');
    expect(scheduleText(toPrescription(intermittent, ctx) as Prescription)).toBe(
      '4 etapas de 250 mL (60 min) a cada 6 h · 1ª às 08:00',
    );
  });

  it('descreve uma única etapa e uma prescrição antiga com pausas', () => {
    const one = toPrescription({ ...intermittent, intervalHours: '', stageCount: '1' }, ctx) as Prescription;
    const old = { ...one, pauseTimes: ['20:00'], stageCount: null, stageMinutes: null, stageVolumeMl: null };

    expect(scheduleText(one)).toBe('1 etapa de 250 mL (60 min) · 1ª às 08:00');
    expect(scheduleText(old)).toBe('Início 08:00 · pausa 20:00');
    expect(scheduleText({ ...old, pauseTimes: [] })).toBe('Início 08:00');
  });

  it('cíclica gravada sem fim não informa as horas', () => {
    const p = toPrescription(cyclic, ctx) as Prescription;

    expect(toActivePrescription({ ...p, endTime: null }).hoursPerDay).toBeNull();
  });

  it('devolve null se inválida', () => {
    expect(toPrescription({ ...base, rate: '' }, ctx)).toBeNull();
  });
});

describe('toActivePrescription', () => {
  const legacy: Prescription = {
    route: 'NE',
    at: '2026-11-20T13:33:00',
    author: 'Rafael',
    formulaId: 'f1',
    formulaName: 'Hiper',
    kcalPerMl: 1.5,
    modality: 'continuous',
    nursingNotes: '',
    pauseTimes: [],
    proteinPerMl: 0.06,
    startTime: '08:00',
    volumeMl: 1200,
  };

  it('contínua antiga (sem vazão) segue calculada sobre 24 h', () => {
    expect(toActivePrescription(legacy)).toEqual(
      jasmine.objectContaining({ flowMlPerHour: 50, hoursPerDay: 24, kcal: 1800, proteinG: 72, volumeMlPerDay: 1200 }),
    );
  });

  it('contínua enteral usa a vazão e 22 h; cíclica, as horas do período', () => {
    const continuous = toActivePrescription({ ...legacy, rateMlPerHour: 50, volumeMl: 1100 });
    const cycle = toActivePrescription({ ...legacy, endTime: '18:00', modality: 'cyclic', rateMlPerHour: 120 });

    expect(continuous.hoursPerDay).toBe(22);
    expect(continuous.flowMlPerHour).toBe(50);
    expect(cycle.hoursPerDay).toBe(10);
  });

  it('intermitente soma as etapas e não informa vazão do dia', () => {
    const active = toActivePrescription({ ...legacy, modality: 'intermittent', stageCount: 4, stageMinutes: 60 });

    expect(active.hoursPerDay).toBe(4);
    expect(active.flowMlPerHour).toBeNull();
  });

  it('intermitente antiga: sem horas nem vazão informadas', () => {
    const active = toActivePrescription({ ...legacy, modality: 'intermittent' });

    expect(active.hoursPerDay).toBeNull();
    expect(active.flowMlPerHour).toBeNull();
  });
});

describe('totalIntake e routeTitle', () => {
  const a = {
    volumeMl: 900,
    hours: 24,
    kcal: 900,
    kcalPercent: 50,
    protein: 36,
    proteinPercent: 40,
    rateMlPerHour: 40,
  };
  const b = {
    volumeMl: 600,
    hours: 24,
    kcal: 600,
    kcalPercent: 33,
    protein: 24,
    proteinPercent: 27,
    rateMlPerHour: 30,
  };
  const goals = { kcalPerDay: 1800, proteinPerDay: 90 };

  it('soma o aporte das vias e compara com a meta', () => {
    expect(totalIntake([a, b], goals)).toEqual({ kcal: 1500, kcalPercent: 83, protein: 60, proteinPercent: 67 });
  });

  it('sem meta, só soma; sem aporte confiável em alguma via, não há total', () => {
    expect(totalIntake([a], null)).toEqual({ kcal: 900, kcalPercent: null, protein: 36, proteinPercent: null });
    expect(totalIntake([a, null], goals)).toBeNull();
    expect(totalIntake([], goals)).toBeNull();
  });

  it('rotula a via com a sigla e o nome', () => {
    expect(routeTitle('NE')).toContain('NE ·');
  });
});
