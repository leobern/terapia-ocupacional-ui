import { TestBed } from '@angular/core/testing';

import { AiAssistantService } from '../../../shared/services/ai-assistant.service';
import { AssistantConversationService } from '../../../shared/services/assistant-conversation.service';
import { ClinicalAssessmentConversation, parseHeightCm, parseWeight } from './clinical-assessment.conversation';
import { calculateBmi, type ClinicalAssessment } from './clinical-assessment.models';
import { ClinicalAssessmentSource } from './clinical-assessment-source';

describe('ClinicalAssessmentConversation', () => {
  let save: jasmine.Spy<(patientId: string, assessment: ClinicalAssessment) => Promise<void>>;
  let onSaved: jasmine.Spy;
  let flow: AssistantConversationService;
  const texts = (): string[] => flow.messages().map(m => m.text);
  const answers = (...list: string[]): void => list.forEach(a => flow.answer(a));
  const settle = (): Promise<void> => new Promise<void>(resolve => setTimeout(resolve));
  const current: ClinicalAssessment = { device: 'SNE', heightCm: 170, items: [], tnType: 'NE', weightKg: 60 };

  beforeEach(() => {
    spyOnProperty(navigator, 'language').and.returnValue('pt-BR');
    save = jasmine.createSpy('save').and.resolveTo();
    onSaved = jasmine.createSpy('onSaved');
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ClinicalAssessmentSource,
          useValue: { load: (): Promise<ClinicalAssessment> => Promise.resolve(current), save },
        },
      ],
    });
    flow = TestBed.inject(AssistantConversationService);
    TestBed.inject(AiAssistantService).openAction(TestBed.inject(ClinicalAssessmentConversation).build('42', onSaved));
  });

  it('pergunta, nesta ordem, tipo de terapia, dispositivo, peso e altura', () => {
    expect(flow.currentStep()?.id).toBe('tnType');
    expect(flow.options().map(o => o.label)).toEqual(['Enteral (NE)', 'Parenteral (NP)', 'Oral (VO)']);
    answers('NE');

    expect(flow.currentStep()?.id).toBe('device');
    expect(texts().at(-1)).toBe('Qual é o dispositivo?');
    expect(flow.options().map(o => o.label)).toContain('Não tem');
    answers('SNE');

    expect(flow.currentStep()?.id).toBe('weight');
    answers('51,4');

    expect(flow.currentStep()?.id).toBe('height');
    expect(texts().at(-1)).toBe('Qual é a altura do paciente?');
    answers('163');

    expect(flow.currentStep()?.id).toBe('extraTitle1');
  });

  it('a pergunta de outro dado lista exemplos e os atalhos são os dados padrão, sem sim ou não', () => {
    answers('NE', 'SNE', '51', '163');

    expect(texts().at(-1)).toContain('panturrilha, handgrip, SARC-F');
    expect(flow.options().map(o => o.label)).toEqual(
      jasmine.arrayContaining(['NRS-2002', 'GLIM', 'SARC-F', 'Handgrip']),
    );

    expect(flow.options().map(o => o.label)).not.toContain('Sim');
    expect(flow.jump()?.label).toBe('Salvar');
  });

  it('cada resposta inválida repete a pergunta com a mensagem', () => {
    answers('talvez');

    expect(texts().at(-2)).toContain('Escolha o tipo de terapia');
    answers('enteral', 'talvez');

    expect(texts().at(-2)).toContain('Escolha o dispositivo');
    answers('Não tem', 'abc');

    expect(texts().at(-2)).toContain('Informe o peso');
    answers('0');

    expect(flow.currentStep()?.id).toBe('weight');
    answers('51', '5');

    expect(texts().at(-2)).toContain('Informe a altura');
    expect(flow.currentStep()?.id).toBe('height');
  });

  it('pulando os outros dados vai ao resumo com o IMC calculado e salva só os 4 obrigatórios', async () => {
    answers('NE', 'SNE', '51,4', '1,63');
    flow.jumpToTarget();
    const summary = flow.messages().at(-1)?.summary ?? [];

    expect(flow.currentStep()?.id).toBe('confirmSave');
    expect(summary).toEqual([
      { label: 'Tipo de terapia', value: 'Enteral (NE)' },
      { label: 'Dispositivo', value: 'Sonda nasoenteral (SNE)' },
      { label: 'Peso', value: '51,4 kg' },
      { label: 'Altura', value: '163 cm' },
      { label: 'IMC (calculado)', value: '19,3 kg/m²' },
    ]);
    answers('talvez');

    expect(texts().at(-2)).toContain('Toque em Salvar');
    answers('salvar');
    await settle();

    expect(save).toHaveBeenCalledOnceWith('42', {
      device: 'SNE',
      heightCm: 163,
      items: [],
      tnType: 'NE',
      weightKg: 51.4,
    });

    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(texts().at(-1)).toBe('Avaliação clínica salva.');
  });

  it('o resumo tem "Informar mais dados" ao lado de Salvar e volta à primeira pergunta de dado extra', () => {
    answers('NE', 'SNE', '51', '163');
    flow.jumpToTarget();

    expect(flow.options().map(o => o.label)).toEqual(['Salvar avaliação', 'Informar mais dados']);
    answers('informar mais');

    expect(flow.currentStep()?.id).toBe('extraTitle1');
    answers('Handgrip', '14');
    flow.jumpToTarget();
    flow.choose(flow.options()[1]);

    expect(flow.currentStep()?.id).toBe('extraTitle2');
  });

  it('com os 3 dados informados, "Informar mais dados" reabre o último', () => {
    answers('NE', 'SNE', '51', '163', 'SARC-F', '3', 'Panturrilha', '31', 'Intestino', '2');
    flow.choose(flow.options()[1]);

    expect(flow.currentStep()?.id).toBe('extraTitle3');
  });

  it('"Não tem" de dispositivo é gravado como NONE (o card mostra "Não tem")', async () => {
    answers('VO', 'NONE', '60', '170');
    flow.jumpToTarget();
    answers('salvar');
    await settle();

    expect(save.calls.mostRecent().args[1]).toEqual(jasmine.objectContaining({ device: 'NONE', tnType: 'VO' }));
  });

  it('o atalho de um dado padrão traz a unidade e as faixas; o valor e o próximo dado seguem', async () => {
    answers('NE', 'SNE', '51', '163');

    expect(flow.currentStep()?.id).toBe('extraTitle1');
    answers('handgrip');

    expect(flow.currentStep()?.id).toBe('extraValue1');
    answers('14');

    expect(flow.currentStep()?.id).toBe('extraTitle2');
    expect(texts().at(-1)).toContain('mais algum dado');
    answers('Glicemia', '183');

    expect(flow.currentStep()?.id).toBe('extraTitle3');
    flow.jumpToTarget();
    answers('salvar');
    await settle();
    const items = save.calls.mostRecent().args[1].items;

    expect(items.map(i => [i.title, i.value, i.unit])).toEqual([
      ['Handgrip', '14', 'kgf'],
      ['Glicemia', '183', ''],
    ]);

    expect(items[0].ranges.length).toBeGreaterThan(0);
    expect(items[1].ranges).toEqual([]);
  });

  it('não repete um dado já informado e para no terceiro dado', () => {
    answers('NE', 'SNE', '51', '163', 'SARC-F', '3');
    answers('sarc-f');

    expect(texts().at(-2)).toContain('já foi informado');
    answers('Panturrilha', '31', 'Intestino', '2');

    expect(flow.currentStep()?.id).toBe('confirmSave');
  });

  it('título longo demais é recusado', () => {
    answers('NE', 'SNE', '51', '163', 'a'.repeat(101));

    expect(texts().at(-2)).toContain('Informe o nome do dado');
  });

  it('falha ao salvar mostra o erro e não chama onSaved', async () => {
    save.and.rejectWith(new Error('x'));
    answers('NE', 'SNE', '51', '163');
    flow.jumpToTarget();
    answers('salvar');
    await settle();

    expect(onSaved).not.toHaveBeenCalled();
    expect(texts().at(-1)).toBe('Não foi possível salvar a avaliação clínica. Tente novamente.');
  });

  it('o resumo ignora valores que não reconhece (sem inventar rótulo nem IMC)', () => {
    const conversation = TestBed.inject(ClinicalAssessmentConversation) as unknown as {
      summaryOf(values: Record<string, string>): { label: string; value: string }[];
    };

    expect(conversation.summaryOf({ device: '?', height: '0', tnType: '?', weight: '0' })).toEqual([
      { label: 'Peso', value: '0,0 kg' },
      { label: 'Altura', value: '0 cm' },
    ]);
  });

  it('"nenhum" e equivalentes valem como "Não tem" no dispositivo, e as perguntas opcionais têm o chip de pular', () => {
    answers('enteral', 'nenhum', '51,4', '172');

    expect(flow.currentStep()?.id).toBe('extraTitle1');
    expect(flow.canSkip()).toBeTrue();
    expect(flow.skipLabel()).toBe('Não informar');
    flow.skip();

    expect(flow.currentStep()?.id).toBe('confirmSave');
  });
});

describe('ClinicalAssessmentConversation.buildItem (atalho de um dado)', () => {
  let save: jasmine.Spy<(patientId: string, assessment: ClinicalAssessment) => Promise<void>>;
  let onSaved: jasmine.Spy;
  let flow: AssistantConversationService;
  const settle = (): Promise<void> => new Promise<void>(resolve => setTimeout(resolve));
  const assessment: ClinicalAssessment = {
    device: 'SNE',
    heightCm: 170,
    items: [{ id: 'sarcf', ranges: [], title: 'SARC-F', unit: 'pontos', value: '1' }],
    tnType: 'NE',
    weightKg: 60,
  };

  beforeEach(() => {
    spyOnProperty(navigator, 'language').and.returnValue('pt-BR');
    save = jasmine.createSpy('save').and.resolveTo();
    onSaved = jasmine.createSpy('onSaved');
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ClinicalAssessmentSource,
          useValue: { load: (): Promise<ClinicalAssessment> => Promise.resolve(assessment), save },
        },
      ],
    });
    flow = TestBed.inject(AssistantConversationService);
  });

  it('GLIM: pergunta um critério por vez, pergunta a gravidade se confirmado e grava os critérios', async () => {
    TestBed.inject(AiAssistantService).openAction(
      TestBed.inject(ClinicalAssessmentConversation).buildItem('42', 'GLIM', onSaved),
    );

    expect(flow.messages().at(-1)?.text).toBe('O paciente teve perda de peso não intencional?');
    expect(flow.options().map(o => o.label)).toEqual(['Sim', 'Não']);
    flow.answer('talvez');

    expect(flow.messages().at(-2)?.text).toBe('Responda Sim ou Não.');
    ['sim', 'não', 'n', 'não', 'sim'].forEach(a => flow.answer(a));

    expect(flow.currentStep()?.id).toBe('severity');
    flow.answer('x');

    expect(flow.messages().at(-2)?.text).toBe('Escolha Moderada ou Grave.');
    flow.answer('grave');
    await settle();

    const item = save.calls.mostRecent().args[1].items.find(i => i.title === 'GLIM');

    expect(item?.value).toBe('2');
    expect(item?.unit).toBe('1,0,0,0,1');
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('GLIM sem critérios dos dois grupos não pergunta a gravidade e grava 0; "moderada" vale 1', async () => {
    const run = async (answersList: string[], severity?: string): Promise<{ value: string }> => {
      flow.reset();
      TestBed.inject(AiAssistantService).openAction(
        TestBed.inject(ClinicalAssessmentConversation).buildItem('42', 'GLIM', onSaved),
      );
      answersList.forEach(a => flow.answer(a));
      if (severity) {
        flow.answer(severity);
      }
      await settle();

      return save.calls.mostRecent().args[1].items.find(i => i.title === 'GLIM') as { value: string };
    };

    expect((await run(['sim', 'não', 'não', 'não', 'não'])).value).toBe('0');
    expect((await run(['não', 'sim', 'não', 'sim', 'não'], 'moderada')).value).toBe('1');
  });

  it('abre compacta, pergunta só o valor e grava junto da avaliação que já existe', async () => {
    const action = TestBed.inject(ClinicalAssessmentConversation).buildItem('42', 'NRS-2002', onSaved);

    expect(action.compact).toBeTrue();
    TestBed.inject(AiAssistantService).openAction(action);

    expect(flow.messages().at(-1)?.text).toBe('Qual é o valor de NRS-2002 (em pontos)?');
    flow.answer('   ');

    expect(flow.currentStep()?.id).toBe('value');
    flow.answer('4');
    await settle();
    const saved = save.calls.mostRecent().args[1];

    expect(saved.items.map(i => [i.title, i.value])).toEqual([
      ['SARC-F', '1'],
      ['NRS-2002', '4'],
    ]);

    expect(saved.items[1].ranges.length).toBeGreaterThan(0);
    expect(saved.tnType).toBe('NE');
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('um dado fora dos padrões grava sem unidade e sem faixas', async () => {
    TestBed.inject(AiAssistantService).openAction(
      TestBed.inject(ClinicalAssessmentConversation).buildItem('42', 'Dado livre', onSaved),
    );
    flow.answer('7');
    await settle();
    const item = save.calls.mostRecent().args[1].items.at(-1);

    expect([item?.title, item?.unit, item?.ranges]).toEqual(['Dado livre', '', []]);
  });

  it('dado sem unidade não mostra "em"; regravar um dado existente o substitui', async () => {
    TestBed.inject(AiAssistantService).openAction(
      TestBed.inject(ClinicalAssessmentConversation).buildItem('42', 'Exame de bioimpedância', onSaved),
    );

    expect(flow.messages().at(-1)?.text).toBe('Qual é o valor de Exame de bioimpedância?');
    flow.answer('1');
    await settle();

    TestBed.inject(AiAssistantService).openAction(
      TestBed.inject(ClinicalAssessmentConversation).buildItem('42', 'sarc-f', onSaved),
    );
    flow.answer('5');
    await settle();

    expect(save.calls.mostRecent().args[1].items.map(i => i.value)).toEqual(['5']);
  });
});

describe('parseWeight / parseHeightCm / calculateBmi', () => {
  it('peso aceita vírgula e "kg", e recusa fora de 0–500', () => {
    expect(parseWeight('51,4')).toBe(51.4);
    expect(parseWeight('51.4 kg')).toBe(51.4);
    expect(parseWeight('0')).toBeNull();
    expect(parseWeight('501')).toBeNull();
    expect(parseWeight('abc')).toBeNull();
  });

  it('altura aceita cm ou metros e recusa fora de 30–300 cm', () => {
    expect(parseHeightCm('172')).toBe(172);
    expect(parseHeightCm('172 cm')).toBe(172);
    expect(parseHeightCm('1,72')).toBe(172);
    expect(parseHeightCm('1.72 m')).toBe(172);
    expect(parseHeightCm('20')).toBeNull();
    expect(parseHeightCm('301')).toBeNull();
    expect(parseHeightCm('-1')).toBeNull();
    expect(parseHeightCm('x')).toBeNull();
  });

  it('IMC padrão: peso ÷ altura² com uma casa', () => {
    expect(calculateBmi(51, 163)).toBe(19.2);
    expect(calculateBmi(70, 172)).toBe(23.7);
    expect(calculateBmi(70, 0)).toBeNull();
    expect(calculateBmi(Number.NaN, 170)).toBeNull();
  });
});
