import { type DynamicLayout } from './dynamic-layout.models';
import { defaultColumns } from './dynamic-layout.ops';
import { recordFromType, recordTypeOf } from './record-types';

/** Modelo de diagramação do sistema (sugestão): grupos com os tipos pré-prontos de cada um. */
export interface LayoutPreset {
  readonly id: string;
  readonly title: string;
  readonly groups: readonly { readonly title: string; readonly typeIds: readonly string[] }[];
}

/** Presets do sistema (v1: só leitura; "salvar como preset" fica para a v2). O primeiro é o padrão de um paciente novo. */
export const LAYOUT_PRESETS: readonly LayoutPreset[] = [
  {
    groups: [
      {
        title: 'Avaliação clínica',
        typeIds: ['tn', 'device', 'weight', 'height', 'bmi', 'nrs', 'sarcf', 'glim'],
      },
      { title: 'Metas nutricionais', typeIds: ['kcal-kg', 'kcal-day', 'prot-kg', 'prot-day'] },
      { title: 'Prescrição', typeIds: ['formula', 'volume', 'schedule'] },
      { title: 'Avaliação nutricional e funcional', typeIds: ['handgrip', 'calf', 'arm', 'calorimetry'] },
    ],
    id: 'padrao',
    title: 'Padrão',
  },
  {
    groups: [
      { title: 'Terapia', typeIds: ['tn', 'device', 'formula', 'flow', 'volume'] },
      { title: 'Monitorização', typeIds: ['weight', 'glycemia', 'bowel', 'diuresis'] },
      { title: 'Metas nutricionais', typeIds: ['kcal-day', 'prot-day'] },
    ],
    id: 'uti-enteral',
    title: 'UTI enteral',
  },
  {
    groups: [
      { title: 'Avaliação', typeIds: ['weight', 'height', 'bmi', 'nrs', 'sarcf', 'handgrip', 'calf'] },
      { title: 'Metas nutricionais', typeIds: ['kcal-kg', 'prot-kg'] },
    ],
    id: 'enfermaria-oral',
    title: 'Enfermaria oral',
  },
  {
    groups: [
      { title: 'Pós-operatório', typeIds: ['tn', 'device', 'glycemia', 'bowel'] },
      { title: 'Avaliação', typeIds: ['weight', 'nrs', 'glim'] },
      { title: 'Metas nutricionais', typeIds: ['kcal-day', 'prot-day'] },
    ],
    id: 'pos-operatorio',
    title: 'Pós-operatório',
  },
];

export const DEFAULT_PRESET = LAYOUT_PRESETS[0];

/** Estrutura inicial de um paciente a partir de um preset (ids novos; tipos desconhecidos são ignorados). */
export function layoutFromPreset(
  patientId: string,
  preset: LayoutPreset,
  context: { readonly by: string; readonly at: string; readonly newId: () => string },
): DynamicLayout {
  const groups = preset.groups.map(g => ({
    id: context.newId(),
    records: g.typeIds.flatMap(typeId => {
      const type = recordTypeOf(typeId);

      return type === null ? [] : [recordFromType(type, context.newId())];
    }),
    title: g.title,
  }));

  return {
    columns: defaultColumns(groups.map(g => g.id)),
    groups,
    patientId,
    updatedAt: context.at,
    updatedBy: context.by,
    version: 1,
  };
}
