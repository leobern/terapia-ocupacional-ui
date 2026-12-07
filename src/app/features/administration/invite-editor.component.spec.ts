import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Role, SessionRoleReader } from '../../shared/auth/session-role';
import { AiAssistantService } from '../../shared/services/ai-assistant.service';
import { AssistantEditorController } from '../../shared/services/assistant-editor-controller.service';
import { ApiSpy, createApiSpy } from './administration.testing';
import { AdministrationApi } from './administration-api';
import { InviteEditorComponent } from './invite-editor.component';

describe('InviteEditorComponent', () => {
  let api: ApiSpy;
  let fixture: ComponentFixture<InviteEditorComponent>;
  let el: HTMLElement;
  let controller: AssistantEditorController;
  let invited: jasmine.Spy;
  let closePanel: jasmine.Spy;

  function setup(role: Role): void {
    api = createApiSpy();
    invited = jasmine.createSpy('invited');
    closePanel = jasmine.createSpy('closePanel');
    TestBed.configureTestingModule({
      imports: [InviteEditorComponent],
      providers: [
        { provide: AdministrationApi, useValue: api },
        { provide: SessionRoleReader, useValue: { read: (): Role => role } },
        { provide: AiAssistantService, useValue: { closePanel } },
      ],
    });
    controller = TestBed.inject(AssistantEditorController);
    fixture = TestBed.createComponent(InviteEditorComponent);
    fixture.componentRef.setInput('invited', invited);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  }

  async function settle(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function type(email: string): void {
    const input = el.querySelector('#invite-email') as HTMLInputElement;

    input.value = email;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function fill(email: string): void {
    type(email);
    (el.querySelector('.invite__check input') as HTMLInputElement).click();
    fixture.detectChanges();
  }

  const labels = (): string[] => (controller.active()?.actions() ?? []).map(a => a.label);
  const chips = (): string[] => Array.from(el.querySelectorAll('.invite__chip')).map(c => c.textContent?.trim() ?? '');
  const pick = (label: string): void =>
    (Array.from(el.querySelectorAll('.invite__chip')).find(c => c.textContent?.includes(label)) as HTMLElement).click();

  it('ADMIN vê todos os papéis e só os hospitais ativos', async () => {
    setup(Role.ADMIN);
    await settle();

    expect(chips()).toEqual(['Administrador', 'Gestor', 'Médico', 'Recepcionista', 'Terapeuta']);
    expect(el.querySelectorAll('.invite__check').length).toBe(1);
  });

  it('GESTOR não oferece Administrador nem Gestor', async () => {
    setup(Role.GESTOR);
    await settle();

    expect(chips()).toEqual(['Médico', 'Recepcionista', 'Terapeuta']);
  });

  it('"Enviar convite" só aparece com e-mail e valida ao enviar (e-mail, depois hospital)', async () => {
    setup(Role.ADMIN);
    await settle();

    expect(labels()).toEqual([]);
    type('x');

    expect(labels()).toEqual(['Enviar convite']);
    expect(controller.active()?.actions()[0].finish).toBeTrue();
    type('');
    controller.run('submit');
    fixture.detectChanges();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain('e-mail válido');
    type('novo@hsl.org');
    controller.run('submit');
    fixture.detectChanges();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain('ao menos um hospital');
    expect(api.invite).not.toHaveBeenCalled();
  });

  it('papel Administrador esconde os hospitais e envia sem vínculo', async () => {
    setup(Role.ADMIN);
    await settle();
    type('novo@hsl.org');
    pick('Administrador');
    fixture.detectChanges();

    expect(el.querySelector('.invite__check')).toBeNull();
    controller.run('submit');
    await settle();

    expect(api.invite).toHaveBeenCalledWith({
      email: 'novo@hsl.org',
      hospitalIds: [],
      papel: 'ADMIN',
      papelHospital: 'PROFISSIONAL',
    });
  });

  it('envia o convite, avisa a lista e mostra o link copiável', async () => {
    setup(Role.ADMIN);
    await settle();
    fill('novo@hsl.org');
    pick('Gestor');
    controller.run('submit');
    await settle();

    expect(api.invite).toHaveBeenCalledWith({
      email: 'novo@hsl.org',
      hospitalIds: [1],
      papel: 'GESTOR',
      papelHospital: 'GESTOR',
    });

    expect(invited).toHaveBeenCalledWith();
    expect(el.querySelector('[data-testid="invite-link"]')?.textContent).toContain('token=abc');
    expect(labels()).toEqual(['Convidar outra pessoa', 'Concluir']);
  });

  it('copia o link, permite convidar outra pessoa e conclui fechando o painel', async () => {
    setup(Role.ADMIN);
    const copy = spyOn(navigator.clipboard, 'writeText').and.resolveTo();

    await settle();
    fill('novo@hsl.org');
    controller.run('submit');
    await settle();
    (el.querySelector('.invite__copy') as HTMLElement).click();
    await settle();

    expect(copy).toHaveBeenCalledWith('https://x/invite?token=abc');
    expect(el.querySelector('.invite__copy')?.textContent).toContain('Link copiado');

    controller.run('another');
    await settle();

    expect(el.querySelector('#invite-email')).not.toBeNull();
    fill('outro@hsl.org');
    controller.run('submit');
    await settle();
    controller.run('close');

    expect(closePanel).toHaveBeenCalledWith();
  });

  it('quem já tinha conta só ganha o vínculo (sem link)', async () => {
    setup(Role.ADMIN);
    api.invite.and.resolveTo({
      email: 'rafael@hsl.org',
      emailEnviado: false,
      expiraEm: null,
      id: null,
      link: null,
      papel: 'MEDICO',
      vinculoDireto: true,
    });
    await settle();
    fill('rafael@hsl.org');
    controller.run('submit');
    await settle();

    expect(el.textContent).toContain('já tinha conta');
    expect(el.querySelector('[data-testid="invite-link"]')).toBeNull();
  });

  for (const [status, text] of [
    [409, 'convite pendente'],
    [403, 'não pode convidar'],
    [500, 'Não foi possível enviar'],
  ] as const) {
    it(`mostra o erro do HTTP ${status}`, async () => {
      setup(Role.ADMIN);
      api.invite.and.rejectWith({ status });
      await settle();
      fill('novo@hsl.org');
      controller.run('submit');
      await settle();

      expect(el.querySelector('[role="alert"]')?.textContent).toContain(text);
    });
  }

  it('avisa quando os hospitais não carregam e não envia sem estar válido', async () => {
    api = createApiSpy();
    api.listHospitals.and.rejectWith(new Error('x'));
    TestBed.configureTestingModule({
      imports: [InviteEditorComponent],
      providers: [
        { provide: AdministrationApi, useValue: api },
        { provide: SessionRoleReader, useValue: { read: (): Role => Role.ADMIN } },
        { provide: AiAssistantService, useValue: { closePanel: jasmine.createSpy('closePanel') } },
      ],
    });
    fixture = TestBed.createComponent(InviteEditorComponent);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await settle();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain('carregar os hospitais');
    TestBed.inject(AssistantEditorController).run('submit');

    expect(api.invite).not.toHaveBeenCalled();
  });

  it('marca e desmarca o hospital', async () => {
    setup(Role.ADMIN);
    await settle();
    const box = el.querySelector('.invite__check input') as HTMLInputElement;

    box.click();
    box.click();
    fixture.detectChanges();

    expect(box.checked).toBeFalse();
  });
});
