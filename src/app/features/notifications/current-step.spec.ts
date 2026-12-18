import { onlyCurrentStep } from './current-step';
import { type Notification } from './notifications.models';

const task = (id: number, patient: number, kind: Notification['task']): Notification =>
  ({
    createdAt: '2026-12-18T10:00:00Z',
    description: 'x',
    id,
    patient: { id: patient, name: `P${patient}` },
    read: false,
    replies: [],
    replyCount: 0,
    task: kind,
    type: 'patient_task',
  }) as Notification;

describe('onlyCurrentStep', () => {
  it('mostra um passo por paciente, na ordem avaliar, prescrever, evoluir', () => {
    const items = [
      task(1, 1, 'evolution'),
      task(2, 1, 'clinical_assessment'),
      task(3, 1, 'prescription'),
      task(4, 2, 'prescription'),
      task(5, 2, 'evolution'),
    ];

    expect(onlyCurrentStep(items).map(n => n.id)).toEqual([2, 4]);
  });

  it('não mexe em mensagens, comunicados nem tarefa sem paciente', () => {
    const message = { ...task(10, 1, undefined), type: 'patient_message' } as Notification;
    const orphan = { ...task(11, 1, 'evolution'), patient: null } as Notification;
    const noKind = task(12, 3, undefined);

    expect(onlyCurrentStep([message, orphan, noKind, task(13, 3, 'prescription')]).map(n => n.id)).toEqual([
      10, 11, 13,
    ]);
  });
});
