/**
 * Nome do paciente para a tela (jornada do médico, 2026-12-07: nada é obrigatório no cadastro). Sem nome informado,
 * o caso é chamado pelo leito ("Paciente do leito 12"); sem leito, "Paciente sem nome".
 */
export function patientDisplayName(name: string | null | undefined, bed?: string | null): string {
  const text = name?.trim() ?? '';

  if (text !== '') {
    return text;
  }
  const where = bed?.trim() ?? '';

  return where === '' ? 'Paciente sem nome' : `Paciente do leito ${where}`;
}
