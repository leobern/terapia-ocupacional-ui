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
          c => plain(c.value) === answer || (answer.length >= 3 && plain(c.label).startsWith(answer)),
        );

        return found ? { value: found.value } : { error };
      };
    const yesNo = [
      { label: 'Sim', value: 'yes' },
      { label: 'Não', value: 'no' },
    ];
    const parseYesNo = (raw: string): ConversationParseResult => {
      const answer = plain(raw);

      if (answer.startsWith('s')) {
        return { value: 'yes' };
      }

      return answer.startsWith('n') ? { value: 'no' } : { error: 'Responda sim ou não.' };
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
        options: DEVICE_CHOICES,
        parse: choice(DEVICE_CHOICES, 'Escolha o dispositivo da lista ou "Não tem".'),
        prompt: 'Qual é o dispositivo? Se o paciente não tiver, escolha "Não tem".',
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
        prompt: 'Qual é a altura do paciente? Com o peso eu calculo o IMC.',
      },
      {
        id: 'extras',
        options: yesNo,
        parse: parseYesNo,
        prompt: 'Deseja informar algum outro dado da avaliação clínica? Escolha um atalho depois ou digite o nome.',
      },
      ...this.extraSteps(yesNo, parseYesNo),
      {
        id: 'confirmSave',
        options: [{ label: 'Salvar', primary: true, value: 'save' }],
        parse: (raw): ConversationParseResult =>
          ['salvar', 'sim', 'ok', 'pode salvar'].includes(plain(raw))
            ? { value: 'save' }
            : { error: 'Toque em Salvar para concluir a avaliação.' },
        prompt: 'Confere os dados? Toque em Salvar para concluir.',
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
            device: values['device'] === 'NONE' ? '' : values['device'],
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

  /** Até três dados extras: o nome (com os padrões como atalhos), o valor e "mais algum?". */
  private extraSteps(
    yesNo: readonly { readonly label: string; readonly value: string }[],
    parseYesNo: (raw: string) => ConversationParseResult,
  ): ConversationStep[] {
    const shortcuts = STANDARD_CLINICAL_ITEMS.map(t => ({ label: t.title, value: t.title }));
    const steps: ConversationStep[] = [];

    for (let round = 1; round <= EXTRA_ROUNDS; round++) {
      const asking = (values: Readonly<Record<string, string>>): boolean =>
        round === 1 ? values['extras'] === 'yes' : values[`more${String(round - 1)}`] === 'yes';

      steps.push(
        {
          id: `extraTitle${String(round)}`,
          options: shortcuts,
          parse: (raw, values): ConversationParseResult => {
            const title = raw.trim();
            const used = [1, 2, 3].map(n => values[`extraTitle${String(n)}`]).filter(Boolean);

            if (title === '' || title.length > TITLE_MAX) {
              return { error: 'Informe o nome do dado (até 100 caracteres).' };
            }

            return used.some(u => plain(u) === plain(title))
              ? { error: 'Esse dado já foi informado. Escolha outro.' }
              : { value: STANDARD_CLINICAL_ITEMS.find(t => plain(t.title) === plain(title))?.title ?? title };
          },
          prompt: round === 1 ? 'Qual dado deseja informar?' : 'Qual outro dado deseja informar?',
          when: asking,
        },
        {
          id: `extraValue${String(round)}`,
          parse: (raw): ConversationParseResult =>
            raw.trim() === '' || raw.trim().length > VALUE_MAX
              ? { error: 'Informe o valor (até 100 caracteres).' }
              : { value: raw.trim() },
          prompt: 'Qual é o valor desse dado?',
          when: asking,
        },
      );

      if (round < EXTRA_ROUNDS) {
        steps.push({
          id: `more${String(round)}`,
          options: yesNo,
          parse: parseYesNo,
          prompt: 'Deseja informar mais algum dado?',
          when: asking,
        });
      }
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
