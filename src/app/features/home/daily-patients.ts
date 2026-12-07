/** Resumo de pacientes do dia de um hospital. */
export interface DailyPatientsSummary {
  readonly patientCount: number;
  /** Média das adequações de quem tem prescrição ativa; `null` quando ninguém tem (a tela não mostra 0%). */
  readonly averageCaloricPercentage: number | null;
  readonly averageProteinPercentage: number | null;
}

/**
 * Porta de leitura da contagem de pacientes do dia por hospital.
 * Sem contrato de API documentado: a implementação real substitui a provisória em `app.config.ts`.
 */
export abstract class DailyPatientsSource {
  abstract loadForDay(hospitalId: number, day: Date): Promise<DailyPatientsSummary>;
}
