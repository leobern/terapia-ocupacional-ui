import { ComponentFixture, TestBed } from '@angular/core/testing';

import { SwitchComponent } from './switch.component';

describe('SwitchComponent', () => {
  let fixture: ComponentFixture<SwitchComponent>;
  const button = (): HTMLButtonElement =>
    (fixture.nativeElement as HTMLElement).querySelector('button') as HTMLButtonElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(SwitchComponent);
    fixture.componentRef.setInput('ariaLabel', 'Padronizar Dianutri');
    fixture.detectChanges();
  });

  it('é um botão role=switch com o nome informado e começa desligado', () => {
    expect(button().getAttribute('role')).toBe('switch');
    expect(button().getAttribute('aria-label')).toBe('Padronizar Dianutri');
    expect(button().getAttribute('aria-checked')).toBe('false');
    expect(button().classList).not.toContain('switch--on');
  });

  it('ligado: aria-checked verdadeiro e classe de ligado', () => {
    fixture.componentRef.setInput('checked', true);
    fixture.detectChanges();

    expect(button().getAttribute('aria-checked')).toBe('true');
    expect(button().classList).toContain('switch--on');
  });

  it('o clique pede o valor oposto e não borbulha para a linha', () => {
    const emitted: boolean[] = [];
    const parentClick = jasmine.createSpy('parentClick');

    fixture.componentInstance.toggled.subscribe(value => emitted.push(value));
    (fixture.nativeElement as HTMLElement).addEventListener('click', parentClick);
    button().click();
    fixture.componentRef.setInput('checked', true);
    fixture.detectChanges();
    button().click();

    expect(emitted).toEqual([true, false]);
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
