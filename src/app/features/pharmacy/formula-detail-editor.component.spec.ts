import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FormulaDetailEditorComponent } from './formula-detail-editor.component';
import { Formula } from './formulas.models';

const FORMULA: Formula = {
  category: 'enteral',
  fiber: true,
  gluten: false,
  id: 'enteral-1',
  kcalPerMl: 1.03,
  lactose: null,
  manufacturer: 'Danone',
  name: 'Dianutri',
  packaging: null,
  presentation: 'Líquido',
  proteinPerMl: 0.039,
  route: 'Sonda',
  standardized: false,
  sucrose: null,
  unit: 'ml',
};

describe('FormulaDetailEditorComponent', () => {
  let fixture: ComponentFixture<FormulaDetailEditorComponent>;
  let el: HTMLElement;
  let toggle: jasmine.Spy<(formula: Formula) => Promise<void>>;
  const formula = signal<Formula | undefined>(FORMULA);

  const text = (): string => el.textContent.replace(/\s+/gu, ' ');

  beforeEach(() => {
    formula.set(FORMULA);
    toggle = jasmine.createSpy('toggle').and.resolveTo();
    TestBed.configureTestingModule({
      imports: [FormulaDetailEditorComponent],
    });
    fixture = TestBed.createComponent(FormulaDetailEditorComponent);
    fixture.componentRef.setInput('formulaOf', () => formula());
    fixture.componentRef.setInput('hospitalName', 'Hospital São Lucas');
    fixture.componentRef.setInput('toggle', toggle);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  it('mostra composição, restrições (N/A e Sem informação) e o hospital', () => {
    expect(text()).toContain('Composição');
    expect(text()).toContain('Enterais');
    expect(text()).toContain('Danone');
    expect(text()).toContain('kcal por mL1,03');
    expect(text()).toContain('Proteína por mL0,039 g');
    expect(text()).toContain('EmbalagemN/A');
    expect(text()).toContain('FibraSim');
    expect(text()).toContain('GlútenNão');
    expect(text()).toContain('LactoseSem informação');
    expect(text()).toContain('Hospital São Lucas');
    expect(text()).toContain('Não aparece na prescrição deste hospital.');
  });

  it('fórmula em g mostra as densidades por g', () => {
    formula.set({ ...FORMULA, unit: 'g' });
    fixture.detectChanges();

    expect(text()).toContain('kcal por g');
  });

  it('o switch pede a troca de padronização e acompanha a fórmula atual', () => {
    const button = el.querySelector('app-switch button') as HTMLButtonElement;

    button.click();

    expect(toggle).toHaveBeenCalledWith(FORMULA);

    formula.set({ ...FORMULA, standardized: true });
    fixture.detectChanges();

    expect(button.getAttribute('aria-checked')).toBe('true');
    expect(text()).toContain('Disponível na prescrição deste hospital.');
  });

  it('sem poder alterar (offline), o switch fica desabilitado', () => {
    fixture.componentRef.setInput('canChange', () => false);
    fixture.detectChanges();

    expect((el.querySelector('app-switch button') as HTMLButtonElement).disabled).toBeTrue();
  });

  it('se a fórmula some, não há o que alterar', () => {
    formula.set(undefined);
    fixture.detectChanges();
    (fixture.componentInstance as unknown as { change(): void }).change();

    expect(el.querySelector('.detail')).toBeNull();
    expect(toggle).not.toHaveBeenCalled();
  });
});
