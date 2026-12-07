import { decodeGlim, encodeGlim, type GlimAnswers, glimConfirmed } from './glim-criteria';

describe('critérios do GLIM', () => {
  const ALL_NO: GlimAnswers = { inflammation: false, intake: false, lowBmi: false, muscle: false, weightLoss: false };

  it('codifica e decodifica as respostas na ordem dos critérios', () => {
    const answers = { ...ALL_NO, intake: true, weightLoss: true };

    expect(encodeGlim(answers)).toBe('1,0,0,1,0');
    expect(decodeGlim('1,0,0,1,0')).toEqual(answers);
  });

  it('texto que não é um registro de critérios (itens antigos) não decodifica', () => {
    expect(decodeGlim('')).toBeNull();
    expect(decodeGlim('kg')).toBeNull();
    expect(decodeGlim('1,0,1')).toBeNull();
  });

  it('confirma só com ao menos um fenotípico e um etiológico', () => {
    expect(glimConfirmed(ALL_NO)).toBeFalse();
    expect(glimConfirmed({ ...ALL_NO, muscle: true })).toBeFalse();
    expect(glimConfirmed({ ...ALL_NO, intake: true })).toBeFalse();
    expect(glimConfirmed({ ...ALL_NO, intake: true, muscle: true })).toBeTrue();
  });
});
