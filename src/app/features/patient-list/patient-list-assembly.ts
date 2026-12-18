import {
  attentionLevel,
  type ClinicalParams,
  DEFAULT_CLINICAL_PARAMS,
  patientSituation,
} from '../../shared/clinical-rules/clinical-rules';
import { isReviewDay } from '../patient-hub/plan/review-cadence';
import { CensusPatient, PatientCard } from './patient-list.models';

function ageOn(birthDate: string, day: Date): number {
  const birth = new Date(`${birthDate}T00:00:00`);
  let age = day.getFullYear() - birth.getFullYear();

  if (day.getMonth() < birth.getMonth() || (day.getMonth() === birth.getMonth() && day.getDate() < birth.getDate())) {
    age--;
  }

  return age;
}

function daysBetween(start: string, day: Date): number {
  const from = new Date(`${start}T00:00:00`);
  const to = new Date(day.getFullYear(), day.getMonth(), day.getDate());

  return Math.max(0, Math.round((to.getTime() - from.getTime()) / 86_400_000));
}

/** FR-031: encerrado some a partir da data de efeito (inclusive) e segue visível em datas anteriores. */
function isFollowedOn(p: CensusPatient, day: Date): boolean {
  if (p.followUpEndDate === undefined) {
    return true;
  }
  const end = new Date(`${p.followUpEndDate}T00:00:00`);

  return new Date(day.getFullYear(), day.getMonth(), day.getDate()) < end;
}

/**
 * Monta a worklist (FR-001/FR-002): só pacientes do hospital, cadastrados no Conductia e
 * admitidos pela EMTN; ordem padrão estável por ala e leito.
 */
export function assemblePatientList(
  census: readonly CensusPatient[],
  hospitalId: number,
  day: Date,
  params: ClinicalParams = DEFAULT_CLINICAL_PARAMS,
): readonly PatientCard[] {
  return census
    .filter(
      p =>
        p.hospitalId === hospitalId &&
        p.registeredInConductia &&
        p.admissionStatus === 'ADMITTED_BY_EMTN' &&
        isFollowedOn(p, day),
    )
    .map(p => {
      // A cadência do Plano decide se a reavaliação conta como pendência naquela data (FR-014).
      const reassessmentDue = isReviewDay(p.reviewCadence, day) && p.reassessmentDone !== true;

      return { p, reassessmentDue };
    })
    .map(({ p, reassessmentDue }) => {
      const therapyDays = p.therapyStartDate === null ? null : daysBetween(p.therapyStartDate, day);
      // Prescrita sem registro de "não iniciou": o início é presumido no D1.
      const situation = patientSituation(
        {
          caloriePct: p.adequacy?.caloric ?? null,
          prescribed: p.adequacy !== null,
          proteinPct: p.adequacy?.protein ?? null,
          started: p.adequacy !== null,
        },
        params,
      );

      return {
        attention: attentionLevel(therapyDays === null ? null : therapyDays + 1, situation, false, params),
        p,
        reassessmentDue,
        situation,
        therapyDays,
      };
    })
    .map(({ attention, p, reassessmentDue, situation, therapyDays }) => ({
      adequacy: p.adequacy,
      attention,
      age: p.birthDate === null ? null : ageOn(p.birthDate, day),
      bed: p.bed,
      birthDate: p.birthDate,
      finished: p.pendingTasks === 0 && !reassessmentDue,
      firstEvaluation: p.completedCycles === 0, // `null` (desconhecido) nunca vira primeira avaliação
      id: p.id,
      name: p.name,
      reassessmentDue,
      responsibleName: p.responsibleName ?? null,
      responsibleUserId: p.responsibleUserId ?? null,
      situation,
      therapy: p.therapy,
      therapyDays,
      ward: p.ward,
    }))
    .sort((a, b) => a.ward.localeCompare(b.ward, 'pt-BR') || a.bed.localeCompare(b.bed, 'pt-BR', { numeric: true }));
}
