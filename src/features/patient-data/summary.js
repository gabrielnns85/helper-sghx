// Resumo do paciente no painel: só nome, idade/nascimento, sexo, Cartão SUS, CID e entrada.
// Mãe, endereço, telefones, CPF e prontuário ficam na sessão e NUNCA aparecem aqui.
// Todo texto entra por textContent (nada de innerHTML).

const SEX_LABEL = Object.freeze({ M: 'Masculino', F: 'Feminino' });
const EMPTY = '—';
const CID_PENDING = 'ainda não informado';

const ageAndBirth = ({ ageText, age, birthDate }) => {
  const agePart = ageText ?? (age === null || age === undefined ? null : `${age} anos`);
  return [agePart, birthDate].filter(Boolean).join(' · ') || EMPTY;
};

const cidText = (cid) => {
  if (!cid) return CID_PENDING;
  return [cid.code, cid.description].filter(Boolean).join(' – ') || CID_PENDING;
};

const entryText = (entry) => (entry ? [entry.date, entry.time].filter(Boolean).join(' ') : EMPTY);

/**
 * Linhas do resumo, na ordem em que aparecem.
 * @param {object} patient resultado de parsePatient
 * @returns {ReadonlyArray<Readonly<{ key: string, label: string, value: string }>>}
 */
export function buildSummary(patient) {
  const row = (key, label, value) => Object.freeze({ key, label, value });
  return Object.freeze([
    row('name', 'Nome', patient.name ?? EMPTY),
    row('ageBirth', 'Idade / nascimento', ageAndBirth(patient)),
    row('sex', 'Sexo', SEX_LABEL[patient.sex] ?? patient.sex ?? EMPTY),
    row('susCard', 'Cartão SUS', patient.susCard ?? EMPTY),
    row('cid', 'CID', cidText(patient.cid)),
    row('entry', 'Entrada', entryText(patient.entry)),
  ]);
}

/**
 * Desenha o resumo (ou a mensagem, sem paciente) dentro de `el`.
 * @param {HTMLElement} el
 * @param {{ patient: object | null, message?: string }} view
 */
export function renderSummary(el, { patient, message }) {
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
  for (const { key, label, value } of buildSummary(patient)) {
    const term = doc.createElement('dt');
    term.textContent = label;
    const detail = doc.createElement('dd');
    detail.setAttribute('data-role', key);
    detail.textContent = value;
    list.append(term, detail);
  }
  el.append(list);
}
