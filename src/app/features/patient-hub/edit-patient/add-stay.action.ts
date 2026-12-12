import { inject, Injectable, Injector } from '@angular/core';

import {
  type RecordField,
  RecordFormComponent,
  RecordFormError,
} from '../../../shared/components/record-form/record-form.component';
import { I18nService } from '../../../shared/services/i18n.service';
import { type ScreenAction } from '../../../shared/services/screen-actions.service';
import { wardName } from '../../../shared/utils/ward-name';
import {
  type CreateInternacaoRequest,
  InternacaoCreationPort,
} from '../../patient-registration/internacao-creation.port';

type Translate = (key: string) => string;

/**
 * "+" da legenda de localização (Thiago, 2026-12-07): formulário com unidade, ala e leito. Nenhum é obrigatório, mas ao
 * menos um precisa ser informado. Cria a internação do paciente.
 */
@Injectable({ providedIn: 'root' })
export class AddStayAction {
  private readonly i18n = inject(I18nService);
  // Resolvido só ao gravar: telas que apenas abrem o Hub não precisam do provedor da API.
  private readonly injector = inject(Injector);

  build(patientId: string, onSaved: () => void): ScreenAction {
    const t = this.t();
    const fields: readonly RecordField[] = [
      { id: 'unit', kind: 'text', label: t('kinds.unidade'), placeholder: 'Ex.: UTI Adulto' },
      { id: 'ward', kind: 'text', label: t('kinds.ala'), placeholder: 'Ex.: Ala 2' },
      { id: 'bedNumber', kind: 'text', label: t('kinds.leito'), placeholder: 'Ex.: 14' },
    ];

    return {
      editor: {
        component: RecordFormComponent,
        description: t('description'),
        inputs: {
          fields,
          formId: 'nova-internacao',
          submit: (values: Readonly<Record<string, string>>): Promise<void> =>
            this.submit(patientId, values, onSaved, t),
          submitLabel: t('save'),
        },
        title: t('title'),
      },
      id: 'add-stay',
      label: t('title'),
    };
  }

  private async submit(
    patientId: string,
    values: Readonly<Record<string, string>>,
    onSaved: () => void,
    t: Translate,
  ): Promise<void> {
    const { unit, ward, bedNumber } = values;

    if (!unit && !ward && !bedNumber) {
      throw new RecordFormError(t('messages.empty'));
    }
    const locations = [
      ...(unit ? [{ locationType: 'UNIDADE' as const, locationValue: unit }] : []),
      ...(ward ? [{ locationType: 'ALA' as const, locationValue: wardName(ward) }] : []),
    ];
    const request: CreateInternacaoRequest = {
      ...(bedNumber ? { bedNumber } : {}),
      ...(locations.length > 0 ? { locations } : {}),
    };

    // Paciente de exemplo (id não numérico) não tem API: nada a gravar.
    if (/^[1-9]\d*$/u.test(patientId)) {
      await this.injector.get(InternacaoCreationPort).create(Number(patientId), request);
    }
    onSaved();
  }

  private t(): Translate {
    return key => this.i18n.t(`addStay.${key}`);
  }
}
