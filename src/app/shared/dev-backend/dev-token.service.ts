import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { environment } from '@environments/environment';
import { map, Observable, shareReplay, tap } from 'rxjs';

/**
 * Token de TESTE da médica do seed (Mariana Rezende, vínculo aprovado ao hospital 1), só para desenvolvimento local (`ng serve --configuration local`).
 * Vem de `GET /api/v1/dev/token`, que só existe no backend em perfil dev. Será substituído
 * pela sessão real quando o login (EP-001) estiver integrado.
 */
@Injectable({ providedIn: 'root' })
export class DevTokenService {
  static readonly path = '/v1/dev/token';
  /** Médica do seed de dev (Thiago, 2026-12-07): o usuário padrão do ambiente local é médico. */
  static readonly email = 'mariana.rezende@conductia.com';
  /** Chave onde o usuário de dev escolhido fica guardado no navegador. */
  static readonly storageKey = 'conductia:dev-user';
  /** Atalhos do `?usuario=` (ex.: `?usuario=gestor` para ver os menus de Farmácia e Equipe). */
  static readonly users: Readonly<Record<string, string>> = {
    admin: 'admin@conductia.com',
    almira: 'almira@conductia.com',
    filippa: 'filippa@conductia.com',
    gestor: 'gestor@conductia.com',
    jairo: 'jairo@conductia.com',
    mariana: 'mariana.rezende@conductia.com',
  };

  /** Token de dev já obtido: o perfil (Gestor, Admin...) sai dele quando não há sessão de login (menus por perfil). */
  readonly current = signal<string | null>(null);

  private readonly http = inject(HttpClient);
  private token$?: Observable<string>;

  /**
   * Usuário de dev em uso: `?usuario=gestor` (guardado até trocar; `?usuario=mariana` volta ao padrão), senão o último
   * escolhido, senão a Mariana. Só vale no modo local de desenvolvimento.
   */
  static currentEmail(): string {
    try {
      const asked = new URLSearchParams(window.location.search).get('usuario');

      if (asked !== null && asked in DevTokenService.users) {
        window.localStorage.setItem(DevTokenService.storageKey, DevTokenService.users[asked]);
      }

      return window.localStorage.getItem(DevTokenService.storageKey) ?? DevTokenService.email;
    } catch {
      return DevTokenService.email;
    }
  }

  token(): Observable<string> {
    this.token$ ??= this.http
      .get<{ accessToken: string }>(`${environment.apiBaseUrl}${DevTokenService.path}`, {
        params: { email: DevTokenService.currentEmail() },
      })
      .pipe(
        map(response => response.accessToken),
        tap(token => this.current.set(token)),
        shareReplay({ bufferSize: 1, refCount: false }),
      );

    return this.token$;
  }
}
