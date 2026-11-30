// Seleção "armada" do painel da prescrição (#24/#25): ids dos medicamentos marcados. Imutável: cada
// operação devolve uma lista nova e congelada. O kit só arma (nunca lança nem desarma).

/** @typedef {ReadonlyArray<string>} Selection */

/** @type {Selection} */
export const EMPTY_SELECTION = Object.freeze([]);

const freeze = (ids) => Object.freeze([...ids]);

/** @param {Selection} selection @param {string} id */
export const isArmed = (selection, id) => selection.includes(id);

/** Arma o medicamento, ou desarma se já estava. @returns {Selection} */
export function toggleArmed(selection, id) {
  return isArmed(selection, id) ? freeze(selection.filter((s) => s !== id)) : freeze([...selection, id]);
}

/** Soma os itens do kit à seleção, sem repetir. @returns {Selection} */
export function armKit(selection, kit) {
  return freeze([...selection, ...kit.items.filter((id) => !isArmed(selection, id))]);
}

/** @returns {Selection} */
export const clearSelection = () => EMPTY_SELECTION;

/**
 * Medicamentos armados, prontos para lançar: uso local primeiro (a Farmácia Básica avisa de estoque e
 * alergia logo), cada grupo na ordem da lista. Ids que saíram da lista são ignorados.
 * @template {{ id: string, mode: string }} M
 * @param {Selection} selection
 * @param {ReadonlyArray<M>} medications
 * @returns {M[]}
 */
export function armedItems(selection, medications) {
  const armed = medications.filter((m) => isArmed(selection, m.id));
  return [...armed.filter((m) => m.mode === 'local'), ...armed.filter((m) => m.mode !== 'local')];
}
