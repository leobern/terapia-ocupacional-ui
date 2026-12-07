import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { DropdownSelectComponent } from './dropdown-select.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DropdownSelectComponent],
  template: `<app-dropdown-select
    ariaLabel="Sexo"
    [boxed]="true"
    [disabled]="disabled()"
    [options]="['Feminino', 'Masculino']"
    [value]="value()"
    (valueChange)="value.set($event)"
  />`,
})
class HostComponent {
  readonly value = signal('');
  readonly disabled = signal(false);
}

describe('DropdownSelectComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const trigger = (): HTMLButtonElement => root().querySelector<HTMLButtonElement>('.dd__trigger') as HTMLButtonElement;
  const options = (): HTMLElement[] => Array.from(root().querySelectorAll<HTMLElement>('li[role="option"]'));
  const key = (el: HTMLElement, name: string): void => {
    el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: name }));
    fixture.detectChanges();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  it('fechado mostra o texto de apoio e, ao escolher, o valor', () => {
    expect(trigger().textContent).toContain('Selecione');
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    trigger().click();
    fixture.detectChanges();

    expect(options().map(o => o.textContent.trim())).toEqual(['Feminino', 'Masculino']);
    options()[1].click();
    fixture.detectChanges();

    expect(trigger().textContent).toContain('Masculino');
    expect(options().length).toBe(0);
  });

  it('o gatilho abre e fecha a lista; marca a opção escolhida', () => {
    fixture.componentInstance.value.set('Feminino');
    fixture.detectChanges();
    trigger().click();
    fixture.detectChanges();

    expect(options()[0].getAttribute('aria-selected')).toBe('true');
    trigger().click();
    fixture.detectChanges();

    expect(options().length).toBe(0);
  });

  it('Enter e espaço escolhem; Escape fecha sem escolher', () => {
    trigger().click();
    fixture.detectChanges();
    key(options()[0], 'Enter');

    expect(fixture.componentInstance.value()).toBe('Feminino');
    trigger().click();
    fixture.detectChanges();
    key(options()[1], ' ');

    expect(fixture.componentInstance.value()).toBe('Masculino');
    trigger().click();
    fixture.detectChanges();
    key(options()[0], 'Escape');

    expect(options().length).toBe(0);
    expect(fixture.componentInstance.value()).toBe('Masculino');
  });

  it('outra tecla na opção não faz nada', () => {
    trigger().click();
    fixture.detectChanges();
    key(options()[0], 'a');

    expect(options().length).toBe(2);
  });

  it('desabilitado não abre', () => {
    fixture.componentInstance.disabled.set(true);
    fixture.detectChanges();
    trigger().click();
    fixture.detectChanges();

    expect(options().length).toBe(0);
  });

  it('clicar fora fecha a lista', () => {
    trigger().click();
    fixture.detectChanges();
    document.body.click();
    fixture.detectChanges();

    expect(options().length).toBe(0);
  });
});
