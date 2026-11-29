import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { AiAssistantService } from '../../shared/services/ai-assistant.service';
import { type FormSubmitError, ScreenActionsService } from '../../shared/services/screen-actions.service';
import { HospitalContextService } from '../home/hospital-context.service';
import { LinkedHospitalsReader } from '../home/linked-hospitals';
import { UnreadNotificationsReader } from '../home/unread-notifications-reader';
import { FormulaDetailEditorComponent } from './formula-detail-editor.component';
import { FormulasApi } from './formulas-api';
import { PharmacyComponent } from './pharmacy.component';
import { ProvisionalFormulasApi } from './provisional-formulas-api';

class TwoHospitals extends LinkedHospitalsReader {
  read(): Promise<readonly { id: number; name: string }[]> {
    return Promise.resolve([
      { id: 1, name: 'Hospital A' },
      { id: 2, name: 'Hospital B' },
    ]);
  }
}

describe('PharmacyComponent', () => {
  let fixture: ComponentFixture<PharmacyComponent>;
  let api: ProvisionalFormulasApi;

  const text = (): string => fixture.nativeElement.textContent as string;
  const buttons = (): HTMLButtonElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll('app-data-table app-switch button'));
  const on = (): number => buttons().filter(b => b.getAttribute('aria-checked') === 'true').length;
  /** Liga o switch da linha e confirma no diálogo "Padronizar esta fórmula?". */
  const confirmDialogButton = (label: string): HTMLButtonElement | undefined =>
    Array.from(document.querySelectorAll<HTMLButtonElement>('app-confirm-dialog app-button button')).find(b =>
      b.textContent.includes(label),
    );
  const settle = async (): Promise<void> => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const turnOn = async (index: number): Promise<void> => {
    buttons()[index].click();
    fixture.detectChanges();
    confirmDialogButton('Padronizar')?.click();
    await settle();
  };

  beforeEach(async () => {
    api = new ProvisionalFormulasApi();
    await TestBed.configureTestingModule({
      imports: [PharmacyComponent],
      providers: [
        { provide: LinkedHospitalsReader, useClass: TwoHospitals },
        { provide: FormulasApi, useValue: api },
        { provide: UnreadNotificationsReader, useValue: { countUnread: (): Promise<number> => Promise.resolve(3) } },
      ],
    }).compileComponents();
    await TestBed.inject(HospitalContextService).load();
    fixture = TestBed.createComponent(PharmacyComponent);
    fixture.detectChanges();
    await settle();
  });

  it('mostra o catálogo na tabela do sistema, com busca, CTAs e restrições', () => {
    const headers = Array.from(fixture.nativeElement.querySelectorAll('app-data-table th')).map(el =>
      (el as HTMLElement).textContent?.trim(),
    );

    for (const label of [
      'Fórmula',
      'Fabricante',
      'Categoria',
      'kcal/mL',
      'Proteína g/mL',
      'Via',
      'Restrições',
      'Padronizar',
    ]) {
      expect(headers.join('|')).toContain(label);
    }

    expect(text()).toContain('Enterais');
    expect(text()).toContain('Sem glúten');
    expect(text()).toContain('/g');
    expect(fixture.nativeElement.querySelector('app-search-field')).not.toBeNull();
    expect(text()).toContain('Padronizar por lista');
    expect(text()).not.toContain('Vegetariano');
  });

  it('a busca filtra por nome ou fabricante e mostra o estado de busca sem resultado', async () => {
    const field = fixture.nativeElement.querySelector('app-search-field input') as HTMLInputElement;
    const before = buttons().length;

    field.value = 'hipercalórica';
    field.dispatchEvent(new Event('input'));
    await settle();

    expect(buttons().length).toBeGreaterThan(0);
    expect(buttons().length).toBeLessThan(before);

    field.value = 'zzzz inexistente';
    field.dispatchEvent(new Event('input'));
    await settle();

    expect(text()).toContain('Nenhuma fórmula encontrada');
    (fixture.nativeElement.querySelector('app-state-message app-button button') as HTMLButtonElement).click();
    await settle();

    expect(buttons().length).toBe(before);
  });

  it('o subtítulo conta as fórmulas e as padronizadas', async () => {
    expect(text()).toContain('0 padronizadas');
    await turnOn(0);

    expect(text()).toContain('1 padronizadas');
  });

  it('a linha abre o detalhe da fórmula no painel conversacional', async () => {
    const assistant = TestBed.inject(AiAssistantService);

    spyOn(assistant, 'openAction');
    (fixture.nativeElement.querySelector('app-data-table .data-table__tr td') as HTMLElement).click();
    const call = (assistant.openAction as jasmine.Spy<AiAssistantService['openAction']>).calls.mostRecent().args[0];

    expect(call.id).toBe('formula-detail');
    expect(call.compact).toBeTrue();
    expect(call.editor?.component).toBe(FormulaDetailEditorComponent);
    const inputs = call.editor?.inputs as {
      canChange: () => boolean;
      formulaOf: () => { name: string } | undefined;
      toggle: (f: unknown) => Promise<void>;
    };

    expect(inputs.canChange()).toBeTrue();
    expect(inputs.formulaOf()?.name).toBe(call.editor?.title as string);
    await inputs.toggle((await api.list(1))[0]);
    fixture.detectChanges();
    confirmDialogButton('Padronizar')?.click();
    await settle();

    expect(on()).toBe(1);
  });

  it('"Padronizar por lista" no cabeçalho abre a mesma ação dos atalhos', () => {
    const assistant = TestBed.inject(AiAssistantService);

    spyOn(assistant, 'openAction');
    const button = Array.from(fixture.nativeElement.querySelectorAll('app-page-header app-button button')).find(el =>
      (el as HTMLElement).textContent?.includes('Padronizar por lista'),
    ) as HTMLButtonElement;

    button.click();

    expect((assistant.openAction as jasmine.Spy).calls.mostRecent().args[0].id).toBe('standardize-list');
  });

  it('cada coluna ordenável ordena pelo título (e clicar de novo inverte)', async () => {
    const headerButtons = (): HTMLButtonElement[] =>
      Array.from(fixture.nativeElement.querySelectorAll('app-data-table th button'));
    const names = (): string[] =>
      Array.from(fixture.nativeElement.querySelectorAll('app-data-table .data-table__tr td:first-child')).map(el =>
        (el as HTMLElement).textContent.trim(),
      );

    for (const index of [0, 1, 2, 3, 4, 5, 6]) {
      headerButtons()[index]?.click();
      fixture.detectChanges();
    }
    headerButtons()[0].click();
    await settle();
    const ascending = names();

    headerButtons()[0].click();
    await settle();

    expect(names()).toEqual([...ascending].reverse());
  });

  it('"Pedir correção dos dados" abre uma camada derivada com Voltar para o detalhe da fórmula', () => {
    const assistant = TestBed.inject(AiAssistantService);

    spyOn(assistant, 'openAction');
    (fixture.nativeElement.querySelector('app-data-table .data-table__tr td') as HTMLElement).click();
    const detail = (assistant.openAction as jasmine.Spy<AiAssistantService['openAction']>).calls.mostRecent().args[0];
    const inputs = detail.editor?.inputs as { correct: (formula: unknown) => void; formulaOf: () => unknown };

    inputs.correct(inputs.formulaOf());
    const correction = (assistant.openAction as jasmine.Spy<AiAssistantService['openAction']>).calls.mostRecent()
      .args[0];

    expect(correction.id).toBe('correct-formula');
    expect(correction.parent?.id).toBe('formula-detail');
  });

  it('no celular a lista compacta abre o detalhe e tem o seu switch', async () => {
    const assistant = TestBed.inject(AiAssistantService);

    spyOn(assistant, 'openAction');
    (fixture.nativeElement.querySelector('.pharmacy__item-main') as HTMLButtonElement).click();
    (fixture.nativeElement.querySelector('.pharmacy__list app-switch button') as HTMLButtonElement).click();
    fixture.detectChanges();
    confirmDialogButton('Padronizar')?.click();
    await settle();

    expect((assistant.openAction as jasmine.Spy).calls.mostRecent().args[0].id).toBe('formula-detail');
    expect(on()).toBe(1);
  });

  describe('confirmar antes de padronizar', () => {
    it('ligar o switch abre o diálogo com o nome da fórmula e o hospital; cancelar não grava', async () => {
      spyOn(api, 'setStandardized').and.callThrough();
      buttons()[0].click();
      fixture.detectChanges();
      const dialog = document.querySelector('app-confirm-dialog') as HTMLElement;

      expect(dialog.textContent).toContain('Padronizar esta fórmula?');
      expect(dialog.textContent).toContain('passará a aparecer na prescrição do Hospital A');
      expect(dialog.textContent).toContain('Você pode desmarcar depois.');
      confirmDialogButton('Cancelar')?.click();
      await settle();

      expect(api.setStandardized).not.toHaveBeenCalled();
      expect(on()).toBe(0);
    });

    it('confirmar grava; desligar é direto, sem diálogo', async () => {
      await turnOn(0);

      expect(on()).toBe(1);
      buttons()[0].click();
      fixture.detectChanges();

      expect(confirmDialogButton('Padronizar')?.closest('[popover]')?.matches(':popover-open') ?? false).toBeFalse();
      await settle();

      expect(on()).toBe(0);
    });
  });

  it('confirmar sem fórmula pendente não grava nada', async () => {
    spyOn(api, 'setStandardized');
    (fixture.componentInstance as unknown as { confirmStandardize(): void }).confirmStandardize();
    await settle();

    expect(api.setStandardized).not.toHaveBeenCalled();
  });

  describe('pedidos de inclusão (cards e painel)', () => {
    const cards = (): HTMLElement[] =>
      Array.from(fixture.nativeElement.querySelectorAll('.pharmacy__requests app-request-card'));
    const openRequestInputs = (): {
      canDecide: boolean;
      decide: (request: unknown, include: boolean) => Promise<void>;
      request: { id: string; description: string };
    } => {
      const assistant = TestBed.inject(AiAssistantService);

      if (!jasmine.isSpy(assistant.openAction)) {
        spyOn(assistant, 'openAction');
      }
      cards()[0].querySelector<HTMLElement>('button.request-card')?.click();

      return (assistant.openAction as jasmine.Spy<AiAssistantService['openAction']>).calls.mostRecent().args[0].editor
        ?.inputs as never;
    };

    beforeEach(async () => {
      const send = (
        TestBed.inject(ScreenActionsService)
          .actions()
          .find(action => action.id === 'standardize-list')?.editor?.inputs as {
          request: (description: string) => Promise<void>;
        }
      ).request;

      await send('Fresubin Energy 1.5 Drink');
      await send('Módulo de proteína hidrolisada');
      await settle();
    });

    it('mostra um card por pedido, com a etiqueta Inclusão, e não há botão secundário no cabeçalho', () => {
      expect(cards().length).toBe(2);
      expect(cards()[0].textContent).toContain('Módulo de proteína hidrolisada');
      expect(cards()[0].querySelector('.request-card__tag')?.textContent).toBe('Inclusão');
      expect(fixture.nativeElement.querySelector('app-page-header').textContent).not.toContain('Pedidos de inclusão');
    });

    it('o gestor decide: o painel conversacional abre com as decisões habilitadas', () => {
      expect(openRequestInputs().canDecide).toBeTrue();
    });

    it('incluir ou não incluir grava a decisão, avisa na tela e tira o card', async () => {
      const inputs = openRequestInputs();

      await inputs.decide(inputs.request, true);
      await settle();

      expect(text()).toContain('Pedido aceito. A equipe Conductia faz o cadastro da fórmula.');
      expect(cards().length).toBe(1);

      const second = openRequestInputs();

      await second.decide(second.request, false);
      await settle();

      expect(text()).toContain('Pedido registrado como não incluído.');
      expect(cards().length).toBe(0);
    });

    it('offline ou sem hospital a decisão é recusada', async () => {
      const inputs = openRequestInputs();

      window.dispatchEvent(new Event('offline'));
      await settle();

      await expectAsync(inputs.decide(inputs.request, true)).toBeRejected();
    });
  });

  describe('padronizar por lista e pedidos', () => {
    const actions = (): ScreenActionsService => TestBed.inject(ScreenActionsService);
    const listInputs = (): {
      initialText: string;
      request: (description: string) => Promise<void>;
      standardize: (ids: readonly string[]) => Promise<readonly string[]>;
    } =>
      actions()
        .actions()
        .find(a => a.id === 'standardize-list')?.editor?.inputs as never;

    it('padroniza várias de uma vez e devolve o nome das que falharam', async () => {
      const save = api.setStandardized.bind(api);

      spyOn(api, 'setStandardized').and.callFake((hospital, id, value) =>
        id === 'enteral-2' ? Promise.reject(new Error('falhou')) : save(hospital, id, value),
      );

      const failed = await listInputs().standardize(['enteral-1', 'enteral-2']);

      await settle();

      expect(failed).toEqual(['Fórmula hipercalórica com fibras']);
      expect(on()).toBe(1);
    });

    it('o pedido enviado confirma na tela e entra na lista', async () => {
      expect(text()).not.toContain('Pedidos de inclusão');

      await listInputs().request('Peptamen');
      await settle();

      expect(text()).toContain('Pedido enviado. A equipe Conductia faz o cadastro da fórmula.');
      expect(text()).toContain('Pedidos de inclusão');
      expect(text()).toContain('Peptamen');
      expect(text()).toContain('Inclusão');
      expect(text()).toContain('Hoje, ');
    });

    it('nomes escritos no assistente abrem a busca; áudio ainda não é entendido', async () => {
      const assistant = TestBed.inject(AiAssistantService);

      spyOn(assistant, 'openAction');
      const open = assistant.openAction as jasmine.Spy<AiAssistantService['openAction']>;
      const handler = actions().commandHandler();

      await handler?.({ kind: 'text', text: 'Diben' });

      expect(open.calls.mostRecent().args[0].id).toBe('standardize-list');
      expect(open.calls.mostRecent().args[0].editor?.inputs?.['initialText']).toBe('Diben');
      await expectAsync(handler?.({ audio: new Blob(), kind: 'audio' }) as Promise<void>).toBeRejected();
    });
  });

  it('o switch padroniza e desmarca na hora', async () => {
    expect(buttons()[0].getAttribute('role')).toBe('switch');
    await turnOn(0);

    expect(buttons()[0].getAttribute('aria-checked')).toBe('true');

    buttons()[0].click();
    await settle();

    expect(on()).toBe(0);
  });

  it('provisório: o editor da prescrição só recebe as fórmulas padronizadas do hospital', async () => {
    expect(await api.listStandardizedForPatient('p1', 1)).toEqual([]);

    await api.setStandardized(1, 'enteral-1', true);

    expect((await api.listStandardizedForPatient('p1', 1)).map(f => f.id)).toEqual(['enteral-1']);
    expect(await api.listStandardizedForPatient('p1', 2)).toEqual([]);
  });

  it('a padronização do hospital A não afeta o B', async () => {
    await api.setStandardized(1, 'enteral-1', true);

    expect((await api.list(1)).find(f => f.id === 'enteral-1')?.standardized).toBe(true);
    expect((await api.list(2)).find(f => f.id === 'enteral-1')?.standardized).toBe(false);
  });

  it('offline: desabilita as ações, avisa em texto e mantém o catálogo', async () => {
    window.dispatchEvent(new Event('offline'));
    await settle();

    expect(text()).toContain('Sem conexão');
    expect(buttons().every(b => b.disabled)).toBe(true);
    expect(text()).toContain('Enterais');

    window.dispatchEvent(new Event('online'));
    await settle();

    expect(buttons().some(b => b.disabled)).toBe(false);
  });

  it('ignora o toggle offline', async () => {
    window.dispatchEvent(new Event('offline'));
    spyOn(api, 'setStandardized');
    const formula = (await api.list(1))[0];

    await (fixture.componentInstance as unknown as { toggle(f: unknown): Promise<void> }).toggle(formula);

    expect(api.setStandardized).not.toHaveBeenCalled();
  });

  it('falha ao salvar mostra erro e preserva o estado', async () => {
    spyOn(api, 'setStandardized').and.rejectWith(new Error('x'));
    await turnOn(0);

    expect(text()).toContain('Não foi possível salvar');
    expect(buttons()[0].getAttribute('aria-checked')).toBe('false');
  });

  it('erro de carga mostra texto e permite tentar de novo', async () => {
    spyOn(api, 'list').and.rejectWith(new Error('x'));
    await (fixture.componentInstance as unknown as { load(): Promise<void> }).load();
    fixture.detectChanges();

    expect(text()).toContain('Não foi possível carregar o catálogo de fórmulas');
    (api.list as jasmine.Spy).and.callThrough();

    (fixture.nativeElement.querySelector('app-state-message app-button button') as HTMLButtonElement).click();
    await settle();

    expect(text()).toContain('Enterais');
  });

  it('catálogo vazio mostra texto', async () => {
    spyOn(api, 'list').and.resolveTo([]);
    await (fixture.componentInstance as unknown as { load(): Promise<void> }).load();
    fixture.detectChanges();

    expect(text()).toContain('Nenhuma fórmula cadastrada');
  });

  describe('Solicitar fórmula (US-009-2-02)', () => {
    const action = (): { form?: { submit(values: Record<string, string>): Promise<void> | void } } | undefined =>
      TestBed.inject(ScreenActionsService)
        .actions()
        .find(a => a.id === 'request-formula') as never;

    it('oferece a ação nos atalhos com um formulário de descrição obrigatória', () => {
      const registered = TestBed.inject(ScreenActionsService)
        .actions()
        .find(a => a.id === 'request-formula');

      expect(registered?.label).toBe('Solicitar fórmula');
      expect(registered?.form?.fields.map(f => [f.id, f.required])).toEqual([['description', true]]);
    });

    it('registra o pedido para o hospital atual, sem aprovação automática', async () => {
      await action()?.form?.submit({ description: '  Fórmula hipercalórica Z  ' });

      expect(api.requests).toEqual([
        jasmine.objectContaining({ description: 'Fórmula hipercalórica Z', hospitalId: 1 }),
      ]);
    });

    it('rejeita descrição vazia e mantém o formulário aberto', async () => {
      await expectAsync(Promise.resolve(action()?.form?.submit({ description: '   ' }))).toBeRejected();

      expect(api.requests).toEqual([]);
    });

    it('rejeita quando a API falha, para o formulário manter as respostas', async () => {
      spyOn(api, 'requestFormula').and.rejectWith(new Error('x'));

      await expectAsync(Promise.resolve(action()?.form?.submit({ description: 'Z' }))).toBeRejected();
    });

    it('não pede o que já está no catálogo', async () => {
      const submit = action()?.form?.submit;

      await expectAsync(Promise.resolve(submit?.({ description: 'espessante' }))).toBeRejectedWithError(
        /Já está no catálogo: Espessante/,
      );
      await expectAsync(Promise.resolve(submit?.({ description: 'espessante' }))).toBeRejected();

      expect(api.requests).toEqual([]);
    });

    it('do que já existe oferece padronizar ali mesmo, e não depois de padronizada', async () => {
      const submit = action()?.form?.submit;
      const assistant = TestBed.inject(AiAssistantService);

      spyOn(assistant, 'openAction');
      const open = assistant.openAction as jasmine.Spy<AiAssistantService['openAction']>;
      const refusal = async (): Promise<FormSubmitError> => {
        try {
          await submit?.({ description: 'espessante' });
        } catch (error) {
          return error as FormSubmitError;
        }
        throw new Error('o pedido não foi barrado');
      };

      const first = await refusal();

      first.action?.run();

      expect(first.action?.label).toBe('Padronizar agora');
      expect(open.calls.mostRecent().args[0].editor?.inputs?.['initialText']).toBe('Espessante');

      const list = TestBed.inject(ScreenActionsService)
        .actions()
        .find(a => a.id === 'standardize-list')?.editor?.inputs as {
        standardize: (ids: readonly string[]) => Promise<readonly string[]>;
      };

      await list.standardize(['espessante-1']);
      const second = await refusal();

      expect(second.message).toContain('Já está padronizada');
      expect(second.action).toBeUndefined();
    });

    it('do que é parecido avisa uma vez e envia se confirmado', async () => {
      const submit = action()?.form?.submit;

      await expectAsync(Promise.resolve(submit?.({ description: 'Módulo' }))).toBeRejectedWithError(/parecidas/);

      expect(api.requests).toEqual([]);

      await submit?.({ description: 'Módulo' });

      expect(api.requests.length).toBe(1);
    });

    it('offline: a ação sai dos atalhos e o envio é recusado', async () => {
      const submit = action()?.form?.submit;

      window.dispatchEvent(new Event('offline'));
      await settle();

      expect(TestBed.inject(ScreenActionsService).actions().length).toBe(0);
      await expectAsync(Promise.resolve(submit?.({ description: 'Z' }))).toBeRejected();

      expect(api.requests).toEqual([]);

      window.dispatchEvent(new Event('online'));
      await settle();

      expect(TestBed.inject(ScreenActionsService).actions().length).toBe(2);
    });

    it('remove a ação ao sair da tela', () => {
      fixture.destroy();

      expect(TestBed.inject(ScreenActionsService).actions().length).toBe(0);
    });
  });

  it('mostra carregando enquanto busca', () => {
    spyOn(api, 'list').and.returnValue(new Promise(() => undefined));
    const other = TestBed.createComponent(PharmacyComponent);

    other.detectChanges();

    expect(other.nativeElement.textContent).toContain('Carregando');
  });

  it('primeira tela: tem o sino com a contagem de não lidas e ele leva às notificações', async () => {
    const router = TestBed.inject(Router);
    const navigate = spyOn(router, 'navigate').and.resolveTo(true);
    const bell = fixture.nativeElement.querySelector('.page-header__bell button') as HTMLButtonElement;

    expect(bell.getAttribute('aria-label')).toBe('Notificações, 3 não lidas');

    bell.click();

    expect(navigate).toHaveBeenCalledWith(['/notifications']);
  });

  it('falha ao contar notificações não impede a tela: sino sem número', async () => {
    spyOn(TestBed.inject(UnreadNotificationsReader), 'countUnread').and.rejectWith(new Error('403'));
    const other = TestBed.createComponent(PharmacyComponent);

    other.detectChanges();
    await other.whenStable();
    other.detectChanges();

    expect(other.nativeElement.textContent).toContain('Enterais');
    expect(other.nativeElement.innerHTML).not.toContain('não lidas');
  });

  describe('sem hospital selecionado', () => {
    const render = async (read: () => Promise<readonly { id: number; name: string }[]>): Promise<string> => {
      const context = TestBed.inject(HospitalContextService);

      spyOn(TestBed.inject(LinkedHospitalsReader), 'read').and.callFake(read);
      // Sem os hospitais do beforeEach: com um já selecionado, a falha na releitura mantém a tela do catálogo.
      context.hospitals.set([]);
      await context.load();
      const other = TestBed.createComponent(PharmacyComponent);

      other.detectChanges();
      await other.whenStable();
      other.detectChanges();
      fixture = other;

      return other.nativeElement.textContent as string;
    };

    it('lista vazia: avisa em vez de carregar para sempre', async () => {
      expect(await render(() => Promise.resolve([]))).toContain('Nenhum hospital disponível');
    });

    it('erro ao ler hospitais: mostra o erro e permite tentar de novo', async () => {
      expect(await render(() => Promise.reject(new Error('403')))).toContain('Não foi possível carregar os hospitais');

      const context = TestBed.inject(HospitalContextService);
      const load = spyOn(context, 'load').and.resolveTo();

      (fixture.nativeElement.querySelector('app-state-message app-button button') as HTMLButtonElement).click();

      expect(load).toHaveBeenCalledWith();
    });

    it('enquanto os hospitais carregam, informa isso', () => {
      const context = TestBed.inject(HospitalContextService);

      spyOn(TestBed.inject(LinkedHospitalsReader), 'read').and.returnValue(new Promise(() => undefined));
      context.hospitals.set([]);
      void context.load();
      const other = TestBed.createComponent(PharmacyComponent);

      other.detectChanges();

      expect(other.nativeElement.textContent).toContain('Carregando os hospitais');
    });
  });
});
