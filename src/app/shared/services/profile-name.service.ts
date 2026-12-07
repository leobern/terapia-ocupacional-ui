import { Injectable, signal } from '@angular/core';

/**
 * Nome do profissional logado depois de editar o perfil. O nome do token só muda no próximo login/renovação, então a
 * tela usa este valor (quando existe) para o novo nome valer em todo o sistema na hora (Thiago, 2026-12-07).
 */
@Injectable({ providedIn: 'root' })
export class ProfileNameService {
  readonly name = signal<string | null>(null);
}
