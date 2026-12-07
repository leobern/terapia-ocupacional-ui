import { ComponentFixture, TestBed } from '@angular/core/testing';

import { NutritionFunctionalAssessment } from '../assessment/assessment.models';
import { AssessmentSource } from '../assessment/assessment-source';
import { NUTRITIONAL_FUNCTIONAL_FIELDS } from './nutritional-functional.models';
import { NutritionalFunctionalTilesComponent } from './nutritional-functional-tiles.component';

class FakeSource extends AssessmentSource {
  loads = 0;
  fails = false;
  latest: NutritionFunctionalAssessment | null = {
    previous: {},
    values: { calfCircumference: '31', calfSide: 'Direito', handgrip: '14' },
  };

  loadLatest(): Promise<NutritionFunctionalAssessment | null> {
    this.loads++;

    return this.fails ? Promise.reject(new Error('x')) : Promise.resolve(this.latest);
  }
}

describe('NutritionalFunctionalTilesComponent', () => {
  let fixture: ComponentFixture<NutritionalFunctionalTilesComponent>;
  let source: FakeSource;
  const text = (): string => (fixture.nativeElement as HTMLElement).textContent.replace(/\s+/gu, ' ');
  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  beforeEach(() => {
    source = new FakeSource();
    TestBed.configureTestingModule({ providers: [{ provide: AssessmentSource, useValue: source }] });
    fixture = TestBed.createComponent(NutritionalFunctionalTilesComponent);
    fixture.componentRef.setInput('patientId', 'p1');
  });

  it('não traz peso nem altura: só os itens fixos', () => {
    const ids = NUTRITIONAL_FUNCTIONAL_FIELDS.map(f => f.id);

    expect(ids).toEqual(['calfCircumference', 'armCircumference', 'indirectCalorimetry', 'handgrip', 'dysphagia']);
  });

  it('mostra o último valor com a unidade e o membro; item sem dado não aparece', async () => {
    await settle();
    const tiles = (fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="nutritional-tile"]');

    expect(tiles.length).toBe(2);
    expect(text()).toContain('Circunferência da panturrilha31 cm · Direito');
    expect(text()).toContain('Handgrip14 kgf');
    expect(text()).not.toContain('Risco de disfagia');
    expect(text()).not.toContain('Sem dados');
  });

  it('com permissão de edição, o card inteiro é clicável (clique, Enter e espaço) e diz qual campo', async () => {
    fixture.componentRef.setInput('interactive', true);
    const picked: string[] = [];

    fixture.componentInstance.tileClick.subscribe(id => picked.push(id));
    await settle();
    const tile = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
      '[data-testid="nutritional-tile"]',
    )[1];

    tile.click();
    tile.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    tile.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));

    expect(tile.getAttribute('role')).toBe('button');
    expect(picked).toEqual(['handgrip', 'handgrip', 'handgrip']);
  });

  it('sem permissão (leitura) o card não é botão nem emite', async () => {
    const picked: string[] = [];

    fixture.componentInstance.tileClick.subscribe(id => picked.push(id));
    await settle();
    const tile = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="nutritional-tile"]',
    ) as HTMLElement;

    tile.click();

    expect(tile.getAttribute('role')).toBeNull();
    expect(picked).toEqual([]);
  });

  it('sem avaliação anterior, nenhum card aparece', async () => {
    source.latest = null;
    await settle();

    expect((fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="nutritional-tile"]').length).toBe(0);
  });

  it('lê de novo quando a chave de atualização muda', async () => {
    await settle();
    fixture.componentRef.setInput('refreshKey', 1);
    await settle();

    expect(source.loads).toBe(2);
  });

  it('falha na leitura não quebra', async () => {
    source.fails = true;
    await settle();

    expect(text()).not.toContain('Sem dados');
  });
});
