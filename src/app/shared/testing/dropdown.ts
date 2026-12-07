/**
 * Auxiliar de testes do `app-dropdown-select`: abre a lista pelo gatilho (botão) e escolhe a opção pelo texto.
 * `detect` roda a detecção de mudanças do fixture entre os passos.
 */
export function dropdownOptions(trigger: HTMLElement, detect: () => void): HTMLElement[] {
  trigger.click();
  detect();

  return Array.from((trigger.parentElement as HTMLElement).querySelectorAll<HTMLElement>('li[role="option"]'));
}

export function pickDropdown(trigger: HTMLElement, optionLabel: string, detect: () => void): void {
  const options = dropdownOptions(trigger, detect);

  options.find(o => o.textContent.trim() === optionLabel)?.click();
  detect();
}
