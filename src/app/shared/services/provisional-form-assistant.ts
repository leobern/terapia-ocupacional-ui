import { Injectable } from '@angular/core';

import { FormAssistant, type FormAssistResult } from './form-assistant';

/** Provisório (sem IA): não preenche nada; o painel avisa e o usuário segue no cadastro manual. */
@Injectable()
export class ProvisionalFormAssistant extends FormAssistant {
  fill(): Promise<FormAssistResult | null> {
    return Promise.resolve(null);
  }

  warmUp(): void {
    // sem serviço de IA não há o que acordar
  }
}
