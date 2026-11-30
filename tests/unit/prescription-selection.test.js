import { describe, it, expect } from 'vitest';
import { EMPTY_SELECTION, armKit, armedItems, clearSelection, isArmed, toggleArmed } from '../../src/features/prescription/selection.js';

const MEDS = Object.freeze([
  { id: 'casa-a', mode: 'home' },
  { id: 'local-a', mode: 'local' },
  { id: 'casa-b', mode: 'home' },
  { id: 'local-b', mode: 'local' },
]);

describe('seleção armada', () => {
  it('começa vazia e congelada', () => {
    expect(EMPTY_SELECTION).toEqual([]);
    expect(Object.isFrozen(EMPTY_SELECTION)).toBe(true);
  });

  it('clicar arma; clicar de novo desarma; não muda a seleção anterior', () => {
    const one = toggleArmed(EMPTY_SELECTION, 'casa-a');
    const none = toggleArmed(one, 'casa-a');
    expect(one).toEqual(['casa-a']);
    expect(none).toEqual([]);
    expect(EMPTY_SELECTION).toEqual([]);
    expect(isArmed(one, 'casa-a')).toBe(true);
    expect(Object.isFrozen(one)).toBe(true);
  });

  it('o kit só arma: soma os itens dele sem repetir e sem desarmar o que já estava', () => {
    const before = toggleArmed(EMPTY_SELECTION, 'local-a');
    const after = armKit(before, { items: ['local-a', 'casa-b'] });
    expect(after).toEqual(['local-a', 'casa-b']);
    expect(armKit(after, { items: ['local-a', 'casa-b'] })).toEqual(['local-a', 'casa-b']);
  });

  it('limpar desarma tudo', () => {
    expect(clearSelection()).toBe(EMPTY_SELECTION);
  });

  it('itens a lançar: uso local primeiro, na ordem da lista; ignora id que saiu da lista', () => {
    const sel = Object.freeze(['casa-b', 'sumiu', 'local-b', 'casa-a', 'local-a']);
    expect(armedItems(sel, MEDS).map((m) => m.id)).toEqual(['local-a', 'local-b', 'casa-a', 'casa-b']);
  });
});
