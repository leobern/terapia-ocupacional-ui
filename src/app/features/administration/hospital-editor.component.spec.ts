import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AiAssistantService } from '../../shared/services/ai-assistant.service';
import { AssistantEditorController } from '../../shared/services/assistant-editor-controller.service';
import { ApiSpy, createApiSpy, HOSPITAL } from './administration.testing';
import { AdministrationApi } from './administration-api';
import { HospitalEditorComponent } from './hospital-editor.component';

describe('HospitalEditorComponent', () => {
  let api: ApiSpy;
  let fixture: ComponentFixture<HospitalEditorComponent>;
  let el: HTMLElement;
  let saved: jasmine.Spy;
  let closePanel: jasmine.Spy;
  let openAction: jasmine.Spy;

  function open(hospital: typeof HOSPITAL | null = null): void {
    api = createApiSpy();
    saved = jasmine.createSpy('saved');
    closePanel = jasmine.createSpy('closePanel');
    openAction = jasmine.createSpy('openAction');
    TestBed.configureTestingModule({
      imports: [HospitalEditorComponent],
      providers: [
        { provide: AdministrationApi, useValue: api },
        { provide: AiAssistantService, useValue: { closePanel, openAction } },
      ],
    });
    fixture = TestBed.createComponent(HospitalEditorComponent);
    fixture.componentRef.setInput('hospital', hospital);
    fixture.componentRef.setInput('saved', saved);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  }

  async function settle(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function type(selector: string, value: string): void {
    const input = el.querySelector(selector) as HTMLInputElement;

    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  const run = (): void => TestBed.inject(AssistantEditorController).run('save');
  const label = (): string | undefined =>
    TestBed.inject(AssistantEditorController)
      .active()
      ?.actions()
      .find(a => a.id === 'save')?.label;

  it('cadastra um hospital, avisa a lista e fecha o painel', async () => {
    open();

    expect(label()).toBeUndefined();
    type('#hospital-name', '  Hospital Novo ');

    expect(label()).toBe('Cadastrar hospital');
    type('#hospital-address', ' Rua 1 ');
    run();
    await settle();

    expect(api.createHospital).toHaveBeenCalledWith('Hospital Novo', 'Rua 1');
    expect(saved).toHaveBeenCalledWith();
    expect(closePanel).toHaveBeenCalledWith();
  });

  it('edita um hospital já com os dados preenchidos', async () => {
    open(HOSPITAL);

    expect(label()).toBeUndefined();
    expect((el.querySelector('#hospital-name') as HTMLInputElement).value).toBe('Hospital A');
    type('#hospital-name', 'Hospital A2');

    expect(label()).toBe('Salvar hospital');
    run();
    await settle();

    expect(api.updateHospital).toHaveBeenCalledWith(1, 'Hospital A2', 'Rua das Palmeiras, 1200');
  });

  it('hospital sem endereço abre com o endereço vazio', () => {
    open({ ...HOSPITAL, endereco: null });

    expect((el.querySelector('#hospital-address') as HTMLInputElement).value).toBe('');
  });

  it('exige o nome e traduz o conflito de nome e a falha', async () => {
    open();
    run();
    await settle();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Informe o nome');

    type('#hospital-name', HOSPITAL.nome);
    api.createHospital.and.rejectWith({ status: 409 });
    run();
    await settle();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Já existe um hospital');

    api.createHospital.and.rejectWith({ status: 500 });
    run();
    await settle();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Não foi possível salvar');
    expect(closePanel).not.toHaveBeenCalled();
  });

  it('na edição, alterar só o endereço (ou apagar um endereço vazio) mostra o atalho de salvar', () => {
    open({ ...HOSPITAL, endereco: null });

    expect(label()).toBeUndefined();
    type('#hospital-address', 'Rua Nova, 5');

    expect(label()).toBe('Salvar hospital');
  });

  it('ao editar, o chip "Parâmetros clínicos" abre o editor dos parâmetros do hospital; no cadastro novo não existe', () => {
    open();

    expect(
      TestBed.inject(AssistantEditorController)
        .active()
        ?.actions()
        .map(a => a.id),
    ).toEqual([]);
    fixture.destroy();
    TestBed.resetTestingModule();
    open(HOSPITAL);
    const controller = TestBed.inject(AssistantEditorController);

    expect(
      controller
        .active()
        ?.actions()
        .map(a => a.id),
    ).toEqual(['params']);
    controller.run('params');

    const action = openAction.calls.mostRecent().args[0];

    expect(action.id).toBe('clinical-params');
    expect(action.editor.inputs.hospitalId).toBe(HOSPITAL.id);
  });
});
