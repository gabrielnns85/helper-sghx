// Lista de medicamentos e kits da prescrição (#24–#27): regras de valor usadas pela configuração
// (settings-rules.js), pela página de opções e pelo painel. Sem DOM e sem chrome.*.
//
// Medicamento: { id, label, mode, code, name, route, quantity, dosage }
//   mode 'local' → Farmácia Básica com Uso Local: `code` da lista lida do SGHx e `name` idêntico ao dela.
//   mode 'home'  → prescrição domiciliar pela aba externo: `code` 0 e `name` em texto livre.
// Kit: { id, label, items: [id de medicamento] } — só arma os itens no painel.
//
// Texto livre (rótulo, nome domiciliar, posologia) justificado na #24: é texto de prescrição do médico,
// nunca dado de paciente; limitado em tamanho e caracteres e sempre exibido por textContent.
import { findBasicItem } from './pharmacy.js';
import { ROUTES } from './routes.js';

export const MEDICATION_MODES = Object.freeze(['local', 'home']);
export const MEDICATIONS_MAX = 80;
export const KITS_MAX = 20;
export const KIT_ITEMS_MAX = 20;
export const LABEL_MAX = 40;
export const HOME_NAME_MIN = 3;
export const HOME_NAME_MAX = 120;
export const DOSAGE_MAX = 1024;
export const QUANTITY_MAX = 99999; // máscara "99999" da quantidade no SGHx
const HOME_CODE = 0;
const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/;
// Sem quebras de linha, caracteres de controle (C0/C1), invisíveis (largura zero, separadores de linha,
// inversão de direção), nem < > (nada que pareça HTML).
// eslint-disable-next-line no-control-regex -- a regex existe para recusar caracteres de controle
const SAFE_TEXT = /^[^\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff<>]*$/;

const MEDICATION_KEYS = Object.freeze(['code', 'dosage', 'id', 'label', 'mode', 'name', 'quantity', 'route']);
const KIT_KEYS = Object.freeze(['id', 'items', 'label']);

/** @typedef {{ path: string, message: string }} ModelError */

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const hasExactKeys = (v, keys) => isPlainObject(v) && Object.keys(v).sort().join() === keys.join();
const isText = (v) => typeof v === 'string';
const check = (ok, path, message) => (ok ? [] : [{ path, message }]);
const upper = (text) => text.toLocaleUpperCase('pt-BR');

/** "." (o padrão do SGHx nas Recomendações) conta como vazio. */
export const isBlankDosage = (text) => !isText(text) || text.trim() === '' || text.trim() === '.';

function textErrors(value, path, field, { min = 1, max }) {
  if (!isText(value) || value.trim().length < min || value.length > max) {
    return [{ path, message: `${field}: de ${min} a ${max} caracteres` }];
  }
  return [
    ...check(SAFE_TEXT.test(value), path, `${field}: sem quebra de linha nem caracteres especiais ou invisíveis (< >)`),
    ...check(value === value.trim(), path, `${field}: sem espaço sobrando no começo ou no fim`),
  ];
}

function nameErrors(med, path) {
  if (med.mode === 'home') {
    return [
      ...check(med.code === HOME_CODE, `${path}.code`, 'Medicamento domiciliar não usa código da Farmácia Básica'),
      ...textErrors(med.name, `${path}.name`, 'Nome', { min: HOME_NAME_MIN, max: HOME_NAME_MAX }),
      ...check(!isText(med.name) || med.name === upper(med.name), `${path}.name`, 'Nome: em maiúsculas'),
    ];
  }
  const item = Number.isInteger(med.code) ? findBasicItem(med.code) : null;
  if (!item) return [{ path: `${path}.code`, message: `Código ${med.code} não está na Farmácia Básica do SGHx` }];
  return check(med.name === item.name, `${path}.name`, `Use o nome exato do SGHx: "${item.name}"`);
}

function medicationErrors(med, path) {
  if (!hasExactKeys(med, MEDICATION_KEYS)) return [{ path, message: `Medicamento com campos diferentes de: ${MEDICATION_KEYS.join(', ')}` }];
  if (!MEDICATION_MODES.includes(med.mode)) return [{ path: `${path}.mode`, message: 'Destino: uso local ou domiciliar' }];
  const { quantity, dosage } = med;
  return [
    ...check(isText(med.id) && ID_PATTERN.test(med.id), `${path}.id`, 'Identificador: letras minúsculas, números e hífen'),
    ...textErrors(med.label, `${path}.label`, 'Rótulo', { max: LABEL_MAX }),
    ...nameErrors(med, path),
    ...check(Object.hasOwn(ROUTES, med.route), `${path}.route`, `Via: ${Object.keys(ROUTES).join(', ')}`),
    ...check(Number.isInteger(quantity) && quantity >= 1 && quantity <= QUANTITY_MAX, `${path}.quantity`,
      `Quantidade: número inteiro de 1 a ${QUANTITY_MAX}`),
    ...(isBlankDosage(dosage)
      ? [{ path: `${path}.dosage`, message: 'Posologia vazia' }]
      : [
        ...textErrors(dosage, `${path}.dosage`, 'Posologia', { max: DOSAGE_MAX }),
        ...check(dosage === upper(dosage), `${path}.dosage`, 'Posologia: em maiúsculas'),
      ]),
  ];
}

/** Ids repetidos em `list` (primeira repetição de cada um) viram erro em `path`. */
function duplicateErrors(ids, path, what) {
  const seen = new Set();
  return ids.flatMap((id, i) => {
    if (!seen.has(id)) { seen.add(id); return []; }
    return [{ path: `${path}.${i}`, message: `${what} repetido: "${id}"` }];
  });
}

/** O mesmo medicamento duas vezes (código no uso local, nome no domiciliar) apareceria como "já estava". */
function sameMedicationErrors(medications, path) {
  const seen = new Set();
  return medications.flatMap((m, i) => {
    if (!isPlainObject(m)) return [];
    const key = m.mode === 'local' ? `local:${m.code}` : `home:${m.name}`;
    if (!seen.has(key)) { seen.add(key); return []; }
    return [{ path: `${path}.${i}`, message: `"${m.name}" já está na lista` }];
  });
}

function kitErrors(kit, path, medIds) {
  if (!hasExactKeys(kit, KIT_KEYS)) return [{ path, message: `Kit com campos diferentes de: ${KIT_KEYS.join(', ')}` }];
  const items = Array.isArray(kit.items) ? kit.items : [];
  return [
    ...check(isText(kit.id) && ID_PATTERN.test(kit.id), `${path}.id`, 'Identificador: letras minúsculas, números e hífen'),
    ...textErrors(kit.label, `${path}.label`, 'Rótulo', { max: LABEL_MAX }),
    ...check(Array.isArray(kit.items), `${path}.items`, 'Itens do kit: uma lista'),
    ...check(items.length >= 1, `${path}.items`, 'O kit precisa de ao menos um medicamento'),
    ...check(items.length <= KIT_ITEMS_MAX, `${path}.items`, `No máximo ${KIT_ITEMS_MAX} medicamentos por kit`),
    ...items.flatMap((id, i) => check(medIds.has(id), `${path}.items.${i}`, `Medicamento "${id}" do kit não está na lista`)),
    ...duplicateErrors(items, `${path}.items`, 'Medicamento'),
  ];
}

function listErrors(list, path, max, what) {
  if (!Array.isArray(list)) return [{ path, message: `${what}: esperado uma lista` }];
  return check(list.length <= max, path, `No máximo ${max} ${what.toLowerCase()}`);
}

/**
 * Erros da lista de medicamentos e kits (lista vazia = válida).
 * @param {{ medications: unknown, kits: unknown }} value
 * @returns {ModelError[]}
 */
export function validatePrescription({ medications, kits }) {
  const base = 'prescription';
  const listProblems = [
    ...listErrors(medications, `${base}.medications`, MEDICATIONS_MAX, 'Medicamentos'),
    ...listErrors(kits, `${base}.kits`, KITS_MAX, 'Kits'),
  ];
  if (!Array.isArray(medications) || !Array.isArray(kits)) return listProblems;
  const medIds = new Set(medications.filter(isPlainObject).map((m) => m.id));
  return [
    ...listProblems,
    ...medications.flatMap((m, i) => medicationErrors(m, `${base}.medications.${i}`)),
    ...duplicateErrors(medications.map((m) => m?.id), `${base}.medications`, 'Identificador de medicamento'),
    ...sameMedicationErrors(medications, `${base}.medications`),
    ...kits.flatMap((k, i) => kitErrors(k, `${base}.kits.${i}`, medIds)),
    ...duplicateErrors(kits.map((k) => k?.id), `${base}.kits`, 'Identificador de kit'),
  ];
}
