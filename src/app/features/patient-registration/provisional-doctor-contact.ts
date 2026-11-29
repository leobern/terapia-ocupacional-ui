import { Injectable } from '@angular/core';

import { DoctorContactPort } from './doctor-contact.port';
import { type CreateDoctorRequest, type DoctorContact } from './responsible-doctor';

/** Fonte provisória (modo local, sem API): guarda os contatos só na memória da sessão. */
@Injectable()
export class ProvisionalDoctorContact extends DoctorContactPort {
  private readonly contacts: DoctorContact[] = [];

  list(): Promise<readonly DoctorContact[]> {
    return Promise.resolve([...this.contacts].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')));
  }

  create(request: CreateDoctorRequest): Promise<DoctorContact> {
    const contact: DoctorContact = {
      id: this.contacts.length + 1,
      name: request.name,
      onPlatform: false,
      phone: request.phone,
      specialty: request.specialty,
    };

    this.contacts.push(contact);

    return Promise.resolve(contact);
  }

  assign(_: string, doctor: DoctorContact): Promise<DoctorContact> {
    return Promise.resolve(doctor);
  }
}
