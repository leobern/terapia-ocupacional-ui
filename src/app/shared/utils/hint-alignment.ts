/**
 * Alinhamento da legenda acima do campo de mensagem (Thiago, 2026-11-29): à direita só quando fala de áudio
 * ("Você também pode enviar via áudio."), pois fica sobre o botão de áudio; em qualquer outro assunto, centralizada.
 */
export function isAudioHint(text: string): boolean {
  return /[aá]udio/i.test(text);
}
