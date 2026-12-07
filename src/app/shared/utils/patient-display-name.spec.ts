import { patientDisplayName } from './patient-display-name';

describe('patientDisplayName', () => {
  it('usa o nome informado, sem espaços nas pontas', () => {
    expect(patientDisplayName('  Raimundo Nonato Ferreira ', '14')).toBe('Raimundo Nonato Ferreira');
  });

  it('sem nome, chama o caso pelo leito', () => {
    expect(patientDisplayName(null, '12')).toBe('Paciente do leito 12');
    expect(patientDisplayName('  ', ' 07 ')).toBe('Paciente do leito 07');
  });

  it('sem nome nem leito, "Paciente sem nome"', () => {
    expect(patientDisplayName(undefined)).toBe('Paciente sem nome');
    expect(patientDisplayName(null, '')).toBe('Paciente sem nome');
  });
});
