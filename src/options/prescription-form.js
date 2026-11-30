// Peças sem DOM da página de Prescrição das opções (#26): rascunho ⇄ configuração, ids, ordem,
// importação e a busca na lista da Farmácia Básica. O controlador (prescription-page.js) só liga ao DOM.
import { normalizeText } from '../core/dom/index.js';
import { BASIC_PHARMACY } from '../core/prescription/pharmacy.js';
import { validatePrescription } from '../core/prescription/model.js';

const ID_MAX = 40;
const SEARCH_LIMIT = 50;
const upper = (text) => String(text ?? '').trim().replace(/\s+/g, ' ').toLocaleUpperCase('pt-BR');
const trimmed = (text) => String(text ?? '').trim().replace(/\s+/g, ' ');
const toQuantity = (value) => {
  const text = String(value ?? '').trim();
  return text === '' ? Number.NaN : Number(text);
};

/** Rótulo → identificador ("Paracetamol (casa)" → "paracetamol-casa"), único entre `taken`. */
export function uniqueId(label, taken, fallback = 'item') {
  const base = normalizeText(label).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, ID_MAX - 3) || fallback;
  if (!taken.has(base)) return base;
  for (let n = 2; ; n += 1) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

/**
 * Medicamento do rascunho (texto dos campos) → valor da configuração. O nome de uso local nunca é
 * normalizado: precisa ficar idêntico ao do SGHx.
 */
export function normalizeMedication(med) {
  return {
    id: med.id,
    label: trimmed(med.label),
    mode: med.mode,
    code: med.mode === 'local' ? Number(med.code) : 0,
    name: med.mode === 'local' ? med.name : upper(med.name),
    route: med.route,
    quantity: toQuantity(med.quantity),
    dosage: upper(med.dosage),
  };
}

const normalizeKit = (kit) => ({ id: kit.id, label: trimmed(kit.label), items: [...kit.items] });

/** Rascunho → configuração `prescription`. */
export const draftToPrescription = (draft) => ({
  medications: draft.medications.map(normalizeMedication),
  kits: draft.kits.map(normalizeKit),
});

/** Move o item `index` uma posição (`delta` = -1 sobe, +1 desce). Lista nova. */
export function moveItem(list, index, delta) {
  const target = index + delta;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/** Tira o medicamento da lista e de todos os kits. */
export const removeMedication = (draft, id) => ({
  medications: draft.medications.filter((m) => m.id !== id),
  kits: draft.kits.map((k) => ({ ...k, items: k.items.filter((item) => item !== id) })),
});

/** Itens da Farmácia Básica cujo nome contém a busca (sem acento nem caixa). */
export function searchPharmacy(query, limit = SEARCH_LIMIT) {
  const term = normalizeText(query);
  return BASIC_PHARMACY.filter((item) => !term || normalizeText(item.name).includes(term)).slice(0, limit);
}

/** Onde está o erro, em português ("Dipirona EV", "Kit Dor"), a partir do caminho. */
export function describeError({ path, message }, prescription) {
  const [, list, index] = path.split('.');
  const entry = prescription[list]?.[Number(index)];
  if (!entry) return message;
  const what = list === 'kits' ? 'Kit' : 'Medicamento';
  return `${what} ${entry.label || Number(index) + 1}: ${message}`;
}

/**
 * Texto colado → configuração `prescription` validada.
 * @param {string} text
 * @returns {{ value: { medications: object[], kits: object[] } } | { error: string }}
 */
export function parseImport(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: 'O texto não é um JSON válido.' };
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return { error: 'Importação recusada: esperado { "medications": [...], "kits": [...] }.' };
  }
  const value = { medications: data.medications, kits: data.kits };
  const errors = validatePrescription(value);
  if (errors.length) return { error: `Importação recusada: ${errors.slice(0, 3).map((e) => describeError(e, value)).join('; ')}` };
  return { value };
}
