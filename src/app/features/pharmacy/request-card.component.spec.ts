import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FormulaRequest } from './formulas.models';
import { RequestCardComponent } from './request-card.component';

const REQUEST: FormulaRequest = {
  authorHasPhoto: false,
  authorId: null,
  authorName: 'Filippa Martins',
  authorSpecialty: 'Nutricionista',
  createdAt: new Date().toISOString(),
  description: 'Fresubin Energy 1.5 Drink, sabor baunilha',
  id: '1',
  status: 'PENDENTE',
};

describe('RequestCardComponent', () => {
  let fixture: ComponentFixture<RequestCardComponent>;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(RequestCardComponent);
    fixture.componentRef.setInput('request', REQUEST);
    fixture.detectChanges();
  });

  it('mostra quem pediu, a especialidade com a hora, a etiqueta Inclusão e a fórmula pedida', () => {
    expect(el().querySelector('.request-card__name')?.textContent).toBe('Filippa Martins');
    expect(el().querySelector('.request-card__meta')?.textContent).toContain('Nutricionista · Hoje, ');
    expect(el().querySelector('.request-card__tag')?.textContent).toBe('Inclusão');
    expect(el().querySelector('.request-card__text')?.textContent).toBe('Fresubin Energy 1.5 Drink, sabor baunilha');
    expect(el().querySelector('.request-card__open ph-icon')).not.toBeNull();
  });

  it('sem especialidade mostra "Não informada"', () => {
    fixture.componentRef.setInput('request', { ...REQUEST, authorSpecialty: null });
    fixture.detectChanges();

    expect(el().querySelector('.request-card__meta')?.textContent).toContain('Não informada · ');
  });

  it('o card inteiro é um botão que abre o pedido', () => {
    const opened = jasmine.createSpy('opened');

    fixture.componentInstance.opened.subscribe(opened);
    (el().querySelector('button') as HTMLButtonElement).click();

    expect(opened).toHaveBeenCalledTimes(1);
    expect(el().querySelector('button')?.getAttribute('aria-label')).toContain('Fresubin Energy');
  });
});
