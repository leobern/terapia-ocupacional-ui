import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { type EditableRange, StatusRangesEditorComponent } from './status-ranges-editor.component';

describe('StatusRangesEditorComponent', () => {
  let fixture: ComponentFixture<StatusRangesEditorComponent>;
  let emitted: readonly EditableRange[] | null;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const one: EditableRange = { from: '0', id: 3, label: 'Baixa', to: '69', tone: 'alert' };
  const render = (ranges: readonly EditableRange[]): void => {
    fixture.componentRef.setInput('ranges', ranges);
    fixture.detectChanges();
  };
  const input = (label: string, value: string): void => {
    const field = el().querySelector<HTMLInputElement>(`[aria-label="${label}"]`) as HTMLInputElement;

    field.value = value;
    field.dispatchEvent(new Event('input'));
  };

  beforeEach(() => {
    emitted = null;
    fixture = TestBed.createComponent(StatusRangesEditorComponent);
    fixture.componentInstance.rangesChange.subscribe(value => (emitted = value));
  });

  it('sem faixas mostra só o botão de adicionar; adicionar cria uma faixa vermelha com id novo', () => {
    render([]);
    (el().querySelector('.ranges__add') as HTMLButtonElement).click();

    expect(emitted).toEqual([{ from: '', id: 1, label: '', to: '', tone: 'alert' }]);

    render([one]);
    (el().querySelector('.ranges__add') as HTMLButtonElement).click();

    expect(emitted?.at(-1)?.id).toBe(4);
  });

  it('edita nome e limites e remove a faixa', () => {
    render([one]);
    input('Nome do status', 'Hipoglicemia');

    expect(emitted?.[0].label).toBe('Hipoglicemia');
    input('Valor inicial da faixa', '1');

    expect(emitted?.[0].from).toBe('1');
    input('Valor final da faixa', '60');

    expect(emitted?.[0].to).toBe('60');
    (el().querySelector('app-icon-button') as HTMLElement).click();

    expect(emitted).toEqual([]);
  });

  it('o seletor de cor abre, troca a cor e fecha; tocar no fundo ou de novo no ponto também fecha', () => {
    render([one]);
    const dot = (): HTMLButtonElement => el().querySelector('.ranges__dot--button') as HTMLButtonElement;

    dot().click();
    fixture.detectChanges();

    expect(el().querySelectorAll('[data-testid="clinical-tone"]').length).toBeGreaterThan(1);

    dot().click();
    fixture.detectChanges();

    expect(el().querySelector('.ranges__palette')).toBeNull();

    dot().click();
    fixture.detectChanges();
    (el().querySelector('.ranges__scrim') as HTMLElement).click();
    fixture.detectChanges();

    expect(el().querySelector('.ranges__palette')).toBeNull();

    dot().click();
    fixture.detectChanges();
    (el().querySelector('[data-testid="clinical-tone"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(emitted?.[0].tone).not.toBe('alert');
    expect(el().querySelector('.ranges__palette')).toBeNull();
  });

  it('remover a faixa com o seletor aberto fecha o seletor', () => {
    render([one]);
    (el().querySelector('.ranges__dot--button') as HTMLButtonElement).click();
    fixture.detectChanges();
    (el().querySelector('app-icon-button') as HTMLElement).click();
    fixture.detectChanges();

    expect(el().querySelector('.ranges__palette')).toBeNull();
  });
});
