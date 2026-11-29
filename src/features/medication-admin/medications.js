// Medicações em texto fixo (F1 da #19). Cada linha é:
//   código | nome | via | quantidade | posologia | tipo de controle
// O código é o CodMedicamento da Farmácia Básica ("-" = sem código, medicamento externo). O tipo de
// controle é o IndTipoControle do SGHx (1 comum, 2/6 antimicrobiano, 5 controlado; vazio = 1).
// Códigos e tipos conferidos no catálogo da skill sghx (referencia/medicamentos_catalogo.csv) e na tela.
import { normalizeRoute } from '../../core/prescription/index.js';

const FIELD_SEPARATOR = '|';
const FIELD_NAMES = 'código | nome | via | quantidade | posologia | controle';
const FIELD_COUNT = 6;
const NO_CODE = '-';
const QUANTITY_MAX = 99999; // máscara "99999" da quantidade no SGHx
export const DOSAGE_MAX = 1024;
export const CONTROL_TYPES = Object.freeze([1, 2, 5, 6]);
const DEFAULT_CONTROL_TYPE = 1;
const DIGITS = /^\d+$/;

export class MedicationParseError extends Error {
  constructor(message) {
    super(message);
    this.name = 'MedicationParseError';
  }
}

const clean = (value) => value.replace(/\s+/g, ' ').trim();
const upper = (value) => value.toLocaleUpperCase('pt-BR');

function parseCode(text) {
  if (text === NO_CODE) return null;
  const code = DIGITS.test(text) ? Number(text) : 0;
  if (code <= 0) throw new MedicationParseError(`Código do medicamento "${text}" inválido (número da Farmácia Básica ou "-")`);
  return code;
}

function parseQuantity(text) {
  const quantity = DIGITS.test(text) ? Number(text) : 0;
  if (quantity < 1 || quantity > QUANTITY_MAX) {
    throw new MedicationParseError(`Quantidade "${text}" inválida (número inteiro de 1 a ${QUANTITY_MAX})`);
  }
  return quantity;
}

function parseDosage(text) {
  if (!text || text === '.') throw new MedicationParseError('Posologia vazia');
  if (text.length > DOSAGE_MAX) throw new MedicationParseError(`Posologia passa de ${DOSAGE_MAX} caracteres`);
  return upper(text);
}

function parseControlType(text) {
  if (!text) return DEFAULT_CONTROL_TYPE;
  const type = DIGITS.test(text) ? Number(text) : NaN;
  if (!CONTROL_TYPES.includes(type)) {
    throw new MedicationParseError(`Tipo de controle "${text}" desconhecido (use ${CONTROL_TYPES.join(', ')} ou deixe vazio)`);
  }
  return type;
}

/**
 * Lê uma medicação em texto fixo.
 * @param {unknown} text
 * @returns {Readonly<{ code: number | null, name: string, route: 'EV' | 'IM' | 'VO' | 'SC',
 *   quantity: number, dosage: string, controlType: number }>}
 * @throws {MedicationParseError} com a mensagem do campo errado
 */
export function parseMedication(text) {
  if (typeof text !== 'string') throw new MedicationParseError('Texto da medicação ausente');
  const parts = text.split(FIELD_SEPARATOR).map(clean);
  if (parts.length !== FIELD_COUNT) {
    throw new MedicationParseError(`A medicação precisa de ${FIELD_COUNT} campos (${FIELD_NAMES}); vieram ${parts.length}`);
  }
  const [codeText, nameText, routeText, quantityText, dosageText, controlText] = parts;
  if (!nameText) throw new MedicationParseError('Nome do medicamento vazio');
  const route = normalizeRoute(routeText);
  if (!route) throw new MedicationParseError(`Via "${routeText}" desconhecida (use EV, IM, VO ou SC)`);
  return Object.freeze({
    code: parseCode(codeText),
    name: upper(nameText),
    route,
    quantity: parseQuantity(quantityText),
    dosage: parseDosage(dosageText),
    controlType: parseControlType(controlText),
  });
}

const testCase = (id, label, text) => Object.freeze({ id, label, medication: parseMedication(text) });

/** Casos de teste da F1: um controlado (C1), um antimicrobiano, um IM, um VO e um SC. */
export const TEST_MEDICATIONS = Object.freeze([
  testCase('c1', 'Haloperidol IM (controlado)',
    '3607 | HALOPERIDOL 5MG/ML SOLUCAO INJETAVEL AMP 1 ML | IM | 1 | APLICAR 1 AMPOLA IM AGORA | 5'),
  testCase('antimicrobiano', 'Penicilina benzatina IM (antimicrobiano)',
    '9164 | BENZILPENICILINA BENZATINA 1.200.000 UI PÓ PARA SUSPENSÃO INJETÁVEL | IM | 1 | APLICAR 1 FRASCO-AMPOLA IM AGORA | 6'),
  testCase('im', 'Diclofenaco IM',
    '163 | DICLOFENACO 75MG SOLUÇÃO INJETAVEL AMP. 3ML | IM | 1 | APLICAR 1 AMPOLA IM AGORA | 1'),
  testCase('vo', 'Dipirona VO',
    '9303 | DIPIRONA SODICA 500 MG COMPRIMIDO | VO | 2 | TOMAR 2 COMPRIMIDOS AGORA | 1'),
  testCase('sc', 'Enoxaparina SC',
    '9188 | ENOXAPARINA SODICA 40 MG (EQUIVALENTE A 100 MG/ML) SOLUÇÃO INJETÁVEL SERINGA 0,4 ML | SC | 1 | APLICAR 1 SERINGA SC AGORA | 1'),
]);

/** Prescrição domiciliar de teste (#59): medicamento externo, sem estoque. */
export const HOME_PRESCRIPTION_TEST = testCase('domiciliar', 'Prescrição domiciliar (teste)',
  '- | DIPIRONA 500MG COMPRIMIDO | VO | 10 | TOMAR 1 COMPRIMIDO DE 6/6 HORAS SE DOR OU FEBRE, POR ATÉ 3 DIAS | ');
