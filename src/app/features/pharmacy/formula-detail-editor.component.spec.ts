import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AssistantEditorController } from '../../shared/services/assistant-editor-controller.service';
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
  let correct: jasmine.Spy<(formula: Formula) => void>;
  const controller = (): AssistantEditorController => TestBed.inject(AssistantEditorController);
  const chips = (): string[] => (controller().active()?.actions() ?? []).map(action => action.label);
  const chip = (label: string): void => {
    controller().run((controller().active()?.actions() ?? []).find(action => action.label === label)?.id ?? 'x');
  };
  const formula = signal<Formula | undefined>(FORMULA);

  const text = (): string => el.textContent.replace(/\s+/gu, ' ');

  beforeEach(() => {
    formula.set(FORMULA);
    toggle = jasmine.createSpy('toggle').and.resolveTo();
    correct = jasmine.createSpy('correct');
    TestBed.configureTestingModule({
      imports: [FormulaDetailEditorComponent],
    });
    fixture = TestBed.createComponent(FormulaDetailEditorComponent);
    fixture.componentRef.setInput('formulaOf', () => formula());
    fixture.componentRef.setInput('hospitalName', 'Hospital São Lucas');
    fixture.componentRef.setInput('toggle', toggle);
    fixture.componentRef.setInput('correct', correct);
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
    expect(text()).toContain('Disponível na prescriçãoNão');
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
    expect(text()).toContain('Disponível na prescriçãoSim');
  });

  it('os chips são Pedir correção e Padronizar/Despadronizar e executam as ações', () => {
    expect(chips()).toEqual(['Pedir correção dos dados', 'Padronizar']);
    chip('Pedir correção dos dados');

    expect(correct).toHaveBeenCalledWith(FORMULA);
    chip('Padronizar');

    expect(toggle).toHaveBeenCalledWith(FORMULA);

    formula.set({ ...FORMULA, standardized: true });
    fixture.detectChanges();

    expect(chips()).toEqual(['Pedir correção dos dados', 'Despadronizar']);
  });

  it('offline o chip de padronizar não age; sem fórmula nenhum chip age', () => {
    fixture.componentRef.setInput('canChange', () => false);
    chip('Padronizar');

    expect(toggle).not.toHaveBeenCalled();
    formula.set(undefined);
    chip('Pedir correção dos dados');

    expect(correct).not.toHaveBeenCalled();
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
