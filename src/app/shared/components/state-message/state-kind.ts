/** Tipos de estado de tela do sistema (Figma `v2/StateMessage`, seção 16). */
export type StateKind = 'empty' | 'search' | 'error' | 'offline' | 'forbidden' | 'notfound';

/**
 * Qual estado mostrar quando uma carga falha: quem decide é o código, não a tela (Thiago, 2026-11-28).
 * 403 = sem acesso; 404 = não encontrado; sem rede (status 0 ou navegador offline) = sem conexão; qualquer outro erro
 * (500, resposta inválida...) = erro ao carregar. Nunca chamar erro de servidor de "sem conexão".
 */
export function stateKindOfError(
  failure: unknown,
  online = typeof navigator === 'undefined' || navigator.onLine,
): StateKind {
  const status = (failure as { status?: number } | null | undefined)?.status;

  if (status === 403) {
    return 'forbidden';
  }
  if (status === 404) {
    return 'notfound';
  }

  return status === 0 || !online ? 'offline' : 'error';
}
