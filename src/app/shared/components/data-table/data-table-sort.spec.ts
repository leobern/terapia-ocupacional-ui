import { DataTableSort } from './data-table-sort';

interface Row {
  readonly name: string;
  readonly age: number | null;
}

describe('DataTableSort', () => {
  const rows: Row[] = [
    { age: 40, name: 'Érica' },
    { age: null, name: 'bruno' },
    { age: 25, name: 'Ana' },
  ];
  const values = {
    age: (r: Row): number | null => r.age,
    name: (r: Row): string => r.name,
  };
  let sort: DataTableSort<Row>;

  beforeEach(() => {
    sort = new DataTableSort<Row>();
  });

  const names = (): string[] => sort.apply(rows, values).map(r => r.name);

  it('sem coluna escolhida (ou sem leitor) mantém a ordem original', () => {
    expect(names()).toEqual(['Érica', 'bruno', 'Ana']);
    sort.toggle('desconhecida');

    expect(names()).toEqual(['Érica', 'bruno', 'Ana']);
  });

  it('clicar no título ordena crescente, sem acento nem caixa; clicar de novo inverte', () => {
    sort.toggle('name');

    expect(names()).toEqual(['Ana', 'bruno', 'Érica']);
    sort.toggle('name');

    expect(sort.dir()).toBe('desc');
    expect(names()).toEqual(['Érica', 'bruno', 'Ana']);
  });

  it('número ordena como número e vazio vai sempre para o fim; nova coluna volta a crescente', () => {
    sort.toggle('age');

    expect(names()).toEqual(['Ana', 'Érica', 'bruno']);
    sort.toggle('age');

    expect(names()).toEqual(['Érica', 'Ana', 'bruno']);
    sort.toggle('name');

    expect(sort.dir()).toBe('asc');
    expect(sort.key()).toBe('name');
  });

  it('dois vazios empatam', () => {
    sort.toggle('age');

    expect(
      sort
        .apply(
          [
            { age: null, name: 'a' },
            { age: null, name: 'b' },
          ],
          values,
        )
        .map(r => r.name),
    ).toEqual(['a', 'b']);
  });
});
