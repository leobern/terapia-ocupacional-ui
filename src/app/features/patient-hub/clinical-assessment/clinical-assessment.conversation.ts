import { inject, Injectable } from '@angular/core';

import {
  type ConversationParseResult,
  type ConversationStep,
  type ScreenAction,
} from '../../../shared/services/screen-actions.service';
import {
  calculateBmi,
  type ClinicalItem,
  formatClinicalNumber,
  STANDARD_CLINICAL_ITEMS,
} from './clinical-assessment.models';
import { ClinicalAssessmentSource } from './clinical-assessment-source';
import { encodeGlim, GLIM_CRITERIA, GLIM_TITLE, type GlimAnswers, glimConfirmed } from './glim-criteria';

/** Tipo de terapia nutricional e dispositivo: as opções do cadastro (código gravado → rótulo mostrado). */
export const TN_CHOICES: readonly { readonly value: string; readonly label: string }[] = [
  { label: 'Enteral (NE)', value: 'NE' },
  { label: 'Parenteral (NP)', value: 'NP' },
  { label: 'Oral (VO)', value: 'VO' },
];
export const DEVICE_CHOICES: readonly { readonly value: string; readonly label: string }[] = [
  { label: 'Sonda nasoenteral (SNE)', value: 'SNE' },
  { label: 'Sonda nasogástrica (SNG)', value: 'SNG' },
  { label: 'Gastrostomia (GTT)', value: 'GTT' },
  { label: 'Não tem', value: 'NONE' },
];

const WEIGHT_MAX = 500;
const HEIGHT_MIN_CM = 30;
const HEIGHT_MAX_CM = 300;
const TITLE_MAX = 100;
const VALUE_MAX = 100;
/** Quantos dados extras a conversa pergunta; mais que isso entra pelo lápis da Avaliação clínica. */
const EXTRA_ROUNDS = 3;

const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/gu, '')
    .toLowerCase()
    .replace(/[\s_-]+/gu, ' ')
    .trim();

/** Jeitos de dizer "não tem dispositivo" digitados no lugar do atalho. */
const NONE_ANSWERS: readonly string[] = [
  'nenhum',
  'nenhuma',
  'nao',
  'sem',
  'sem dispositivo',
  'nao tem',
  'nada',
  'n/a',
];

/** Faixas de um dado padrão como atalhos de resposta (valor = início da faixa); sem faixas, lista vazia. */
function rangeOptions(title: string | undefined): { label: string; value: string }[] {
  const template = STANDARD_CLINICAL_ITEMS.find(t => plain(t.title) === plain(title ?? ''));

  return (template?.ranges ?? []).map(r => ({ label: r.label, value: String(r.from) }));
}

const slug = (title: string): string => plain(title).replace(/\s+/gu, '-');

/** "51,4", "51.4 kg" → 51.4; fora de 0–500 ou sem número, `null`. */
export function parseWeight(raw: string): number | null {
  const n = Number(raw.replace(/kg/giu, '').trim().replace(',', '.'));

  return Number.isFinite(n) && n > 0 && n <= WEIGHT_MAX ? n : null;
}

/** "172", "172 cm", "1,72" ou "1.72 m" → centímetros; fora de 30–300 cm, `null`. */
export function parseHeightCm(raw: string): number | null {
  const text = raw.trim().toLowerCase();
  const n = Number(text.replace(/cm|m/gu, '').trim().replace(',', '.'));

  if (!Number.isFinite(n) || n <= 0) {
    return null;
  }
  const cm = n <= 3 ? Math.round(n * 100) : n;

  return cm >= HEIGHT_MIN_CM && cm <= HEIGHT_MAX_CM ? cm : null;
}

/**
 * Primeira Avaliação clínica do paciente por conversa, igual ao cadastro (Thiago, 2026-11-29): pergunta, uma por vez,
 * Tipo de terapia, Dispositivo, Peso e Altura (obrigatórios, nessa ordem; o IMC é calculado) e depois se quer informar
 * outro dado, com os padrões (panturrilha, handgrip, SARC-F…) como atalhos. Salva ao confirmar.
 */
@Injectable({ providedIn: 'root' })
export class ClinicalAssessmentConversation {
  private readonly source = inject(ClinicalAssessmentSource);

  /** `onSaved` roda depois de gravar (a tela recarrega a avaliação e os gráficos). */
  build(patientId: string, onSaved: () => void): ScreenAction {
    const choice =
      (list: readonly { readonly value: string; readonly label: string }[], error: string): ConversationStep['parse'] =>
      raw => {
        const answer = plain(raw);
        // Aceita o código (NE), o rótulo inteiro ou o começo dele ("enteral").
        const found = list.find(
          c =>
            plain(c.value) === answer ||
            (answer.length >= 3 && plain(c.label).startsWith(answer)) ||
            (c.value === 'NONE' && NONE_ANSWERS.includes(answer)),
        );

        return found ? { value: found.value } : { error };
      };
    const steps: ConversationStep[] = [
      {
        id: 'tnType',
        options: TN_CHOICES,
        parse: choice(TN_CHOICES, 'Escolha o tipo de terapia: enteral, parenteral ou oral.'),
        prompt: 'Qual é o tipo de terapia nutricional?',
      },
      {
        id: 'device',
        // "Não tem" é o atalho azul: o painel limita as opções comuns a 3 e ele nunca fica de fora.
        options: DEVICE_CHOICES.map(c => (c.value === 'NONE' ? { ...c, primary: true } : c)),
        parse: choice(DEVICE_CHOICES, 'Escolha o dispositivo da lista ou "Não tem".'),
        prompt: 'Qual é o dispositivo?',
      },
      {
        id: 'weight',
        parse: (raw): ConversationParseResult => {
          const kg = parseWeight(raw);

          return kg === null ? { error: 'Informe o peso em kg, entre 0 e 500. Ex.: 51,4.' } : { value: String(kg) };
        },
        prompt: 'Qual é o peso do paciente (em kg)?',
      },
      {
        id: 'height',
        parse: (raw): ConversationParseResult => {
          const cm = parseHeightCm(raw);

          return cm === null ? { error: 'Informe a altura, por exemplo 172 cm ou 1,72 m.' } : { value: String(cm) };
        },
        prompt: 'Qual é a altura do paciente?',
      },
      ...this.extraSteps(),
      {
        id: 'confirmSave',
        options: [
          { finish: true, label: 'Salvar avaliação', value: 'save' },
          { label: 'Informar mais dados', value: 'more' },
        ],
        parse: (raw): ConversationParseResult => {
          const answer = plain(raw);

          if (/^(salvar|save|sim|ok|pode)/u.test(answer)) {
            return { value: 'save' };
          }

          return /^(informar|ajustar|mais|more)/u.test(answer)
            ? { value: 'more' }
            : { error: 'Toque em Salvar para concluir a avaliação.' };
        },
        prompt: 'Confere os dados? Toque em Salvar para concluir.',
        // "Informar mais dados": volta à primeira pergunta de dado extra ainda livre (ou à última, se as três foram usadas).
        rewind: (answer, values): { stepId: string } | null => {
          if (answer !== 'more') {
            return null;
          }
          const free = [1, 2, 3].find(n => !values[`extraTitle${String(n)}`]);

          return { stepId: `extraTitle${String(free ?? EXTRA_ROUNDS)}` };
        },
        summary: values => this.summaryOf(values),
        summaryTitle: 'Avaliação clínica',
      },
    ];

    return {
      conversation: {
        description:
          'Vou perguntar os dados obrigatórios da avaliação clínica: tipo de terapia, dispositivo, peso e altura. Depois você pode incluir outros dados.',
        errorMessage: 'Não foi possível salvar a avaliação clínica. Tente novamente.',
        skipLabel: 'Pular',
        steps,
        submit: async (values): Promise<void> => {
          await this.source.save(patientId, {
            device: values['device'],
            heightCm: Number(values['height']),
            items: this.itemsOf(values),
            tnType: values['tnType'],
            weightKg: Number(values['weight']),
          });
          onSaved();
        },
        successMessage: 'Avaliação clínica salva.',
        title: 'Avaliação clínica',
      },
      id: 'clinical-assessment',
      label: 'Avaliação clínica',
    };
  }

  /**
   * Um dado só da avaliação clínica (atalho NRS-2002, GLIM, SARC-F no card): pergunta o valor e grava junto da avaliação
   * que já existe. É uma camada dentro da avaliação, por isso abre compacta (Thiago, 2026-11-29).
   */
  buildItem(patientId: string, title: string, onSaved: () => void): ScreenAction {
    const template = STANDARD_CLINICAL_ITEMS.find(t => plain(t.title) === plain(title));
    const unit = template?.unit ?? '';

    if (plain(title) === plain(GLIM_TITLE)) {
      return this.buildGlim(patientId, onSaved);
    }

    return {
      compact: true,
      conversation: {
        errorMessage: 'Não foi possível salvar o dado. Tente novamente.',
        skipLabel: 'Pular',
        steps: [
          {
            id: 'value',
            // Dado padrão com faixas (NRS-2002, SARC-F...): as faixas viram atalhos de resposta.
            options: rangeOptions(title),
            parse: (raw): ConversationParseResult => {
              const typed = raw.trim();
              const range = rangeOptions(title).find(o => plain(o.label) === plain(typed));

              if (range) {
                return { value: range.value };
              }

              return typed === '' || typed.length > VALUE_MAX
                ? { error: 'Informe o valor (até 100 caracteres).' }
                : { value: typed };
            },
            prompt: unit === '' ? `Qual é o valor de ${title}?` : `Qual é o valor de ${title} (em ${unit})?`,
          },
        ],
        submit: async (values): Promise<void> => {
          const current = await this.source.load(patientId);
          const item: ClinicalItem = {
            id: slug(title),
            ranges: template?.ranges ?? [],
            title,
            unit,
            value: values['value'],
          };
          const others = current.items.filter(i => plain(i.title) !== plain(title));

          await this.source.save(patientId, { ...current, items: [...others, item] });
          onSaved();
        },
        successMessage: `${title} salvo.`,
        title,
      },
      id: 'clinical-item',
      label: title,
    };
  }

  /**
   * GLIM: um critério por pergunta (sim ou não) e, se o diagnóstico for confirmado, a gravidade. O resultado
   * consolidado aparece no card (Thiago, 2026-12-07).
   */
  private buildGlim(patientId: string, onSaved: () => void): ScreenAction {
    const yesNo = [
      { label: 'Sim', value: 'yes' },
      { label: 'Não', value: 'no' },
    ];
    const answerOf = (raw: string): ConversationParseResult => {
      const answer = plain(raw);

      if (['sim', 's', 'yes'].includes(answer)) {
        return { value: 'yes' };
      }

      return ['nao', 'n', 'no', 'nenhum'].includes(answer) ? { value: 'no' } : { error: 'Responda Sim ou Não.' };
    };
    const answers = (values: Readonly<Record<string, string>>): GlimAnswers =>
      Object.fromEntries(GLIM_CRITERIA.map(c => [c.id, values[c.id] === 'yes'])) as GlimAnswers;
    const steps: ConversationStep[] = [
      ...GLIM_CRITERIA.map((criterion): ConversationStep => ({
        id: criterion.id,
        options: yesNo,
        parse: answerOf,
        prompt: criterion.question,
      })),
      {
        id: 'severity',
        options: [
          { label: 'Moderada', value: '1' },
          { label: 'Grave', value: '2' },
        ],
        parse: (raw): ConversationParseResult => {
          const answer = plain(raw);

          if (answer.startsWith('moder')) {
            return { value: '1' };
          }

          return answer.startsWith('grav') ? { value: '2' } : { error: 'Escolha Moderada ou Grave.' };
        },
        prompt: 'O diagnóstico de desnutrição foi confirmado. Qual é a gravidade?',
        when: values => glimConfirmed(answers(values)),
      },
    ];

    return {
      compact: true,
      conversation: {
        errorMessage: 'Não foi possível salvar o GLIM. Tente novamente.',
        skipLabel: '',
        steps,
        submit: async (values): Promise<void> => {
          const current = await this.source.load(patientId);
          const given = answers(values);
          const template = STANDARD_CLINICAL_ITEMS.find(t => t.title === GLIM_TITLE);
          const item: ClinicalItem = {
            id: slug(GLIM_TITLE),
            ranges: template?.ranges ?? [],
            title: GLIM_TITLE,
            unit: encodeGlim(given),
            value: glimConfirmed(given) ? values['severity'] : '0',
          };
          const others = current.items.filter(i => plain(i.title) !== plain(GLIM_TITLE));

          await this.source.save(patientId, { ...current, items: [...others, item] });
          onSaved();
        },
        successMessage: 'GLIM salvo.',
        title: GLIM_TITLE,
      },
      id: 'clinical-item',
      label: GLIM_TITLE,
    };
  }

  /**
   * Até três dados extras: o nome (com os padrões como atalhos; "Salvar" pula o resto) e o valor. Não há pergunta
   * de sim/não: o próprio atalho é a resposta (Thiago, 2026-11-29).
   */
  private extraSteps(): ConversationStep[] {
    const shortcuts = STANDARD_CLINICAL_ITEMS.map(t => ({ label: t.title, value: t.title }));
    const steps: ConversationStep[] = [];

    for (let round = 1; round <= EXTRA_ROUNDS; round++) {
      const title = (values: Readonly<Record<string, string>>, n: number): string => values[`extraTitle${String(n)}`];
      const asking = (values: Readonly<Record<string, string>>): boolean =>
        round === 1 || Boolean(title(values, round - 1));

      steps.push(
        {
          id: `extraTitle${String(round)}`,
          jumpTo: { label: 'Salvar', stepId: 'confirmSave' },
          optional: true,
          skipLabel: 'Não informar',
          options: shortcuts,
          parse: (raw, values): ConversationParseResult => {
            const typed = raw.trim();
            const used = [1, 2, 3].map(n => title(values, n)).filter(Boolean);

            if (typed === '' || typed.length > TITLE_MAX) {
              return { error: 'Informe o nome do dado (até 100 caracteres).' };
            }

            return used.some(u => plain(u) === plain(typed))
              ? { error: 'Esse dado já foi informado. Escolha outro.' }
              : { value: STANDARD_CLINICAL_ITEMS.find(t => plain(t.title) === plain(typed))?.title ?? typed };
          },
          prompt:
            round === 1
              ? 'Deseja informar algum outro dado da avaliação clínica, como panturrilha, handgrip, SARC-F, NRS-2002, GLIM, circunferência braquial ou calorimetria indireta? Escolha um atalho ou digite o nome.'
              : 'Deseja informar mais algum dado? Escolha um atalho ou digite o nome.',
          when: asking,
        },
        {
          id: `extraValue${String(round)}`,
          optional: true,
          // Dado padrão com faixas (NRS-2002, GLIM, SARC-F): as faixas viram atalhos; o resto é digitado.
          optionsFor: values => rangeOptions(title(values, round)),
          parse: (raw, values): ConversationParseResult => {
            const typed = raw.trim();
            const range = rangeOptions(title(values, round)).find(o => plain(o.label) === plain(typed));

            if (range) {
              return { value: range.value };
            }

            return typed === '' || typed.length > VALUE_MAX
              ? { error: 'Informe o valor (até 100 caracteres).' }
              : { value: typed };
          },
          prompt: 'Qual é o valor desse dado?',
          promptFor: values =>
            rangeOptions(title(values, round)).length > 0
              ? 'Qual é o resultado? Escolha um atalho ou digite o valor.'
              : 'Qual é o valor desse dado?',
          skipLabel: 'Não informar o valor',
          when: values => Boolean(title(values, round)),
        },
      );
    }

    return steps;
  }

  /** Dados extras respondidos, como itens da avaliação (unidade e faixas vêm do padrão, se for um). */
  private itemsOf(values: Readonly<Record<string, string>>): ClinicalItem[] {
    return [1, 2, 3]
      .filter(n => values[`extraTitle${String(n)}`] && values[`extraValue${String(n)}`])
      .map(n => {
        const title = values[`extraTitle${String(n)}`];
        const template = STANDARD_CLINICAL_ITEMS.find(t => plain(t.title) === plain(title));

        return {
          id: slug(title),
          ranges: template?.ranges ?? [],
          title,
          unit: template?.unit ?? '',
          value: values[`extraValue${String(n)}`],
        };
      });
  }

  private summaryOf(values: Readonly<Record<string, string>>): { label: string; value: string }[] {
    const kg = Number(values['weight']);
    const cm = Number(values['height']);
    const tn = TN_CHOICES.find(c => c.value === values['tnType'])?.label ?? '';
    const device = DEVICE_CHOICES.find(c => c.value === values['device'])?.label ?? '';
    const bmi = calculateBmi(kg, cm);
    const rows: [string, string][] = [
      ['Tipo de terapia', tn],
      ['Dispositivo', device],
      ['Peso', `${formatClinicalNumber(kg)} kg`],
      ['Altura', `${String(cm)} cm`],
      ['IMC (calculado)', bmi === null ? '' : `${formatClinicalNumber(bmi)} kg/m²`],
      ...this.itemsOf(values).map((i): [string, string] => [i.title, i.value]),
    ];

    return rows.filter(([, value]) => value !== '').map(([label, value]) => ({ label, value }));
  }
}
