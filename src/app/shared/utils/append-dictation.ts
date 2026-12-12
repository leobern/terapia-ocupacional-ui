/** Ditado em campo de texto livre: entra como foi dito, depois do que já estava escrito. Nada passa por modelo. */
export function appendDictation(current: string, spoken: string): string {
  const before = current.trimEnd();

  return before === '' ? spoken.trim() : `${before} ${spoken.trim()}`;
}
