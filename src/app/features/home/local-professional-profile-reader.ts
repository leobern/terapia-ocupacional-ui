import { inject, Injectable } from '@angular/core';

import { readClaims } from '../../shared/auth/jwt-claims';
import { DevTokenService } from '../../shared/dev-backend/dev-token.service';
import { ProfileNameService } from '../../shared/services/profile-name.service';
import { LocalSessionStore } from '../auth/local-session-store';
import { ProfessionalProfile, ProfessionalProfileReader } from './professional-profile';

/** Perfil usado sem sessão real (modo dev com token de teste): o mesmo fixo de antes. */
const FALLBACK_PROFILE: ProfessionalProfile = { name: 'Michelle Franklin', role: 'doctor' };

/**
 * Perfil do profissional a partir do access token da sessão (claim `nomeCompleto`). PENDÊNCIA: o
 * backend não distingue médico dos demais (só ADMIN, GESTOR, TERAPEUTA e RECECIONISTA), então
 * `role` segue `doctor` como antes até o Thiago definir a regra. Sem sessão de login (modo dev) usa o token de teste, para o menu e o perfil mostrarem a mesma pessoa; sem nome em nenhum, usa o perfil fixo.
 */
@Injectable()
export class LocalProfessionalProfileReader extends ProfessionalProfileReader {
  private readonly session = inject(LocalSessionStore);
  private readonly devToken = inject(DevTokenService);
  private readonly editedName = inject(ProfileNameService);

  read(): ProfessionalProfile {
    const { nomeCompleto, usuarioId } = readClaims(this.session.accessToken() ?? this.devToken.current());
    const id = typeof usuarioId === 'number' ? usuarioId : undefined;
    const edited = this.editedName.name();
    const tokenName = typeof nomeCompleto === 'string' ? nomeCompleto.trim() : '';
    const name = edited ?? (tokenName === '' ? FALLBACK_PROFILE.name : tokenName);

    return { ...FALLBACK_PROFILE, ...(id === undefined ? {} : { id }), name };
  }
}
