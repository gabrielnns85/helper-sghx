// Validação dos dados lidos. O nome é o que decide se vale guardar: lendo o lugar errado da tela
// pode vir um rótulo do sistema ("Paciente", "Consulta Médica"…) no lugar do nome.

/** Rótulos do sistema que não são nome de pessoa (comparados sem acento, em maiúsculas). */
export const SYSTEM_LABELS = Object.freeze([
  'PACIENTE',
  'NOME',
  'NOME DO PACIENTE',
  'NOME DO USUARIO',
  'USUARIO',
  'CONSULTA',
  'CONSULTA MEDICA',
  'ATENDIMENTO',
  'FILA',
  'FILA DE ATENDIMENTO',
  'NOME SOCIAL',
  'NAO INFORMADO',
  'SEM NOME',
  'CARREGANDO',
]);

const MIN_NAME_LENGTH = 3;
const SUS_CARD_LENGTH = 15;
const BIRTH_DATE = /^\d{2}\/\d{2}\/\d{4}$/;

const normalizeLabel = (value) =>
  value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[:.]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * @param {unknown} name
 * @returns {Readonly<{ valid: boolean, error: string | null }>}
 */
export function validateName(name) {
  const fail = (error) => Object.freeze({ valid: false, error });
  if (typeof name !== 'string' || name.trim() === '') return fail('Nome vazio');
  const normalized = normalizeLabel(name);
  if (normalized.length < MIN_NAME_LENGTH) return fail('Nome curto demais');
  if (!/\p{L}/u.test(normalized)) return fail('Nome sem letras');
  if (SYSTEM_LABELS.includes(normalized)) return fail('O texto lido é um rótulo do sistema, não um nome');
  return Object.freeze({ valid: true, error: null });
}

/**
 * Erros por campo; só o nome impede guardar (`blocking`). Outros campos fora do formato
 * ficam registrados, mas o resumo e a sessão seguem com o que foi lido.
 * @param {{ name?: unknown, birthDate?: unknown, susCard?: unknown }} patient
 * @returns {Readonly<{ valid: boolean, blocking: boolean, errors: Readonly<Record<string, string>> }>}
 */
export function validatePatient(patient) {
  const errors = {};
  const name = validateName(patient?.name);
  if (!name.valid) errors.name = name.error;
  if (patient?.birthDate != null && !BIRTH_DATE.test(patient.birthDate)) errors.birthDate = 'Data de nascimento fora do formato dd/mm/aaaa';
  if (patient?.susCard != null && String(patient.susCard).length !== SUS_CARD_LENGTH) errors.susCard = 'Cartão SUS sem 15 dígitos';
  return Object.freeze({ valid: Object.keys(errors).length === 0, blocking: 'name' in errors, errors: Object.freeze(errors) });
}
