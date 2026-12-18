import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { AssistantEditorController } from '../../../shared/services/assistant-editor-controller.service';
import { NOW } from '../../home/professional-profile';
import { DynamicLayoutSource } from './dynamic-layout-source';
import { ProvisionalDynamicLayoutSource } from './provisional-dynamic-layout-source';
import { RecordEditorComponent } from './record-editor.component';

describe('RecordEditorComponent', () => {
  let fixture: ComponentFixture<RecordEditorComponent>;
  let source: ProvisionalDynamicLayoutSource;
  let controller: AssistantEditorController;
  let saved: number;

  const flush = async (): Promise<void> => {
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const type = async (selector: string, index: number, text: string): Promise<void> => {
    const input = el().querySelectorAll(selector)[index] as HTMLInputElement;

    input.value = text;
    input.dispatchEvent(new Event('input'));
    await flush();
  };
  const open = async (inputs: Record<string, string>): Promise<void> => {
    fixture = TestBed.createComponent(RecordEditorComponent);
    fixture.componentRef.setInput('patientId', 'p1');
    fixture.componentRef.setInput('day', '2026-12-14');
    fixture.componentRef.setInput('saved', (): void => {
      saved++;
    });
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    await flush();
  };

  beforeEach(() => {
    localStorage.clear();
    saved = 0;
    TestBed.configureTestingModule({
      providers: [
        { provide: NOW, useValue: (): Date => new Date('2026-12-14T10:00:00Z') },
        { provide: DynamicLayoutSource, useExisting: ProvisionalDynamicLayoutSource },
      ],
    });
    source = TestBed.inject(ProvisionalDynamicLayoutSource);
    controller = TestBed.inject(AssistantEditorController);
  });

  afterEach(() => localStorage.clear());

  it('oferece os tipos que ainda não estão na tela e só mostra salvar depois de escolher', async () => {
    const layout = await source.load('p1');

    await open({ groupId: layout.groups[0].id });

    expect(el().querySelectorAll('.editor__type').length).toBeGreaterThan(0);
    expect(el().textContent).not.toContain('Tipo de TN ·');
    expect(controller.active()?.actions()).toEqual([]);

    (el().querySelector('.editor__type') as HTMLElement).click();
    await flush();

    expect(
      controller
        .active()
        ?.actions()
        .map(a => a.id),
    ).toEqual(['save']);

    expect(el().querySelectorAll('.editor__input').length).toBe(1);
  });

  it('cadastra um registro pronto com o valor de hoje', async () => {
    const layout = await source.load('p1');

    await open({ groupId: layout.groups[0].id });
    (el().querySelector('.editor__type') as HTMLElement).click();
    await flush();
    await type('.editor__input', 0, '5');
    controller.run('save');
    await flush();

    const next = await source.load('p1');
    const added = next.groups[0].records.at(-1);

    expect(saved).toBe(1);
    expect(next.version).toBe(2);
    expect(added?.values).toEqual({ '2026-12-14': '5' });
  });

  it('salva as faixas válidas do card livre e descarta as incompletas', async () => {
    const layout = await source.load('p1');

    await open({ groupId: layout.groups[1].id });
    await type('.editor__input', 0, 'Pressão arterial');
    const add = el().querySelector('.ranges__add') as HTMLButtonElement;

    add.click();
    await flush();
    add.click();
    await flush();
    await type('[aria-label="Nome do status"]', 0, 'Normal');
    await type('[aria-label="Valor inicial da faixa"]', 0, '90');
    await type('[aria-label="Valor final da faixa"]', 0, '139');
    await type('[aria-label="Nome do status"]', 1, 'Sem limites');
    controller.run('save');
    await flush();

    const added = (await source.load('p1')).groups[1].records.at(-1);

    expect(added?.ranges).toEqual([{ from: 90, label: 'Normal', to: 139, tone: 'alert' }]);
  });

  it('cria um registro do zero só com o título', async () => {
    const layout = await source.load('p1');

    await open({ groupId: layout.groups[1].id });
    await type('.editor__input', 0, 'Pressão arterial');
    await type('.editor__input', 1, 'mmHg');
    controller.run('save');
    await flush();

    const added = (await source.load('p1')).groups[1].records.at(-1);

    expect(added).toEqual(jasmine.objectContaining({ title: 'Pressão arterial', typeId: 'free', unit: 'mmHg' }));
    expect(saved).toBe(1);
  });

  it('informa o valor de um registro que já está na tela', async () => {
    const layout = await source.load('p1');
    const weight = layout.groups[0].records.find(r => r.typeId === 'weight');

    await open({ recordId: weight?.id ?? '' });

    expect(el().textContent).toContain('Peso (kg)');
    await type('.editor__input', 0, '51,0');
    controller.run('save');
    await flush();

    expect((await source.load('p1')).groups[0].records.find(r => r.typeId === 'weight')?.values).toEqual({
      '2026-12-14': '51,0',
    });

    expect(saved).toBe(1);
  });

  it('ignora o salvar sem dado e mostra erro se a gravação falha', async () => {
    const layout = await source.load('p1');

    await open({ groupId: layout.groups[0].id });
    controller.run('save');
    await flush();

    expect(saved).toBe(0);
    spyOn(source, 'save').and.rejectWith(new Error('falha'));
    await type('.editor__input', 0, 'Novo');
    controller.run('save');
    await flush();

    expect(el().querySelector('.editor__error')).not.toBeNull();
    expect(saved).toBe(0);
  });

  it('desmarca o tipo ao tocar de novo e ignora ação desconhecida', async () => {
    const layout = await source.load('p1');

    await open({ groupId: layout.groups[0].id });
    const chip = el().querySelector('.editor__type') as HTMLElement;

    chip.click();
    await flush();
    chip.click();
    await flush();
    controller.run('outra');

    expect(el().querySelectorAll('.editor__input').length).toBe(3);
    expect(saved).toBe(0);
  });

  describe('card com nome já existente no catálogo (RN-010)', () => {
    const actionIds = (): string[] =>
      controller
        .active()
        ?.actions()
        .map(a => a.id) ?? [];

    const clickSuggestion = async (index: number): Promise<void> => {
      (el().querySelectorAll('.editor__suggestion button')[index] as HTMLButtonElement).click();
      await flush();
    };

    it('sugere o tipo pelo nome digitado, sem acento nem maiúscula', async () => {
      const layout = await source.load('p1');

      await open({ groupId: layout.groups[1].id });
      await type('.editor__input', 0, 'glicêmia');

      expect(el().querySelector('.editor__suggestion')?.textContent).toContain('Glicemia capilar');
      // Um único CTA primário por etapa: fora do card só há cancelar, sem salvar nem valor.
      expect(actionIds()).toEqual(['cancel']);
      expect(el().textContent).not.toContain('Valor de hoje');
      expect(el().querySelectorAll('.editor__suggestion button').length).toBe(2);
    });

    it('cancelar na sugestão fecha o painel', async () => {
      const layout = await source.load('p1');

      await open({ groupId: layout.groups[1].id });
      await type('.editor__input', 0, 'Glicemia');
      controller.run('cancel');

      expect(saved).toBe(1);
    });

    it('ao confirmar, cria o card do catálogo com unidade e faixas prontas e o valor informado', async () => {
      const layout = await source.load('p1');

      await open({ groupId: layout.groups[1].id });
      await type('.editor__input', 0, 'Glicemia');
      await clickSuggestion(0);

      expect(el().querySelector('.editor__suggestion')).toBeNull();
      expect(actionIds()).toEqual(['save']);
      await type('.editor__input', 0, '142');
      controller.run('save');
      await flush();

      const added = (await source.load('p1')).groups[1].records.at(-1);

      expect(added).toEqual(
        jasmine.objectContaining({
          title: 'Glicemia capilar',
          typeId: 'glycemia',
          unit: 'mg/dL',
          values: { '2026-12-14': '142' },
        }),
      );

      expect(added?.ranges.length).toBeGreaterThan(0);
    });

    it('ao recusar, o card nasce livre com o nome digitado; mudar o nome volta a sugerir', async () => {
      const layout = await source.load('p1');

      await open({ groupId: layout.groups[1].id });
      await type('.editor__input', 0, 'Glicemia');
      await clickSuggestion(1);

      expect(el().querySelector('.editor__suggestion')).toBeNull();
      expect(actionIds()).toEqual(['save']);
      controller.run('save');
      await flush();

      expect((await source.load('p1')).groups[1].records.at(-1)).toEqual(
        jasmine.objectContaining({ title: 'Glicemia', typeId: 'free' }),
      );
    });

    it('não sugere com nome sem correspondência', async () => {
      const layout = await source.load('p1');

      await open({ groupId: layout.groups[1].id });
      await type('.editor__input', 0, 'Pressão arterial');

      expect(el().querySelector('.editor__suggestion')).toBeNull();
      expect(actionIds()).toEqual(['save']);
    });
  });
});

describe('RecordEditorComponent sem retorno', () => {
  it('salva mesmo sem função de retorno informada', async () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        { provide: NOW, useValue: (): Date => new Date('2026-12-14T10:00:00Z') },
        { provide: DynamicLayoutSource, useExisting: ProvisionalDynamicLayoutSource },
      ],
    });
    const layout = await TestBed.inject(ProvisionalDynamicLayoutSource).load('p1');
    const fixture = TestBed.createComponent(RecordEditorComponent);

    fixture.componentRef.setInput('patientId', 'p1');
    fixture.componentRef.setInput('day', '2026-12-14');
    fixture.componentRef.setInput('groupId', layout.groups[0].id);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.editor__type') as HTMLElement).click();
    fixture.detectChanges();
    TestBed.inject(AssistantEditorController).run('save');
    await fixture.whenStable();

    expect((await TestBed.inject(ProvisionalDynamicLayoutSource).load('p1')).version).toBe(2);
    localStorage.clear();
  });
});
