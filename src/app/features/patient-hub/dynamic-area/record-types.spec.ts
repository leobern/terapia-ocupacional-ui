import { matchType, normalizeName, RECORD_TYPES } from './record-types';

describe('matchType', () => {
  it('ignora acento, maiúscula e espaços nas pontas', () => {
    expect(normalizeName('  Glicêmia ')).toBe('glicemia');
    expect(matchType('  GLICÊMIA ')?.id).toBe('glycemia');
  });

  it('reconhece apelidos e o começo do nome a partir de 3 letras', () => {
    expect(matchType('hgt')?.id).toBe('glycemia');
    expect(matchType('Hábito int')?.id).toBe('bowel');
    expect(matchType('pan')?.id).toBe('calf');
  });

  it('não reconhece nomes curtos demais, vazios ou desconhecidos', () => {
    expect(matchType('gl')).toBeNull();
    expect(matchType('   ')).toBeNull();
    expect(matchType('Pressão arterial')).toBeNull();
  });

  it('só considera os tipos informados (o que o grupo já tem não é sugerido)', () => {
    expect(
      matchType(
        'Glicemia',
        RECORD_TYPES.filter(t => t.id !== 'glycemia'),
      ),
    ).toBeNull();
  });
});
