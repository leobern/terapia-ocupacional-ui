import { ComponentFixture, TestBed } from '@angular/core/testing';

import { SearchFieldComponent } from './search-field.component';

describe('SearchFieldComponent', () => {
  let fixture: ComponentFixture<SearchFieldComponent>;
  let el: HTMLElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(SearchFieldComponent);
    fixture.componentRef.setInput('placeholder', 'Buscar fórmula');
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  it('mostra a lupa, o texto de apoio e usa-o como rótulo acessível', () => {
    const input = el.querySelector('input') as HTMLInputElement;

    expect(el.querySelector('ph-icon')).not.toBeNull();
    expect(input.placeholder).toBe('Buscar fórmula');
    expect(input.getAttribute('aria-label')).toBe('Buscar fórmula');
  });

  it('prefere o rótulo acessível informado', () => {
    fixture.componentRef.setInput('ariaLabel', 'Buscar paciente');
    fixture.detectChanges();

    expect((el.querySelector('input') as HTMLInputElement).getAttribute('aria-label')).toBe('Buscar paciente');
  });

  it('devolve o que foi digitado pelo value e mostra o valor recebido', () => {
    const input = el.querySelector('input') as HTMLInputElement;

    input.value = 'ana';
    input.dispatchEvent(new Event('input'));

    expect(fixture.componentInstance.value()).toBe('ana');
    fixture.componentRef.setInput('value', 'bruno');
    fixture.detectChanges();

    expect(input.value).toBe('bruno');
  });
});
