// Quando a administração de medicamento exige prescrição de Uso Local: controlados e antimicrobianos,
// pelo IndTipoControle do SGHx (skill sghx, MAPA.md §20): 5 controlado (C1/psicotrópicos),
// 6 e 2 antimicrobianos, 1 comum.

const PRESCRIPTION_REASON = Object.freeze({ 5: 'controlado', 6: 'antimicrobiano', 2: 'antimicrobiano' });
const COMMON = 1;

const isBlank = (value) => value === null || value === undefined || value === '';

/**
 * @param {number | string | null | undefined} controlType IndTipoControle (número ou texto do atributo da tela)
 * @returns {{ required: boolean, reason: 'controlado' | 'antimicrobiano' | null }}
 * @throws {RangeError} tipo desconhecido: falha fechado (nunca conclui "não exige" sem saber)
 */
export function needsPrescription(controlType) {
  if (isBlank(controlType)) return { required: false, reason: null };
  const type = Number(controlType);
  if (Object.hasOwn(PRESCRIPTION_REASON, type)) return { required: true, reason: PRESCRIPTION_REASON[type] };
  if (type === COMMON) return { required: false, reason: null };
  throw new RangeError(`Tipo de controle "${controlType}" desconhecido: confira se o medicamento exige prescrição`);
}

/**
 * Tipo de controle que vale: o da tela (atributo `data-indtipocontrole` da linha), quando houver; senão o do
 * texto fixo. `mismatch` avisa quando os dois discordam.
 * @param {number} fixedType
 * @param {string | null} screenType
 * @returns {{ type: number, source: 'fixed' | 'screen', mismatch: boolean }}
 */
export function resolveControlType(fixedType, screenType) {
  const type = isBlank(screenType) ? NaN : Number(screenType);
  if (!Number.isInteger(type)) return { type: fixedType, source: 'fixed', mismatch: false };
  return { type, source: 'screen', mismatch: type !== fixedType };
}
