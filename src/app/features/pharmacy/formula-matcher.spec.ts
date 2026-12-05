import { findInCatalog, matchFormulas, splitFormulaNames } from './formula-matcher';
import { Formula } from './formulas.models';

const formula = (id: string, name: string, manufacturer: string | null = null): Formula => ({
  category: 'enteral',
  fiber: null,
  gluten: null,
  id,
  kcalPerMl: 1,
  lactose: null,
  manufacturer,
  name,
  packaging: null,
  presentation: null,
  proteinPerMl: null,
  route: null,
  standardized: false,
  sucrose: null,
  unit: 'ml',
});

describe('formula-matcher', () => {
  const catalog = [
    formula('1', 'Diben®', 'Fresenius Kabi'),
    formula('2', 'Diben® 1.5 kcal HP', 'Fresenius Kabi'),
    formula('3', 'Fresubin® Original', 'Fresenius Kabi'),
    formula('4', 'Nutrição Enteral 1.0'),
  ];
  const ids = (text: string): string[][] => matchFormulas(text, catalog).map(m => m.candidates.map(c => c.id));

  it('separa por linha, ponto e vírgula e vírgula, sem quebrar o decimal nem repetir', () => {
    expect(splitFormulaNames('Diben 1,5\nFresubin, Diben 1,5; ;Nutren')).toEqual(['Diben 1,5', 'Fresubin', 'Nutren']);
  });

  it('nome idêntico (sem ®, acento ou maiúscula) vem primeiro, seguido das variantes', () => {
    expect(ids('diben')).toEqual([['1', '2']]);
    const reversed = matchFormulas('diben', [...catalog].reverse());

    expect(reversed[0].candidates.map(c => c.id)).toEqual(['1', '2']);
    expect(ids('nutricao enteral 1,0')).toEqual([['4']]);
  });

  it('nome parcial devolve as opções, e ignora as palavras do pedido', () => {
    expect(ids('padronizar a fórmula Dib 1,5')).toEqual([['2']]);
    expect(ids('Fresenius')).toEqual([['1', '2', '3']]);
  });

  it('número não casa pela metade e o que não existe vem sem opções', () => {
    expect(ids('Diben 1')).toEqual([[]]);
    expect(ids('Peptamen')).toEqual([[]]);
  });
});

describe('findInCatalog', () => {
  const catalog = [formula('1', 'Diben®', 'Fresenius Kabi'), formula('2', 'Fresubin® Original', 'Fresenius Kabi')];
  const hits = (text: string): [string[], string[]] => {
    const found = findInCatalog(text, catalog);

    return [found.exact.map(f => f.id), found.similar.map(f => f.id)];
  };

  it('mesmo nome, com ou sem o fabricante, é o que já existe', () => {
    expect(hits('fresubin original')).toEqual([['2'], []]);
    expect(hits('Fresubin Original Fresenius Kabi')).toEqual([['2'], []]);
  });

  it('nome parcial ou com detalhes a mais vira parecida', () => {
    expect(hits('Fresubin')).toEqual([[], ['2']]);
    expect(hits('Diben 2.0 sabor baunilha')).toEqual([[], ['1']]);
  });

  it('com vários nomes no mesmo pedido, confere cada um', () => {
    expect(hits(['FRESUBIN ORIGINAL', 'Peptamen'].join(String.fromCharCode(10)))).toEqual([['2'], []]);
    expect(hits('Peptamen, Diben')).toEqual([['1'], []]);
  });

  it('o que não existe, ou texto vazio, não acha nada', () => {
    expect(hits('Peptamen')).toEqual([[], []]);
    expect(hits('  ')).toEqual([[], []]);
  });
});
