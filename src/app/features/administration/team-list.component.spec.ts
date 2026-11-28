import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { Role, SessionRoleReader } from '../../shared/auth/session-role';
import { AiAssistantService } from '../../shared/services/ai-assistant.service';
import { ScreenActionsService } from '../../shared/services/screen-actions.service';
import { ApiSpy, createApiSpy, INVITED } from './administration.testing';
import { AdministrationApi } from './administration-api';
import { formatMoment, TeamListComponent } from './team-list.component';

describe('TeamListComponent', () => {
  let api: ApiSpy;
  let fixture: ComponentFixture<TeamListComponent>;
  let el: HTMLElement;
  let navigate: jasmine.Spy;

  async function settle(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function open(): Promise<void> {
    api = createApiSpy();
    TestBed.configureTestingModule({
      imports: [TeamListComponent],
      providers: [
        provideRouter([]),
        { provide: AdministrationApi, useValue: api },
        { provide: SessionRoleReader, useValue: { read: (): Role => Role.ADMIN } },
      ],
    });
    spyOn(TestBed.inject(AiAssistantService), 'openAction');
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(TeamListComponent);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await settle();
  }

  const rows = (): HTMLElement[] => Array.from(el.querySelectorAll('app-data-table tbody tr'));

  it('lista a equipe e conta os convites pendentes no subtítulo', async () => {
    await open();

    expect(rows().length).toBe(3);
    expect(el.textContent).toContain('3 pessoas · 1 convite pendente');
  });

  it('equipe vazia convida a primeira pessoa pelo estado vazio', async () => {
    await open();
    api.listTeam.and.resolveTo([]);
    await fixture.componentInstance.load();
    await settle();

    expect(el.textContent).toContain('Sua equipe ainda está vazia');
    (el.querySelector('app-state-message app-button button') as HTMLElement).click();
    const openAction = TestBed.inject(AiAssistantService).openAction as jasmine.Spy;
    const editor = openAction.calls.mostRecent().args[0].editor;

    expect(editor?.title).toBe('Convidar pessoa');
    api.listTeam.calls.reset();
    (editor?.inputs?.invited as () => void)();
    await settle();

    expect(api.listTeam).toHaveBeenCalledTimes(1);
  });

  it('registra o contexto e os atalhos da tela (Convidar pessoa)', async () => {
    await open();
    const screen = TestBed.inject(ScreenActionsService);

    expect(screen.actions().map(a => a.id)).toEqual(['invite-person']);
    expect(screen.actions()[0].editor?.title).toBe('Convidar pessoa');
    expect(screen.context()?.title).toContain('equipe');
  });

  it('não tem o botão Hospitais nem os filtros de situação', async () => {
    await open();

    expect(el.querySelector('.team__chip')).toBeNull();
    expect(Array.from(el.querySelectorAll('app-page-header app-button')).length).toBe(1);
  });

  it('busca sem acento e mostra o estado vazio com o convite quando nada é encontrado', async () => {
    await open();
    const search = el.querySelector('.team__search-header input') as HTMLInputElement;

    search.value = 'CÁRLA';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(rows().length).toBe(1);
    search.value = 'zzz';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(el.textContent).toContain('Nenhuma pessoa encontrada');
    expect(el.querySelector('app-state-message')).not.toBeNull();
    expect(el.querySelector('app-data-table')).toBeNull();
    (el.querySelector('app-state-message app-button button') as HTMLElement).click();
    fixture.detectChanges();

    // "Limpar busca" volta a lista inteira.
    expect(rows().length).toBe(3);
  });

  it('clicar no título da coluna ordena a tabela (e de novo inverte), como em Pacientes', async () => {
    await open();
    const names = (): string[] =>
      Array.from(el.querySelectorAll('app-data-table tbody tr')).map(
        r => r.querySelector('.team__name')?.textContent?.trim() ?? '',
      );
    const title = (label: string): HTMLElement =>
      Array.from(el.querySelectorAll<HTMLElement>('app-data-table .data-table__sort')).find(b =>
        b.textContent?.includes(label),
      ) as HTMLElement;
    const original = names();

    title('Pessoa').click();
    fixture.detectChanges();

    expect(names()).toEqual([...original].sort((a, b) => a.localeCompare(b, 'pt-BR')));
    title('Pessoa').click();
    fixture.detectChanges();

    expect(names()).toEqual([...original].sort((a, b) => b.localeCompare(a, 'pt-BR')));
    expect(el.querySelector('th[aria-sort="descending"]')).not.toBeNull();
    for (const label of ['Papel', 'Hospitais', 'E-mail', 'Último acesso', 'Convidado por', 'Situação']) {
      title(label).click();
      fixture.detectChanges();

      expect(names().length).toBe(original.length);
    }
  });

  it('abre o detalhe da pessoa pelo nome', async () => {
    await open();
    rows()[0].click();

    expect(navigate).toHaveBeenCalledWith(['/team', 7]);
  });

  it('convidado não abre detalhe', async () => {
    await open();
    api.listTeam.and.resolveTo([INVITED]);
    await fixture.componentInstance.load();
    await settle();
    rows()[0].click();

    expect(navigate).not.toHaveBeenCalled();
  });

  it('reenvia e cancela convites pela linha', async () => {
    await open();
    const row = rows().find(r => r.textContent?.includes('novo@hsl.org')) as HTMLElement;
    const [resend, cancel] = Array.from(row.querySelectorAll('.team__link')) as HTMLElement[];

    resend.click();
    await settle();
    cancel.click();
    await settle();

    expect(api.resendInvite).toHaveBeenCalledWith(9);
    expect(api.cancelInvite).toHaveBeenCalledWith(9);
  });

  it('mostra erro se a ação falhar', async () => {
    await open();
    api.cancelInvite.and.rejectWith(new Error('x'));
    const row = rows().find(r => r.textContent?.includes('novo@hsl.org')) as HTMLElement;

    (row.querySelectorAll('.team__link')[1] as HTMLElement).click();
    await settle();

    expect(el.textContent).toContain('Não foi possível concluir a ação');
  });

  it('mostra erro de carga e tenta de novo', async () => {
    api = createApiSpy();
    api.listTeam.and.rejectWith(new Error('x'));
    TestBed.configureTestingModule({
      imports: [TeamListComponent],
      providers: [
        provideRouter([]),
        { provide: AdministrationApi, useValue: api },
        { provide: SessionRoleReader, useValue: { read: (): Role => Role.ADMIN } },
      ],
    });
    fixture = TestBed.createComponent(TeamListComponent);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await settle();

    expect(el.textContent).toContain('Não foi possível carregar a equipe');

    api.listTeam.and.resolveTo([]);
    (el.querySelector('app-state-message app-button button') as HTMLElement).click();
    await settle();

    expect(el.textContent).toContain('Sua equipe ainda está vazia');
  });

  it('formata o último acesso como Hoje, Ontem ou dd/MM', () => {
    const now = new Date(2026, 10, 28, 12, 0);

    expect(formatMoment(new Date(2026, 10, 28, 8, 12), now)).toBe('Hoje, 08:12');
    expect(formatMoment(new Date(2026, 10, 27, 19, 3), now)).toBe('Ontem, 19:03');
    expect(formatMoment(new Date(2026, 10, 24, 10, 5), now)).toBe('24/11, 10:05');
  });

  it('abre o painel de convite pelo botão do cabeçalho', async () => {
    await open();
    (el.querySelectorAll('app-page-header app-button button')[0] as HTMLElement).click();
    fixture.detectChanges();

    const openAction = TestBed.inject(AiAssistantService).openAction as jasmine.Spy;

    expect(openAction).toHaveBeenCalledTimes(1);
    expect(openAction.calls.mostRecent().args[0].editor?.title).toBe('Convidar pessoa');
  });

  it('subtítulo no plural para vários convites pendentes', async () => {
    await open();
    api.listTeam.and.resolveTo([INVITED, { ...INVITED, conviteId: 10 }]);
    await fixture.componentInstance.load();
    await settle();

    expect(el.textContent).toContain('2 pessoas · 2 convites pendentes');
  });

  it('subtítulo no singular e rótulo de hospitais', async () => {
    await open();
    api.listTeam.and.resolveTo([{ ...INVITED, hospitais: [], situacao: 'ATIVO' }]);
    await fixture.componentInstance.load();
    await settle();

    expect(el.textContent).toContain('1 pessoa');
    expect(fixture.componentInstance.hospitalsLabel(INVITED)).toBe('—');
  });
});
