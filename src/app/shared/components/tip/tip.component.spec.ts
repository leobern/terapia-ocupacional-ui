import { ComponentFixture, TestBed } from '@angular/core/testing';

import { capShortcuts, finishLast, TipComponent } from './tip.component';

describe('TipComponent', () => {
  function render(inputs: { primary?: boolean; finish?: boolean }): ComponentFixture<TipComponent> {
    const fixture = TestBed.createComponent(TipComponent);

    fixture.componentRef.setInput('label', 'Salvar paciente');
    Object.entries(inputs).forEach(([key, value]) => fixture.componentRef.setInput(key, value));
    fixture.detectChanges();

    return fixture;
  }

  it('o chip comum é outline e sem ícone', () => {
    const el = render({}).nativeElement as HTMLElement;

    expect(el.querySelector('.tip')?.className).toBe('tip');
    expect(el.querySelector('ph-icon')).toBeNull();
  });

  it('finalizar cadastro: verde com ✓, empurrado para a direita, e não fica azul mesmo marcado como primary', () => {
    const fixture = render({ finish: true, primary: true });
    const el = fixture.nativeElement as HTMLElement;
    const button = el.querySelector('.tip') as HTMLElement;

    expect(button.classList).toContain('tip--finish');
    expect(button.classList).not.toContain('tip--primary');
    expect(el.querySelector('ph-icon')).not.toBeNull();
    expect(el.classList).toContain('tip-host--finish');
    expect(button.textContent?.trim()).toBe('Salvar paciente');
  });

  it('primary sem finish segue azul', () => {
    const button = render({ primary: true }).nativeElement.querySelector('.tip') as HTMLElement;

    expect(button.classList).toContain('tip--primary');
  });

  it('finishLast põe o chip de finalizar por último e mantém a ordem dos demais', () => {
    const actions = [{ id: 'save', finish: true }, { id: 'a' }, { id: 'b' }];

    expect(finishLast(actions).map(action => action.id)).toEqual(['a', 'b', 'save']);
  });
});

describe('capShortcuts', () => {
  it('limita só as opções comuns e mantém sempre o azul (pular) e o verde (salvar), nessa ordem', () => {
    const list = [
      { finish: true, id: 'save' },
      { id: 'a' },
      { id: 'b' },
      { id: 'c' },
      { id: 'd' },
      { id: 'skip', primary: true },
    ];

    expect(capShortcuts(list, 3).map(x => x.id)).toEqual(['a', 'b', 'c', 'skip', 'save']);
  });
});
