import { inject, Injectable } from '@angular/core';

import { PrescriptionSource } from '../../patient-hub/prescription/prescription-source';
import { DailyIntake } from './adequacy.models';

/**
 * Porta de leitura dos volumes infundidos do dia (NE/NP) da Prescrição (FT-004-8), já convertidos em
 * kcal e proteína. Somente leitura; `null` quando não há infusão. A implementação real substitui a provisória.
 */
export abstract class InfusedIntakeSource {
  abstract today(patientId: string): Promise<DailyIntake | null>;
}

/** Porta de leitura da estimativa de recordatório alimentar do dia (Avaliação, FT-004-4); `null` se ausente. */
export abstract class FoodRecallSource {
  abstract today(patientId: string): Promise<DailyIntake | null>;
}

/**
 * Aporte do dia = o que a prescrição vigente entrega (Thiago, 2026-12-07): soma, por via ativa, volume × densidade
 * calórica e proteica da fórmula. O sistema ainda não registra o volume efetivamente recebido; quando existir,
 * esta fonte passa a lê-lo. `null` sem prescrição (o resumo mostra a frase de estado vazio).
 */
@Injectable()
export class PrescribedIntakeSource extends InfusedIntakeSource {
  private readonly prescriptions = inject(PrescriptionSource);

  async today(patientId: string): Promise<DailyIntake | null> {
    const active = await this.prescriptions.load(patientId);

    if (active.length === 0) {
      return null;
    }

    return active.reduce<DailyIntake>(
      (sum, p) => ({
        kcal: sum.kcal + p.volumeMl * p.kcalPerMl,
        proteinG: sum.proteinG + p.volumeMl * p.proteinPerMl,
      }),
      { kcal: 0, proteinG: 0 },
    );
  }
}

/** Provisório: só o paciente `p1` tem infusão de exemplo (valores do protótipo 4717-9855). */
@Injectable()
export class ProvisionalInfusedIntakeSource extends InfusedIntakeSource {
  today(patientId: string): Promise<DailyIntake | null> {
    return Promise.resolve(patientId === 'p1' ? { kcal: 1425, proteinG: 82.5 } : null);
  }
}

/** Provisório: ainda não há recordatório coletado. */
@Injectable()
export class ProvisionalFoodRecallSource extends FoodRecallSource {
  today(): Promise<DailyIntake | null> {
    return Promise.resolve(null);
  }
}
