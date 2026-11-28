import { ComponentFixture, TestBed } from '@angular/core/testing';

import { type StateKind, stateKindOfError } from './state-kind';
import { type StateLayout, StateMessageComponent } from './state-message.component';

describe('stateKindOfError', () => {
  it('403 é sem acesso e 404 é não encontrado', () => {
    expect(stateKindOfError({ status: 403 }, true)).toBe('forbidden');
    expect(stateKindOfError({ status: 404 }, true)).toBe('notfound');
  });

  it('sem rede (status 0 ou navegador offline) é sem conexão', () => {
    expect(stateKindOfError({ status: 0 }, true)).toBe('offline');
    expect(stateKindOfError(null, false)).toBe('offline');
  });

  it('qualquer outro erro (500, objeto sem status, null com rede) é erro ao carregar', () => {
    expect(stateKindOfError({ status: 500 }, true)).toBe('error');
    expect(stateKindOfError(new Error('x'), true)).toBe('error');
    expect(stateKindOfError(undefined, true)).toBe('error');
  });

  it('sem informar a conexão usa a do navegador', () => {
    expect(stateKindOfError({ status: 500 })).toBe(navigator.onLine ? 'error' : 'offline');
  });
});

describe('StateMessageComponent', () => {
  let fixture: ComponentFixture<StateMessageComponent>;
  let el: HTMLElement;

  function show(kind: StateKind, inputs: Record<string, unknown> = {}, layout: StateLayout = 'page'): void {
    fixture = TestBed.createComponent(StateMessageComponent);
    fixture.componentRef.setInput('kind', kind);
    fixture.componentRef.setInput('layout', layout);
    Object.entries(inputs).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  }

  const title = (): string => el.querySelector('.state__title')?.textContent?.trim() ?? '';
  const button = (): HTMLButtonElement | null => el.querySelector('app-button button');

  it('erro: título com o substantivo, texto padrão e ação primária "Tentar novamente"', () => {
    show('error', { subject: 'os pacientes' });
    const action = jasmine.createSpy('action');

    fixture.componentInstance.action.subscribe(action);

    expect(title()).toBe('Não foi possível carregar os pacientes');
    expect(el.textContent).toContain('Tente novamente em alguns instantes.');
    expect(el.getAttribute('role') ?? el.querySelector('.state')?.getAttribute('role')).toBe('alert');
    expect(button()?.className).toContain('button--solid');
    button()?.click();

    expect(action).toHaveBeenCalledWith(undefined);
  });

  it('sem conexão e sem acesso têm texto padrão; sem acesso não tem ação', () => {
    show('offline');

    expect(title()).toBe('Sem conexão');
    expect(el.textContent).toContain('Verifique sua internet e tente novamente.');
    show('forbidden');

    expect(title()).toBe('Sem acesso');
    expect(button()).toBeNull();
    expect(el.querySelector('.state')?.getAttribute('role')).toBe('status');
  });

  it('busca e não encontrado usam ação outline; o vazio só tem ação quando informada', () => {
    show('search', { title: 'Nenhum paciente encontrado' });

    expect(button()?.className).toContain('button--outlined');
    show('notfound');

    expect(button()?.textContent).toContain('Voltar');
    show('empty', { title: 'Nenhum paciente para este dia', text: 'Cadastre um paciente.' });

    expect(button()).toBeNull();
    expect(el.textContent).toContain('Cadastre um paciente.');
    show('empty', { actionLabel: '+ Cadastrar paciente', title: 'Vazio' });

    expect(button()?.textContent).toContain('+ Cadastrar paciente');
    expect(button()?.className).toContain('button--solid');
  });

  it('ação escondida e ícone próprio', () => {
    show('error', { hideAction: true, icon: 'users-three' });

    expect(button()).toBeNull();
    expect(el.querySelector('.state__icon ph-icon i')?.className).toContain('ph-users-three');
  });

  it('empty sem texto não mostra o parágrafo', () => {
    show('empty', { title: 'Nada aqui' });

    expect(el.querySelector('.state__body')).toBeNull();
  });

  it('card ganha a classe do card e inline vira uma linha com a ação em texto', () => {
    show('empty', { title: 'Vazio' }, 'card');

    expect(el.querySelector('.state--card')).not.toBeNull();
    show('error', { subject: 'as mensagens' }, 'inline');
    const action = jasmine.createSpy('action');

    fixture.componentInstance.action.subscribe(action);

    expect(el.querySelector('.state--inline')).not.toBeNull();
    expect(el.querySelector('.state__inline-text')?.textContent).toContain('Não foi possível carregar as mensagens.');
    (el.querySelector('.state__inline-action') as HTMLElement).click();

    expect(action).toHaveBeenCalledWith(undefined);
    show('forbidden', {}, 'inline');

    expect(el.querySelector('.state__inline-action')).toBeNull();
    show('empty', { title: 'Nenhum profissional' }, 'inline');

    expect(el.querySelector('.state__inline-text')?.textContent?.trim()).toBe('Nenhum profissional');
  });
});
