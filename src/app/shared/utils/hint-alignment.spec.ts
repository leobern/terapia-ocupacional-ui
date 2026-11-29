import { isAudioHint } from './hint-alignment';

describe('isAudioHint', () => {
  it('é verdadeiro quando a legenda fala de áudio', () => {
    expect(isAudioHint('Você também pode enviar via áudio.')).toBeTrue();
    expect(isAudioHint('Pode mandar um AUDIO')).toBeTrue();
  });

  it('é falso para outros assuntos', () => {
    expect(isAudioHint('Você também pode escrever os nomes no campo de mensagem.')).toBeFalse();
    expect(isAudioHint('')).toBeFalse();
  });
});
