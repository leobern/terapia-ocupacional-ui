import { type ConductAction, conductLabel } from './conduct';
import { modalityLabel, type Prescription } from './prescription.models';

const ROUTE_LABEL: Readonly<Record<string, string>> = {
  NE: 'Nutrição enteral',
  NP: 'Nutrição parenteral',
  VO: 'Via oral',
};

function number(value: number): string {
  return String(Math.round(value * 100) / 100).replace('.', ',');
}

/**
 * Texto consolidado da prescrição do dia para colar no sistema do hospital (Thiago, 2026-12-18). Montagem determinística
 * (a IA, quando ligada, melhora o texto). Só entra o que foi informado: linha sem dado some.
 */
export function prescriptionLaunchText(
  prescription: Prescription,
  conduct?: { readonly action: ConductAction; readonly reason?: string },
): string {
  const lines = [ROUTE_LABEL[prescription.route] ?? prescription.route];

  if (conduct !== undefined) {
    const label = conductLabel(conduct.action);
    const reason = (conduct.reason ?? '').trim();

    const because = reason === '' ? '' : ` — ${reason}`;

    lines.push(`Conduta: ${label}${because}`);
  }
  if (prescription.formulaName !== '') {
    lines.push(`Fórmula: ${prescription.formulaName}`);
  }
  if (prescription.volumeMl > 0) {
    const rate = prescription.modality === 'continuous' ? ` (${number(prescription.volumeMl / 24)} mL/h)` : '';

    lines.push(`Volume: ${number(prescription.volumeMl)} mL/dia${rate}`);
    lines.push(
      `Aporte: ${number(prescription.volumeMl * prescription.kcalPerMl)} kcal · ${number(prescription.volumeMl * prescription.proteinPerMl)} g de proteína`,
    );
  }

  const start = prescription.startTime === '' ? '' : `, início ${prescription.startTime}`;

  lines.push(`Administração: ${modalityLabel(prescription.modality)}${start}`);
  if (prescription.pauseTimes.some(t => t !== '')) {
    lines.push(`Pausas: ${prescription.pauseTimes.filter(t => t !== '').join(', ')}`);
  }
  if (prescription.nursingNotes.trim() !== '') {
    lines.push(`Observações: ${prescription.nursingNotes.trim()}`);
  }

  return lines.join('\n');
}
