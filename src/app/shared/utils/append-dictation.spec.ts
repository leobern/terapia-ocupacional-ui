import { appendDictation } from './append-dictation';

describe('appendDictation', () => {
  it('keeps the words as spoken', () => {
    expect(appendDictation('', ' paciente estável ')).toBe('paciente estável');
  });

  it('adds after what was written', () => {
    expect(appendDictation('AVC isquêmico. \n', 'disfagia leve')).toBe('AVC isquêmico. disfagia leve');
  });
});
