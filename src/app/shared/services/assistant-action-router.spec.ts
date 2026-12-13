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

describe('recognizeAction: mensagem encaminhada pedindo avaliação', () => {
  // nomes e números inventados
  it('leva ao cadastro sem a ordem de cadastrar', () => {
    for (const message of [
      'Bom dia Paulo! Solicitei avaliação da Nutrologia para uma paciente do leito 318, Rosângela',
      'Bom dia Dra! Segue dados para aval: 40012345 - Otávio Brandão - Leito 1207 //// Camila Nogueira',
      'Pode avaliar o sr. Geraldo Pires, leito 409?',
      'Pedi aval da nutro pra dona Celina Prado, leito 22B, ala 3',
      'Segue: 61874420 - Heitor Lacerda - Leito 905',
    ]) {
      expect(recognizeAction(message)?.id).withContext(message).toBe('register-patient');
      expect(hasRegistrationData(message)).withContext(message).toBeTrue();
    }
  });

  it('não toma por encaminhamento uma consulta sobre um leito', () => {
    for (const message of ['quem está sem avaliação no leito 12?', 'mostrar o leito 215']) {
      expect(recognizeAction(message)).withContext(message).toBeNull();
    }
  });
});
