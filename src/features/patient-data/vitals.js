// Sinais vitais e peso, lidos da aba Objetivo (skill sghx, MAPA.md §3). Os inputs não têm id nem name
// úteis (a aba fica oculta na consulta complementar, mas os campos seguem no DOM): acham-se pelo texto
// do label, no mesmo bloco. Valor vazio, inválido ou fora do plausível vira null; nada aqui lança.
import { text } from './format.js';

const LABEL = Object.freeze({
  bloodPressure: 'p.a. (mmhg)',
  temperature: 'temp. (oc)',
  heartRate: 'freq. card./pulso (bpm)',
  respiratoryRate: 'freq. resp. (mrm)',
  oxygenSaturation: 'saturacao (%o2)',
  glucose: 'glicemia capilar (mg/dl)',
  weightKg: 'peso (kg)',
  heightM: 'altura (m)',
});

/** Faixas plausíveis (fora delas o campo foi mal digitado e vale null). */
const RANGE = Object.freeze({
  temperature: [25, 45],
  heartRate: [1, 300],
  respiratoryRate: [1, 100],
  oxygenSaturation: [1, 100],
  glucose: [10, 1500], // glicemia capilar, mg/dL
  weightKg: [0.2, 500],
  heightM: [0.2, 3],
  systolic: [20, 350],
  diastolic: [10, 250],
});

/**
 * Só a temperatura é guardada com 1 casa decimal; as demais medidas (inclusive o peso, que vale para dose
 * pediátrica) mantêm a precisão da tela. O peso é arredondado a 1 casa só na EXIBIÇÃO do resumo (summary.js).
 */
export const ROUNDED_DECIMALS = 1;
const ROUNDED_KEYS = new Set(['temperature']);

const TEXT_INPUT = 'input:not([type=radio]):not([type=checkbox]):not([type=hidden]):not([type=button])';

/** Sem acento nem caixa; "º" vira "o" para o label "Temp. (ºC)" casar de qualquer jeito. */
const normalize = (value) =>
  (text(value) ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[º°]/g, 'o')
    .toLowerCase();

/** Valor do input do bloco cujo label tem o texto pedido, ou null. */
function rawValue(root, labelText) {
  const label = [...root.querySelectorAll('label')].find((l) => normalize(l.textContent) === labelText);
  return text(label?.closest('div')?.querySelector(TEXT_INPUT)?.value);
}

/** "22,000" → 22; "36.5" → 36.5; texto que não é número → null. */
function toNumber(raw) {
  if (raw === null || !/^\d+([.,]\d+)?$/.test(raw)) return null;
  return Number(raw.replace(',', '.'));
}

/** Arredonda (meio para cima) pelo expoente decimal, sem o erro de ponto flutuante de x * 10. */
export function roundTo(value, decimals) {
  const rounded = Number(`${Math.round(Number(`${value}e${decimals}`))}e-${decimals}`);
  return Number.isFinite(rounded) ? rounded : null;
}

const within = (value, [min, max]) => (value !== null && value >= min && value <= max ? value : null);

/** Número do campo: a faixa vale sobre o valor BRUTO; só depois a temperatura é arredondada. */
function readNumber(root, key) {
  const value = within(toNumber(rawValue(root, LABEL[key])), RANGE[key]);
  return value !== null && ROUNDED_KEYS.has(key) ? roundTo(value, ROUNDED_DECIMALS) : value;
}

/** "120/080" → { systolic: 120, diastolic: 80 }; precisa de duas pressões plausíveis, sistólica ≥ diastólica. */
function readBloodPressure(root) {
  const match = /^(\d{1,3})\s*\/\s*(\d{1,3})$/.exec(rawValue(root, LABEL.bloodPressure) ?? '');
  if (!match) return null;
  const systolic = within(Number(match[1]), RANGE.systolic);
  const diastolic = within(Number(match[2]), RANGE.diastolic);
  if (systolic === null || diastolic === null || diastolic > systolic) return null;
  return Object.freeze({ systolic, diastolic });
}

/**
 * @param {ParentNode} root
 * @returns {Readonly<{
 *   bloodPressure: { systolic: number, diastolic: number } | null, temperature: number | null,
 *   heartRate: number | null, respiratoryRate: number | null, oxygenSaturation: number | null,
 *   glucose: number | null, weightKg: number | null, heightM: number | null }>}
 */
export function readVitals(root) {
  return Object.freeze({
    bloodPressure: readBloodPressure(root),
    temperature: readNumber(root, 'temperature'),
    heartRate: readNumber(root, 'heartRate'),
    respiratoryRate: readNumber(root, 'respiratoryRate'),
    oxygenSaturation: readNumber(root, 'oxygenSaturation'),
    glucose: readNumber(root, 'glucose'),
    weightKg: readNumber(root, 'weightKg'),
    heightM: readNumber(root, 'heightM'),
  });
}
