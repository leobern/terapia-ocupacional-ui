const HAS_WORD = /^(?:ala|alas|posto|bloco|enfermaria)\b/iu;
const BARE_ID = /^(?:\d+[a-z]?|[a-z])$/iu;

/** Grafia oficial da ala digitada num campo: "7" vira "Ala 7". Um nome escrito por extenso fica como está. */
export function wardName(value: string): string {
  const text = value.trim();

  return BARE_ID.test(text) ? `Ala ${text}` : text;
}

/** Valor dito depois da palavra "ala" ("ala Norte"): a palavra faz parte da grafia oficial. */
export function spokenWardName(value: string): string {
  const text = value.trim();

  if (text === '') {
    return '';
  }

  return HAS_WORD.test(text) ? text.replace(/^ala\b/iu, 'Ala') : `Ala ${text}`;
}
