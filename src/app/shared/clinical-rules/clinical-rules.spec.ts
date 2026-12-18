import {
  adjustedWeightKg,
  attentionLevel,
  DEFAULT_CLINICAL_PARAMS,
  highOutput,
  idealWeightKg,
  isDiarrhea,
  isLowBmi,
  lowReceived,
  patientSituation,
  therapyDay,
} from './clinical-rules';

describe('clinical-rules', () => {
  const started = { prescribed: true, started: true };

  describe('situação do paciente', () => {
    it('sem prescrição ou sem início: aguardando início', () => {
      expect(patientSituation({ caloriePct: 100, prescribed: false, proteinPct: 100, started: true })).toBe(
        'awaiting-start',
      );

      expect(patientSituation({ ...started, caloriePct: 100, proteinPct: 100, started: false })).toBe('awaiting-start');
    });

    it('abaixo de 90% em calorias OU proteínas: em ajuste', () => {
      expect(patientSituation({ ...started, caloriePct: 89, proteinPct: 100 })).toBe('adjusting');
      expect(patientSituation({ ...started, caloriePct: 100, proteinPct: 70 })).toBe('adjusting');
    });

    it('90% ou mais nas duas, mesmo acima de 110%: em meta', () => {
      expect(patientSituation({ ...started, caloriePct: 90, proteinPct: 95 })).toBe('on-target');
      expect(patientSituation({ ...started, caloriePct: 130, proteinPct: 120 })).toBe('on-target');
    });

    it('sem percentual nenhum: em ajuste; só um conhecido vale por ele; o corte é parâmetro', () => {
      expect(patientSituation({ ...started, caloriePct: null, proteinPct: null })).toBe('adjusting');
      expect(patientSituation({ ...started, caloriePct: null, proteinPct: 95 })).toBe('on-target');
      expect(
        patientSituation(
          { ...started, caloriePct: 85, proteinPct: 85 },
          { ...DEFAULT_CLINICAL_PARAMS, targetCutoffPct: 80 },
        ),
      ).toBe('on-target');
    });
  });

  describe('dias de terapia, D4 e D7', () => {
    it('o dia do início é o D1; antes do início ou sem início, não há dia', () => {
      expect(therapyDay('2026-12-10', '2026-12-10')).toBe(1);
      expect(therapyDay('2026-12-10', '2026-12-16')).toBe(7);
      expect(therapyDay('2026-12-10', '2026-12-09')).toBeNull();
      expect(therapyDay(null, '2026-12-16')).toBeNull();
    });

    it('D1 a D3 sem alerta; D4 atenção; D7 ação obrigatória', () => {
      expect(attentionLevel(3, 'adjusting', false)).toBe('none');
      expect(attentionLevel(4, 'adjusting', false)).toBe('attention');
      expect(attentionLevel(6, 'adjusting', false)).toBe('attention');
      expect(attentionLevel(7, 'adjusting', false)).toBe('mandatory');
    });

    it('não vale em meta, em desmame nem sem dia', () => {
      expect(attentionLevel(9, 'on-target', false)).toBe('none');
      expect(attentionLevel(9, 'adjusting', true)).toBe('none');
      expect(attentionLevel(null, 'adjusting', false)).toBe('none');
    });
  });

  describe('monitoramento e recebido', () => {
    it('diarreia com 3 ou mais líquidas', () => {
      expect(isDiarrhea(2)).toBeFalse();
      expect(isDiarrhea(3)).toBeTrue();
    });

    it('alto débito: ostomia acima de 1.500; SNG acima de 1.000 e notifica', () => {
      expect(highOutput('ostomy', 1500)).toEqual({ high: false, notify: false });
      expect(highOutput('ostomy', 1501)).toEqual({ high: true, notify: false });
      expect(highOutput('sng', 1000)).toEqual({ high: false, notify: false });
      expect(highOutput('sng', 1200)).toEqual({ high: true, notify: true });
    });

    it('recebido abaixo de 80% destaca em NE e NP, nunca no oral', () => {
      expect(lowReceived('NE', 79)).toBeTrue();
      expect(lowReceived('NP', 80)).toBeFalse();
      expect(lowReceived('ORAL', 10)).toBeFalse();
    });
  });

  describe('IMC e pesos', () => {
    it('IMC baixo: < 20 abaixo de 70 anos; < 22 aos 70 ou mais', () => {
      expect(isLowBmi(19.9, 60)).toBeTrue();
      expect(isLowBmi(20, 60)).toBeFalse();
      expect(isLowBmi(21.9, 70)).toBeTrue();
      expect(isLowBmi(22, 75)).toBeFalse();
    });

    it('peso ideal = 25 × altura²; ajustado = ideal + fator × (real − ideal)', () => {
      expect(idealWeightKg(160)).toBeCloseTo(64, 5);
      expect(adjustedWeightKg(80, 160)).toBeCloseTo(68, 5);
      expect(adjustedWeightKg(80, 160, { ...DEFAULT_CLINICAL_PARAMS, adjustedFactor: 0.33 })).toBeCloseTo(69.28, 5);
    });
  });
});
