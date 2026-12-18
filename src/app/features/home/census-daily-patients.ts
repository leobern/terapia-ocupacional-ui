import { inject, Injectable } from '@angular/core';

import { ClinicalParamsService } from '../../shared/clinical-rules/clinical-params.service';
import { assemblePatientList } from '../patient-list/patient-list-assembly';
import { PatientListSource } from '../patient-list/patient-list-source';
import { DailyPatientsSource, DailyPatientsSummary } from './daily-patients';

function average(values: readonly number[]): number | null {
  return values.length === 0 ? null : Math.round(values.reduce((sum, v) => sum + v, 0) / values.length);
}

/**
 * Resumo do dia calculado a partir do censo (Thiago, 2026-11-25): o contador é o total de pacientes acompanhados no dia e
 * o gráfico é a média das adequações calórica e proteica desses pacientes (quem não tem prescrição ativa fica fora da média).
 */
@Injectable()
export class CensusDailyPatientsSource extends DailyPatientsSource {
  private readonly census = inject(PatientListSource);
  private readonly clinicalParams = inject(ClinicalParamsService);

  async loadForDay(hospitalId: number, day: Date): Promise<DailyPatientsSummary> {
    // Mesma montagem da lista de pacientes: o contador e a lista sempre batem.
    const [census, params] = await Promise.all([
      this.census.loadCensus(hospitalId, day),
      this.clinicalParams.forHospital(hospitalId),
    ]);
    const patients = assemblePatientList(census, hospitalId, day, params);
    const caloric = patients.flatMap(p => (p.adequacy?.caloric == null ? [] : [p.adequacy.caloric]));
    const protein = patients.flatMap(p => (p.adequacy?.protein == null ? [] : [p.adequacy.protein]));

    return {
      averageCaloricPercentage: average(caloric),
      averageProteinPercentage: average(protein),
      patientCount: patients.length,
      situations: {
        adjusting: patients.filter(p => p.situation === 'adjusting').length,
        awaitingStart: patients.filter(p => p.situation === 'awaiting-start').length,
        onTarget: patients.filter(p => p.situation === 'on-target').length,
      },
    };
  }
}
