import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ComboFieldComponent } from './combo-field.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ComboFieldComponent],
  template: `<app-combo-field
    label="Especialidade"
    inputId="esp"
    placeholder="Digite"
    [error]="error()"
    [options]="options"
    [(value)]="value"
  />`,
})
class HostComponent {
  readonly options = ['Cardiologia', 'Nefrologia', 'Nutrologia', 'Clínica Médica'];
  readonly value = signal('');
  readonly error = signal('');
}

describe('ComboFieldComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const input = (): HTMLInputElement => root().querySelector('input') as HTMLInputElement;
  const options = (): string[] =>
    Array.from(root().querySelectorAll('.combo__option')).map(o => (o.textContent ?? '').trim());
  const type = (value: string): void => {
    input().value = value;
    input().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('fechado até focar; ao focar lista todas as opções', () => {
    expect(root().querySelector('.combo__list')).toBeNull();
    input().dispatchEvent(new Event('focus'));
    fixture.detectChanges();

    expect(options().length).toBe(4);
    expect(input().getAttribute('aria-expanded')).toBe('true');
  });

  it('filtra enquanto digita, sem acento nem caixa', () => {
    type('CLINICA');

    expect(options()).toEqual(['Clínica Médica']);
    type('nu');

    expect(options()).toEqual(['Nutrologia']);
    type('zzz');

    expect(options()).toEqual([]);
  });

  it('escolher uma opção grava o valor, mostra no campo e fecha a lista', () => {
    type('nefro');
    (root().querySelector('.combo__option') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(host.value()).toBe('Nefrologia');
    expect(input().value).toBe('Nefrologia');
    expect(root().querySelector('.combo__list')).toBeNull();
  });

  it('digitar de novo depois de escolher limpa o valor; Esc fecha a lista', () => {
    type('nefro');
    (root().querySelector('.combo__option') as HTMLButtonElement).click();
    fixture.detectChanges();
    type('card');

    expect(host.value()).toBe('');
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();

    expect(root().querySelector('.combo__list')).toBeNull();
  });

  it('mostra o erro em texto', () => {
    host.error.set('Escolha a especialidade.');
    fixture.detectChanges();

    expect(root().textContent).toContain('Escolha a especialidade.');
  });
});
