import { MESSAGE_CATEGORIES, MESSAGE_CATEGORY_LABELS, messageCategoryCode } from './message-categories';

describe('message-categories', () => {
  it('tem os 9 tipos e converte rótulo em código', () => {
    expect(MESSAGE_CATEGORIES.length).toBe(9);
    expect(MESSAGE_CATEGORY_LABELS['PEDIDO_VISITA']).toBe('Pedido de visita');
    expect(messageCategoryCode('Farmácia')).toBe('FARMACIA');
    expect(messageCategoryCode('')).toBeUndefined();
  });
});
