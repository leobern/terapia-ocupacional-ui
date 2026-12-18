/** Tipos fechados de mensagem (Thiago, 2026-12-18). O código é o do backend (`categoria`). */
export const MESSAGE_CATEGORIES: readonly { readonly code: string; readonly label: string }[] = [
  { code: 'PEDIDO_VISITA', label: 'Pedido de visita' },
  { code: 'DEMANDA_INTERNA', label: 'Demanda interna' },
  { code: 'POTENCIAL_ADMISSAO', label: 'Potencial admissão' },
  { code: 'ALTA_PREVISTA', label: 'Alta prevista' },
  { code: 'EXAMES', label: 'Exames' },
  { code: 'ATENCAO_TERAPIA', label: 'Atenção à terapia' },
  { code: 'RECALCULAR_META', label: 'Recalcular meta' },
  { code: 'FARMACIA', label: 'Farmácia' },
  { code: 'OUTRO', label: 'Outro' },
];

export const MESSAGE_CATEGORY_LABELS: Readonly<Record<string, string>> = Object.fromEntries(
  MESSAGE_CATEGORIES.map(c => [c.code, c.label]),
);

/** Código do backend a partir do rótulo escolhido na lista; rótulo vazio ou desconhecido = sem tipo. */
export function messageCategoryCode(label: string): string | undefined {
  return MESSAGE_CATEGORIES.find(c => c.label === label)?.code;
}
