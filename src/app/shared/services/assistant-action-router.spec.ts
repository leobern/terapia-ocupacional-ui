import { hasRegistrationData, recognizeAction } from './assistant-action-router';

describe('recognizeAction: alteração de unidade/ala (US-002-2-06)', () => {
  it('routes unit and ward requests to change-location', () => {
    expect(recognizeAction('unidade UTI')?.id).toBe('change-location');
    expect(recognizeAction('mudar a ala para Ala Norte')?.id).toBe('change-location');
  });

  it('keeps bed requests on move-bed', () => {
    expect(recognizeAction('mudar o leito para 12')?.id).toBe('move-bed');
  });
});

describe('recognizeAction: cadastrar paciente com dados (FR-020)', () => {
  it('ala e unidade são dados do cadastro, não um pedido de alteração', () => {
    for (const message of [
      'cadastrar o paciente João, leito 3',
      'cadastrar paciente Maria, ala 2',
      'Cadastre a paciente Ana na unidade UTI',
      'quero cadastrar um novo paciente, ala oncológica',
    ]) {
      expect(recognizeAction(message)?.id).withContext(message).toBe('register-patient');
    }
  });

  it('continua sem ação quando também pede para mover o leito ou só cita o cadastro', () => {
    expect(recognizeAction('cadastrar paciente e mover leito')).toBeNull();
    expect(recognizeAction('corrigir a ala no cadastro do paciente')).toBeNull();
  });
});

describe('hasRegistrationData', () => {
  it('distingue o pedido sem dado do pedido com dados', () => {
    expect(hasRegistrationData('Quero cadastrar um novo paciente.')).toBeFalse();
    expect(hasRegistrationData('cadastrar paciente')).toBeFalse();
    expect(hasRegistrationData('cadastrar o paciente João')).toBeTrue();
  });
});
