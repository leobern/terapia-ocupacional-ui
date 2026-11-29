import { ComponentFixture, TestBed } from '@angular/core/testing';

import { CheckboxComponent } from './checkbox.component';

describe('CheckboxComponent', () => {
  let fixture: ComponentFixture<CheckboxComponent>;
  const button = (): HTMLButtonElement =>
    (fixture.nativeElement as HTMLElement).querySelector('button') as HTMLButtonElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(CheckboxComponent);
    fixture.componentRef.setInput('ariaLabel', 'Fresubin Soya Fibre');
    fixture.detectChanges();
  });

  it('é um botão role=checkbox com o nome informado e começa desmarcado, sem ✓', () => {
    expect(button().getAttribute('role')).toBe('checkbox');
    expect(button().getAttribute('aria-label')).toBe('Fresubin Soya Fibre');
    expect(button().getAttribute('aria-checked')).toBe('false');
    expect(button().querySelector('ph-icon')).toBeNull();
  });

  it('marcado: aria-checked verdadeiro, classe e ✓', () => {
    fixture.componentRef.setInput('checked', true);
    fixture.detectChanges();

    expect(button().getAttribute('aria-checked')).toBe('true');
    expect(button().classList).toContain('checkbox--on');
    expect(button().querySelector('ph-icon')).not.toBeNull();
  });

  it('o clique pede o valor oposto e não borbulha', () => {
    const emitted: boolean[] = [];
    const parentClick = jasmine.createSpy('parentClick');

    fixture.componentInstance.toggled.subscribe(value => emitted.push(value));
    (fixture.nativeElement as HTMLElement).addEventListener('click', parentClick);
    button().click();

    expect(emitted).toEqual([true]);
    expect(parentClick).not.toHaveBeenCalled();
  });

  it('desabilitado não emite', () => {
    const emitted: boolean[] = [];

    fixture.componentInstance.toggled.subscribe(value => emitted.push(value));
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    button().click();

    expect(emitted).toEqual([]);
  });
});
