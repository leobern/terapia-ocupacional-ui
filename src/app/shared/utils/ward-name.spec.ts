import { spokenWardName, wardName } from './ward-name';

describe('wardName', () => {
  it('writes the word "Ala" before a bare identifier', () => {
    expect(wardName(' 7 ')).toBe('Ala 7');
    expect(wardName('2B')).toBe('Ala 2B');
    expect(wardName('C')).toBe('Ala C');
  });

  it('keeps what is already written in full', () => {
    expect(wardName('Ala 7')).toBe('Ala 7');
    expect(wardName('Oncologia')).toBe('Oncologia');
    expect(wardName('')).toBe('');
  });
});

describe('spokenWardName', () => {
  it('puts back the word consumed by the extraction', () => {
    expect(spokenWardName('7')).toBe('Ala 7');
    expect(spokenWardName('Norte')).toBe('Ala Norte');
  });

  it('does not repeat the word', () => {
    expect(spokenWardName('ala Norte')).toBe('Ala Norte');
    expect(spokenWardName('bloco B')).toBe('bloco B');
    expect(spokenWardName('  ')).toBe('');
  });
});
