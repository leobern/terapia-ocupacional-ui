import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Role, SessionRoleReader } from '../../shared/auth/session-role';
import { AiAssistantService } from '../../shared/services/ai-assistant.service';
import { ScreenActionsService } from '../../shared/services/screen-actions.service';
import { ApiSpy, createApiSpy, HOSPITAL } from './administration.testing';
import { AdministrationApi } from './administration-api';
import { HospitalAdminComponent } from './hospital-admin.component';

describe('HospitalAdminComponent', () => {
  let api: ApiSpy;
  let fixture: ComponentFixture<HospitalAdminComponent>;
  let el: HTMLElement;

  async function settle(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function open(role: Role = Role.ADMIN): Promise<void> {
    api = createApiSpy();
    TestBed.configureTestingModule({
      imports: [HospitalAdminComponent],
      providers: [
        { provide: AdministrationApi, useValue: api },
        { provide: SessionRoleReader, useValue: { read: (): Role => role } },
      ],
    });
    spyOn(TestBed.inject(AiAssistantService), 'openAction');
    fixture = TestBed.createComponent(HospitalAdminComponent);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await settle();
  }

  const items = (): HTMLElement[] => Array.from(el.querySelectorAll('.hospitals__item'));
  const rows = (): HTMLElement[] => Array.from(el.querySelectorAll('app-data-table tbody tr'));
  const link = (item: HTMLElement, label: string): HTMLElement =>
    Array.from(item.querySelectorAll('.hospitals__link')).find(l => l.textContent?.includes(label)) as HTMLElement;

  function type(selector: string, value: string): void {
    const input = el.querySelector(selector) as HTMLInputElement;

    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  it('lista os hospitais com pessoas, pacientes e gestor', async () => {
    await open();

    expect(items().length).toBe(2);
    expect(el.textContent).toContain('2 hospitais · 1 inativo');
    expect(items()[0].textContent).toContain('2 pessoas · 3 pacientes · Gestor: Paula Andrade');
    expect(items()[1].textContent).toContain('Sem endereço');
    expect(items()[1].textContent).toContain('Sem gestor');
  });

  it('subtítulo no plural para vários inativos e edita hospital sem endereço', async () => {
    await open();
    api.listHospitals.and.resolveTo([
      { ...HOSPITAL, ativo: false, endereco: null, id: 4 },
      { ...HOSPITAL, ativo: false, endereco: null, id: 5, nome: 'Outro' },
    ]);
    await fixture.componentInstance.load();
    await settle();

    expect(el.textContent).toContain('2 hospitais · 2 inativos');
  });

  it('desktop: usa a tabela do sistema, com situação, data de cadastro e edição pela linha (ADMIN)', async () => {
    await open();

    expect(rows().length).toBe(2);
    expect(rows()[0].textContent).toContain('Hospital A');
    expect(rows()[1].textContent).toContain('Sem gestor');
    expect(rows()[1].textContent).toContain('Reativar');
    const openAction = TestBed.inject(AiAssistantService).openAction as jasmine.Spy;

    rows()[0].click();

    expect(openAction.calls.mostRecent().args[0].editor.title).toBe('Editar hospital');
    (rows()[0].querySelector('app-icon-button button') as HTMLElement).click();

    expect(openAction).toHaveBeenCalledTimes(2);
    (rows()[0].querySelector('.hospitals__link') as HTMLElement).click();
    await settle();

    expect(api.setHospitalActive).toHaveBeenCalledWith(1, false);
  });

  it('atalhos: só o ADMIN tem "Cadastrar hospital"', async () => {
    await open();

    expect(
      TestBed.inject(ScreenActionsService)
        .actions()
        .map(a => a.id),
    ).toEqual(['hospital-form']);
    TestBed.resetTestingModule();
    await open(Role.GESTOR);

    expect(TestBed.inject(ScreenActionsService).actions()).toEqual([]);
  });

  it('clicar no título da coluna ordena os hospitais', async () => {
    await open();
    const first = (): string => rows()[0].textContent ?? '';
    const title = (label: string): HTMLElement =>
      Array.from(el.querySelectorAll<HTMLElement>('app-data-table .data-table__sort')).find(b =>
        b.textContent?.includes(label),
      ) as HTMLElement;

    title('Hospital').click();
    fixture.detectChanges();

    expect(first()).toContain('Hospital A');
    title('Hospital').click();
    fixture.detectChanges();

    expect(first()).not.toContain('Hospital A');
    for (const label of ['Endereço', 'Pessoas', 'Gestor', 'Pacientes ativos', 'Cadastrado em', 'Situação']) {
      title(label).click();
      fixture.detectChanges();

      expect(rows().length).toBe(2);
    }
  });

  it('GESTOR vê a tabela sem editar nem inativar', async () => {
    await open(Role.GESTOR);
    rows()[0].click();

    expect(rows()[0].querySelector('.hospitals__link')).toBeNull();
    expect(rows()[0].querySelector('app-icon-button')).toBeNull();
    expect(TestBed.inject(AiAssistantService).openAction as jasmine.Spy).not.toHaveBeenCalled();
  });

  it('busca pelo nome', async () => {
    await open();
    type('.hospitals__search-header input', 'b');
    fixture.detectChanges();

    expect(items().length).toBe(1);
  });

  it('só o ADMIN cadastra, edita e inativa', async () => {
    await open(Role.GESTOR);

    expect(el.querySelector('app-page-header app-button')).toBeNull();
    expect(el.querySelector('.hospitals__actions')).toBeNull();
  });

  it('abre o cadastro conversacional pelo CTA e a edição pelo link', async () => {
    await open();
    const openAction = TestBed.inject(AiAssistantService).openAction as jasmine.Spy;

    (el.querySelector('app-page-header app-button button') as HTMLElement).click();
    link(items()[0], 'Editar').click();

    const [create, edit] = openAction.calls.allArgs().map(args => args[0].editor);

    expect(create?.title).toBe('Cadastrar hospital');
    expect(create?.inputs?.hospital).toBeNull();
    expect(edit?.title).toBe('Editar hospital');
    expect((edit?.inputs?.hospital as { nome: string }).nome).toBe('Hospital A');
    (edit?.inputs?.saved as () => void)();
    await settle();

    expect(api.listHospitals).toHaveBeenCalledTimes(2);
  });

  it('inativa e reativa', async () => {
    await open();
    link(items()[0], 'Inativar').click();
    await settle();
    link(items()[1], 'Reativar').click();
    await settle();

    expect(api.setHospitalActive.calls.allArgs()).toEqual([
      [1, false],
      [2, true],
    ]);
  });

  it('avisa quando o hospital tem pacientes ou quando falha', async () => {
    await open();
    api.setHospitalActive.and.rejectWith({ status: 422 });
    link(items()[0], 'Inativar').click();
    await settle();

    expect(el.textContent).toContain('com pacientes não pode ser inativado');

    api.setHospitalActive.and.rejectWith({ status: 500 });
    link(items()[0], 'Inativar').click();
    await settle();

    expect(el.textContent).toContain('Não foi possível alterar o hospital');
  });

  it('mostra erro de carga e tenta de novo; subtítulo no singular', async () => {
    api = createApiSpy();
    api.listHospitals.and.rejectWith(new Error('x'));
    TestBed.configureTestingModule({
      imports: [HospitalAdminComponent],
      providers: [
        { provide: AdministrationApi, useValue: api },
        { provide: SessionRoleReader, useValue: { read: (): Role => Role.ADMIN } },
      ],
    });
    spyOn(TestBed.inject(AiAssistantService), 'openAction');
    fixture = TestBed.createComponent(HospitalAdminComponent);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await settle();

    expect(el.textContent).toContain('Não foi possível carregar os hospitais');

    api.listHospitals.and.resolveTo([HOSPITAL]);
    (el.querySelector('app-state-message app-button button') as HTMLElement).click();
    await settle();

    expect(el.textContent).toContain('1 hospital');
    api.listHospitals.and.resolveTo([]);
    await fixture.componentInstance.load();
    await settle();

    expect(el.textContent).toContain('Nenhum hospital cadastrado');
    (el.querySelector('app-state-message app-button button') as HTMLElement).click();
    const openAction = TestBed.inject(AiAssistantService).openAction as jasmine.Spy;

    expect(openAction.calls.mostRecent().args[0].editor.title).toBe('Cadastrar hospital');
  });
});
