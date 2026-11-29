// Resumo do paciente no painel: nome, idade/nascimento, sexo, peso, Cartão SUS, CID e entrada.
// Mãe, endereço, telefones, CPF, prontuário e os demais sinais vitais ficam na sessão e NUNCA aparecem aqui.
// Todo texto entra por textContent (nada de innerHTML).
import { ROUNDED_DECIMALS, roundTo } from './vitals.js';

const SEX_LABEL = Object.freeze({ M: 'Masculino', F: 'Feminino' });
const EMPTY = '—';
const CID_PENDING = 'ainda não informado';
const ENTRY_UNREADABLE = 'não foi possível ler o Histórico';

const ageAndBirth = ({ ageText, age, birthDate }) => {
  const agePart = ageText ?? (age === null || age === undefined ? null : `${age} anos`);
  return [agePart, birthDate].filter(Boolean).join(' · ') || EMPTY;
};

/** 22 → "22 kg"; 7.55 → "7,6 kg" (no máximo 1 casa); sem peso, "—". */
const weightText = (vitals) => {
  const kg = typeof vitals?.weightKg === 'number' ? roundTo(vitals.weightKg, ROUNDED_DECIMALS) : null;
  return kg === null ? EMPTY : `${String(kg).replace('.', ',')} kg`;
};

const cidText = (cid) => {
  if (!cid) return CID_PENDING;
  return [cid.code, cid.description].filter(Boolean).join(' – ') || CID_PENDING;
};

/** Sem entrada: "—" (sem acolhimento) ou o aviso, se a leitura do Histórico falhou. */
const entryText = (entry, entryFailed) => {
  if (entry) return [entry.date, entry.time].filter(Boolean).join(' ');
  return entryFailed ? ENTRY_UNREADABLE : EMPTY;
};

/**
 * Linhas do resumo, na ordem em que aparecem.
 * @param {object} patient resultado de parsePatient
 * @param {{ entryFailed?: boolean }} [options] a leitura da entrada no Histórico falhou (não vai para a sessão)
 * @returns {ReadonlyArray<Readonly<{ key: string, label: string, value: string }>>}
 */
export function buildSummary(patient, { entryFailed = false } = {}) {
  const row = (key, label, value) => Object.freeze({ key, label, value });
  return Object.freeze([
    row('name', 'Nome', patient.name ?? EMPTY),
    row('ageBirth', 'Idade / nascimento', ageAndBirth(patient)),
    row('sex', 'Sexo', SEX_LABEL[patient.sex] ?? patient.sex ?? EMPTY),
    row('weight', 'Peso', weightText(patient.vitals)),
    row('susCard', 'Cartão SUS', patient.susCard ?? EMPTY),
    row('cid', 'CID', cidText(patient.cid)),
    row('entry', 'Entrada', entryText(patient.entry, entryFailed)),
  ]);
}

/**
 * Desenha o resumo (ou a mensagem, sem paciente) dentro de `el`.
 * @param {HTMLElement} el
 * @param {{ patient: object | null, message?: string, entryFailed?: boolean }} view
 */
export function renderSummary(el, { patient, message, entryFailed = false }) {
  const doc = el.ownerDocument;
  el.replaceChildren();
  if (!patient) {
    const note = doc.createElement('div');
    note.setAttribute('data-role', 'message');
    note.textContent = message ?? EMPTY;
    el.append(note);
    return;
  }
  const list = doc.createElement('dl');
  for (const { key, label, value } of buildSummary(patient, { entryFailed })) {
    const term = doc.createElement('dt');
    term.textContent = label;
    const detail = doc.createElement('dd');
    detail.setAttribute('data-role', key);
    detail.textContent = value;
    list.append(term, detail);
  }
  el.append(list);
}
