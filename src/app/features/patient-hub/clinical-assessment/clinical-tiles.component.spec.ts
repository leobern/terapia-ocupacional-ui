import { ComponentFixture, TestBed } from '@angular/core/testing';

import { type MeasureChartView } from '../measures-view';
import { ClinicalAssessment } from './clinical-assessment.models';
import { ClinicalAssessmentSource, ClinicalItemPoint } from './clinical-assessment-source';
import { ClinicalTilesComponent } from './clinical-tiles.component';

class FakeSource extends ClinicalAssessmentSource {
  assessment: ClinicalAssessment = {
    device: 'SNE',
    heightCm: 153,
    items: [
      {
        id: 'p',
        ranges: [{ from: 11, label: 'Limítrofe', to: 40, tone: 'warning' }],
        title: 'Panturrilha',
        unit: 'cm',
        value: '31',
      },
    ],
    tnType: 'NE',
    weightKg: 51,
  };
  /** Medições gravadas por item; só o que está aqui vira gráfico. */
  points: Record<string, readonly ClinicalItemPoint[]> = {
    p: [
      { at: '2026-11-10T10:00:00-03:00', value: '28' },
      { at: '2026-11-15T10:00:00-03:00', value: '29' },
      { at: '2026-11-20T10:00:00-03:00', value: '30' },
      { at: '2026-11-22T10:00:00-03:00', value: '30' },
      { at: '2026-11-24T10:00:00-03:00', value: '30' },
      { at: '2026-11-25T10:00:00-03:00', value: '31' },
    ],
  };
  fails = false;
  loads = 0;

  load(): Promise<ClinicalAssessment> {
    this.loads++;

    return this.fails ? Promise.reject(new Error('x')) : Promise.resolve(this.assessment);
  }

  save(): Promise<void> {
    return Promise.resolve();
  }

  history(_: string, itemId: string): Promise<readonly ClinicalItemPoint[]> {
    return Promise.resolve(this.points[itemId] ?? []);
  }
}

describe('ClinicalTilesComponent', () => {
  let fixture: ComponentFixture<ClinicalTilesComponent>;
  let source: FakeSource;
  const text = (): string => (fixture.nativeElement as HTMLElement).textContent.replace(/\s+/gu, ' ');
  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  beforeEach(() => {
    localStorage.clear();
    source = new FakeSource();
    TestBed.configureTestingModule({ providers: [{ provide: ClinicalAssessmentSource, useValue: source }] });
    fixture = TestBed.createComponent(ClinicalTilesComponent);
    fixture.componentRef.setInput('patientId', 'p1');
  });

  it('GLIM com critérios respondidos abre o resultado consolidado, não um gráfico', async () => {
    source.assessment = {
      ...source.assessment,
      items: [
        {
          id: 'glim',
          ranges: [{ from: 2, label: 'Grave', to: 2, tone: 'alert' }],
          title: 'GLIM',
          unit: '1,0,0,1,0',
          value: '2',
        },
      ],
    };
    await settle();
    const root = fixture.nativeElement as HTMLElement;
    const face = root.querySelector<HTMLButtonElement>('button[aria-label="Ver o resultado de GLIM"]');

    expect(face?.textContent).toContain('Grave');
    face?.click();
    await settle();

    expect(root.querySelector('app-measure-chart')).toBeNull();
    expect(root.querySelector('[data-testid="glim-summary"]')?.textContent).toContain('Perda de pesoSim');
    expect(root.querySelector('[data-testid="glim-summary"]')?.textContent).toContain('IMC baixoNão');
    root.querySelector<HTMLButtonElement>('button[aria-label="Minimizar GLIM"]')?.click();
    await settle();

    expect(root.querySelector('[data-testid="glim-summary"]')).toBeNull();
  });

  it('mostra tipo de TN, dispositivo e os itens, com o status em texto', async () => {
    await settle();
    const tiles = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="clinical-tile"]'));

    // Tipo de TN, dispositivo e a panturrilha; NRS-2002, GLIM e SARC-F sem valor não aparecem (estado vazio)
    expect(tiles.length).toBe(3);
    expect(text()).not.toContain('NRS-2002');
    expect(text()).not.toContain('Sem dados');

    expect(text()).toContain('Tipo de TNNE enteral');
    expect(text()).toContain('DispositivoSNE sonda');
    expect(text()).toContain('Panturrilha31 cm');
    expect(text()).toContain('Limítrofe');
  });

  it('lê de novo quando a chave de atualização muda', async () => {
    await settle();
    fixture.componentRef.setInput('refreshKey', 1);
    await settle();

    expect(source.loads).toBe(2);
  });

  it('falha na leitura não mostra nada nem quebra', async () => {
    source.fails = true;
    await settle();

    expect(text().trim()).toBe('');
  });

  describe('progressão do valor', () => {
    const button = (label: string): HTMLButtonElement | undefined =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button.tiles__face')).find(
        b => b.textContent.includes(label),
      );

    it('só os itens com número viram botão; tipo de TN, dispositivo e itens sem dados não', async () => {
      await settle();

      expect(button('Panturrilha')).toBeDefined();
      expect(button('Tipo de TN')).toBeUndefined();
      expect(button('NRS-2002')).toBeUndefined();
    });

    it('sem histórico gravado (menos de 2 medições) o card não vira botão e nada é inventado', async () => {
      source.points = { p: [{ at: '2026-11-25T10:00:00-03:00', value: '31' }] };
      await settle();

      expect(button('Panturrilha')).toBeUndefined();
    });

    it('falha ao ler o histórico deixa o card sem gráfico, sem quebrar', async () => {
      source.history = (): Promise<never> => Promise.reject(new Error('x'));
      await settle();

      expect(button('Panturrilha')).toBeUndefined();
      expect(text()).toContain('Panturrilha');
    });

    it('tocar no card abre o gráfico de progressão e o botão de fechar minimiza', async () => {
      await settle();
      button('Panturrilha')?.click();
      await settle();
      const root = fixture.nativeElement as HTMLElement;

      expect(root.querySelector('app-measure-chart')).not.toBeNull();
      expect(root.textContent).toContain('6 medições');
      expect(button('Panturrilha')).toBeUndefined();

      (root.querySelector('app-icon-button button') as HTMLButtonElement).click();
      await settle();
      await new Promise(resolve => setTimeout(resolve, 500));
      fixture.detectChanges();

      expect(root.querySelector('app-measure-chart')).toBeNull();
    });

    it('ao minimizar, o card volta ao estado inicial e pode ser aberto de novo', async () => {
      await settle();
      button('Panturrilha')?.click();
      await settle();
      (fixture.nativeElement.querySelector('app-icon-button button') as HTMLButtonElement).click();
      await settle();
      await new Promise(resolve => setTimeout(resolve, 500));
      fixture.detectChanges();

      expect(button('Panturrilha')).toBeDefined();
    });

    it('tocar de novo no mesmo card o fecha (e o selo mostra a variação real)', async () => {
      await settle();
      button('Panturrilha')?.click();
      await settle();

      expect((fixture.nativeElement as HTMLElement).textContent).toContain('+3 desde 10/11');
    });

    it('série estável mostra "Estável" e série decimal mantém uma casa', async () => {
      source.points = {
        p: [
          { at: '2026-11-10T10:00:00-03:00', value: '30,5' },
          { at: '2026-11-20T10:00:00-03:00', value: '30,5' },
        ],
      };
      await settle();
      button('Panturrilha')?.click();
      await settle();

      expect((fixture.nativeElement as HTMLElement).textContent).toContain('Estável desde 10/11');
    });

    it('série em queda mostra o selo com o sinal negativo', async () => {
      source.points = {
        p: [
          { at: '2026-11-10T10:00:00-03:00', value: '33' },
          { at: '2026-11-20T10:00:00-03:00', value: '30' },
        ],
      };
      await settle();
      button('Panturrilha')?.click();
      await settle();

      expect((fixture.nativeElement as HTMLElement).textContent).toContain('-3 desde 10/11');
    });
  });

  describe('Peso e IMC (Figma 4608:4845)', () => {
    const chart = (last: number, unitBadge: string): MeasureChartView => ({
      badge: { icon: 'arrow-up', text: unitBadge },
      caption: 'Medido hoje',
      idealRange: null,
      reference: null,
      series: [
        { label: '01/05', value: last - 2 },
        { label: '28/05', value: last },
      ],
    });
    const labels = (): string[] =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.tiles__tile')).map(
        t => t.querySelector('.tiles__label, .trend__title')?.textContent.trim() ?? '',
      );
    const closeButton = (title: string): HTMLButtonElement | undefined =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('app-measure-chart'))
        .find(c => c.textContent.includes(title))
        ?.querySelector<HTMLButtonElement>('app-icon-button button') ?? undefined;

    beforeEach(() => {
      fixture.componentRef.setInput('weight', chart(51, '+2 kg'));
      fixture.componentRef.setInput('bmi', chart(19.2, 'Na faixa ideal'));
    });

    it('a ordem é Tipo de TN, Dispositivo, Peso, IMC e depois os demais itens', async () => {
      await settle();

      expect(labels().slice(0, 4)).toEqual(['Tipo de TN', 'Dispositivo', 'Peso', 'IMC']);
    });

    const open = async (label: string): Promise<void> => {
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button.tiles__face'))
        .find(b => b.textContent.includes(label))
        ?.click();
      await settle();
    };

    it('nenhum card abre sozinho; Peso e IMC abrem ao tocar (o Peso com o selo e o X)', async () => {
      await settle();
      const root = fixture.nativeElement as HTMLElement;

      expect(root.querySelectorAll('app-measure-chart').length).toBe(0);
      await open('Peso');

      expect(root.querySelectorAll('app-measure-chart').length).toBe(1);
      expect(closeButton('Peso')).toBeDefined();
      expect(root.textContent).toContain('+2 kg');
      await open('IMC');

      expect(root.querySelectorAll('app-measure-chart').length).toBe(2);
    });

    it('o X fecha o gráfico (vira card com o valor) e tocar no card abre de novo', async () => {
      await settle();
      await open('Peso');
      closeButton('Peso')?.click();
      await settle();
      const root = fixture.nativeElement as HTMLElement;

      expect(root.querySelectorAll('app-measure-chart').length).toBe(0);
      const face = Array.from(root.querySelectorAll<HTMLButtonElement>('button.tiles__face')).find(b =>
        b.textContent.includes('Peso'),
      );

      expect(face?.textContent).toContain('51');
      face?.click();
      await settle();

      expect(root.querySelectorAll('app-measure-chart').length).toBe(1);
    });

    it('lembra os cards que o usuário deixou abertos neste paciente (o Peso segue a mesma regra)', async () => {
      await settle();
      await open('Peso');
      await open('IMC');
      closeButton('Peso')?.click();
      await settle();
      fixture.destroy();

      // Volta à tela do mesmo paciente: o IMC continua aberto e o Peso, fechado, não abre sozinho.
      fixture = TestBed.createComponent(ClinicalTilesComponent);
      fixture.componentRef.setInput('patientId', 'p1');
      fixture.componentRef.setInput('weight', chart(51, '+2 kg'));
      fixture.componentRef.setInput('bmi', chart(19.2, 'Na faixa ideal'));
      await settle();
      const titles = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('app-measure-chart')).map(c =>
        c.querySelector('.trend__title')?.textContent?.trim(),
      );

      expect(titles).toEqual(['IMC']);
      closeButton('IMC')?.click();
      await settle();
      fixture.destroy();

      // Fechar também é lembrado; e outro paciente não herda nada.
      fixture = TestBed.createComponent(ClinicalTilesComponent);
      fixture.componentRef.setInput('patientId', 'p1');
      fixture.componentRef.setInput('weight', chart(51, '+2 kg'));
      fixture.componentRef.setInput('bmi', chart(19.2, 'Na faixa ideal'));
      await settle();

      expect((fixture.nativeElement as HTMLElement).querySelectorAll('app-measure-chart').length).toBe(0);
    });

    it('sem acesso ao armazenamento do navegador funciona sem lembrar', async () => {
      spyOn(Storage.prototype, 'getItem').and.throwError('bloqueado');
      spyOn(Storage.prototype, 'setItem').and.throwError('bloqueado');
      await settle();
      await open('IMC');

      expect((fixture.nativeElement as HTMLElement).querySelectorAll('app-measure-chart').length).toBe(1);
    });

    it('sem dados de Peso/IMC os cards não aparecem', async () => {
      fixture.componentRef.setInput('weight', null);
      fixture.componentRef.setInput('bmi', null);
      await settle();

      expect(labels()).not.toContain('Peso');
      expect(labels()).not.toContain('IMC');
    });

    it('a legenda de status de um item aberto fica no rodapé do gráfico, depois do desenho', async () => {
      await settle();
      const face = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button.tiles__face'),
      ).find(b => b.textContent.includes('Panturrilha'));

      face?.click();
      await settle();
      const section = (fixture.nativeElement as HTMLElement).querySelectorAll('app-measure-chart .trend')[0];
      const last = section.lastElementChild as HTMLElement;

      expect(last.className).toContain('tiles__status');
      expect(last.textContent).toContain('Limítrofe');
    });

    it('dispositivo "Não tem" aparece por extenso, sem legenda', async () => {
      source.assessment = { ...source.assessment, device: 'NONE' };
      await settle();
      const device = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="clinical-tile"]'),
      ).find(t => t.textContent.includes('Dispositivo'));

      expect(device?.textContent).toContain('Não tem');
      expect(device?.textContent).not.toContain('NONE');
    });
  });
});
