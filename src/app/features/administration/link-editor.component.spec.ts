import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AiAssistantService } from '../../shared/services/ai-assistant.service';
import { AssistantEditorController } from '../../shared/services/assistant-editor-controller.service';
import { AdminHospital } from './administration.models';
import { ApiSpy, createApiSpy, HOSPITAL } from './administration.testing';
import { AdministrationApi } from './administration-api';
import { LinkEditorComponent } from './link-editor.component';

describe('LinkEditorComponent', () => {
  let api: ApiSpy;
  let fixture: ComponentFixture<LinkEditorComponent>;
  let el: HTMLElement;
  let linked: jasmine.Spy;
  let closePanel: jasmine.Spy;

  const hospital = (over: Partial<AdminHospital>): AdminHospital => ({ ...HOSPITAL, ...over });

  async function settle(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function open(canAppointManager = true): Promise<void> {
    api = createApiSpy();
    api.listHospitals.and.resolveTo([
      hospital({ endereco: 'R', id: 2, nome: 'Hospital C' }),
      hospital({ ativo: false, endereco: null, id: 3, nome: 'Inativo' }),
      hospital({ id: 1, nome: 'Hospital A' }),
    ]);
    linked = jasmine.createSpy('linked');
    closePanel = jasmine.createSpy('closePanel');
    TestBed.configureTestingModule({
      imports: [LinkEditorComponent],
      providers: [
        { provide: AdministrationApi, useValue: api },
        { provide: AiAssistantService, useValue: { closePanel } },
      ],
    });
    fixture = TestBed.createComponent(LinkEditorComponent);
    fixture.componentRef.setInput('personId', 7);
    fixture.componentRef.setInput('linkedHospitalIds', [1]);
    fixture.componentRef.setInput('canAppointManager', canAppointManager);
    fixture.componentRef.setInput('linked', linked);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await settle();
  }

  const controller = (): AssistantEditorController => TestBed.inject(AssistantEditorController);
  const options = (): HTMLElement[] => Array.from(el.querySelectorAll('.panel-option'));

  it('lista só os hospitais ativos ainda sem vínculo; "Adicionar" só aparece com o hospital escolhido', async () => {
    await open();

    expect(options().map(o => o.textContent?.trim())).toEqual(['Hospital CR']);
    // O atalho verde só aparece depois de escolher o hospital.
    expect(controller().active()?.actions()).toEqual([]);
    options()[0].click();

    expect(controller().active()?.actions()).toEqual([{ finish: true, id: 'add', label: 'Adicionar' }]);
  });

  it('adiciona o hospital com o papel escolhido, avisa a tela e fecha o painel', async () => {
    await open();
    options()[0].click();
    (
      Array.from(el.querySelectorAll('.panel-chip')).find(c => c.textContent?.includes('Gestor')) as HTMLElement
    ).click();
    controller().run('add');
    await settle();

    expect(api.link).toHaveBeenCalledWith(7, 2, 'GESTOR');
    expect(linked).toHaveBeenCalledWith();
    expect(closePanel).toHaveBeenCalledWith();
  });

  it('só o administrador escolhe o papel no hospital', async () => {
    await open(false);

    expect(el.querySelector('.panel-chip')).toBeNull();
  });

  it('não adiciona sem hospital escolhido e mostra o erro da falha', async () => {
    await open();
    controller().run('add');
    fixture.detectChanges();

    expect(api.link).not.toHaveBeenCalled();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Escolha um hospital');
    options()[0].click();
    api.link.and.rejectWith({ status: 403 });
    controller().run('add');
    await settle();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain('não tem permissão');
    expect(closePanel).not.toHaveBeenCalled();
  });

  it('avisa quando os hospitais não carregam e quando não há nenhum disponível', async () => {
    api = createApiSpy();
    api.listHospitals.and.rejectWith(new Error('x'));
    TestBed.configureTestingModule({
      imports: [LinkEditorComponent],
      providers: [
        { provide: AdministrationApi, useValue: api },
        { provide: AiAssistantService, useValue: { closePanel: jasmine.createSpy('closePanel') } },
      ],
    });
    fixture = TestBed.createComponent(LinkEditorComponent);
    fixture.componentRef.setInput('personId', 7);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await settle();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain('carregar os hospitais');
    expect(el.textContent).toContain('Nenhum hospital disponível');
  });
});
