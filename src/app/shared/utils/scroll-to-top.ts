/**
 * Leva o elemento ao topo da área rolável mais próxima (o balão do usuário sobe e vira o primeiro item da tela, como nas
 * ferramentas de IA; rolando para cima o usuário revê o que estava antes). Sem área rolável, usa `scrollIntoView`.
 */
export function scrollToTop(target: HTMLElement): void {
  let container: HTMLElement | null = target.parentElement;

  while (container && !/(auto|scroll)/u.test(getComputedStyle(container).overflowY)) {
    container = container.parentElement;
  }
  if (!container) {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });

    return;
  }
  const top = target.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop;

  container.scrollTo({ behavior: 'smooth', top });
}
