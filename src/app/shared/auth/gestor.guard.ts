import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { Role, SessionRoleReader } from './session-role';

/** Libera a rota para o gestor e para o administrador (que acessa tudo na v1); os demais voltam para a Home. */
export const gestorGuard: CanActivateFn = () =>
  [Role.GESTOR, Role.ADMIN].includes(inject(SessionRoleReader).read() as Role) ||
  inject(Router).createUrlTree(['/home']);
