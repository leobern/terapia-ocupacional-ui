import { prescriptionLaunchText } from './launch-text';
import { type Prescription } from './prescription.models';

const BASE: Prescription = {
  at: '2026-12-18T10:00:00Z',
  author: 'Dra. A',
  formulaId: 'f1',
  formulaName: 'Fórmula 1,5',
  kcalPerMl: 1.5,
  modality: 'continuous',
  nursingNotes: '  cabeceira a 30°  ',
  pauseTimes: ['', '22:00'],
  proteinPerMl: 0.06,
  route: 'NE',
  startTime: '08:00',
  volumeMl: 1200,
};

describe('prescriptionLaunchText', () => {
  it('monta o texto consolidado só com o que foi informado', () => {
    expect(prescriptionLaunchText(BASE)).toBe(
      [
        'Nutrição enteral',
        'Fórmula: Fórmula 1,5',
        'Volume: 1200 mL/dia (50 mL/h)',
        'Aporte: 1800 kcal · 72 g de proteína',
        'Administração: Contínua, início 08:00',
        'Pausas: 22:00',
        'Observações: cabeceira a 30°',
      ].join('\n'),
    );
  });

  it('inclui a conduta com motivo; sem fórmula, volume, início e observações essas linhas somem', () => {
    const text = prescriptionLaunchText(
      {
        ...BASE,
        formulaName: '',
        modality: 'intermittent',
        nursingNotes: '',
        pauseTimes: [],
        startTime: '',
        volumeMl: 0,
      },
      { action: 'reduce', reason: 'intolerância' },
    );

    expect(text).toContain('Conduta: Reduzir — intolerância');
    expect(text).toContain('Administração: Intermitente');
    expect(text).not.toContain('Volume');
    expect(text).not.toContain('Pausas');
    expect(prescriptionLaunchText({ ...BASE, route: 'XX' as never }, { action: 'keep' }).split('\n')[0]).toBe('XX');
  });
});
