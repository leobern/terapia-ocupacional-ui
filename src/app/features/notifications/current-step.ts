import { type Notification, type NotificationTask } from './notifications.models';

/** Ordem dos degraus de um paciente cadastrado: primeiro avaliar, depois prescrever, depois evoluir. */
const STEP_ORDER: readonly NotificationTask[] = ['clinical_assessment', 'prescription', 'evolution'];

/**
 * Notificações em degraus (Thiago, 2026-12-18): de cada paciente aparece um próximo passo por vez; o seguinte só surge
 * quando o anterior é feito. Só as tarefas do paciente (`patient_task`) são escalonadas; mensagens e comunicados
 * seguem como estão.
 */
export function onlyCurrentStep(items: readonly Notification[]): readonly Notification[] {
  const rank = (n: Notification): number => STEP_ORDER.indexOf(n.task ?? 'evolution');
  const first = new Map<string, Notification>();

  for (const item of items) {
    if (item.type === 'patient_task' && item.patient != null) {
      const key = String(item.patient.id);
      const current = first.get(key);

      if (current === undefined || rank(item) < rank(current)) {
        first.set(key, item);
      }
    }
  }

  return items.filter(
    item => item.type !== 'patient_task' || item.patient == null || first.get(String(item.patient.id)) === item,
  );
}
