// Vias de administração da lista "Via Adm." da Prescrição (skill sghx, MAPA.md §20; PLO_MEDICAMENTOS.md).
import { normalizeText } from '../dom/index.js';
import { deepFreeze } from '../storage/values.js';

/** Vias usadas pela extensão: código e texto da opção no SGHx. */
export const ROUTES = deepFreeze({
  EV: { viaCode: '4', viaLabel: 'VIA INTRAVENOSA' },
  IM: { viaCode: '2', viaLabel: 'VIA INTRAMUSCULAR' },
  VO: { viaCode: '1', viaLabel: 'VIA ORAL' },
  SC: { viaCode: '3', viaLabel: 'VIA SUBCUTANEA' },
});

const ALIASES = Object.freeze({
  ev: 'EV', iv: 'EV', endovenosa: 'EV', intravenosa: 'EV',
  im: 'IM', intramuscular: 'IM',
  vo: 'VO', oral: 'VO',
  sc: 'SC', subcutanea: 'SC',
});

/**
 * Sigla da via ('EV' | 'IM' | 'VO' | 'SC') a partir do texto ("IV", "VIA ORAL", "subcutânea"…),
 * ou null se não for uma via conhecida.
 * @param {unknown} text
 * @returns {'EV' | 'IM' | 'VO' | 'SC' | null}
 */
export function normalizeRoute(text) {
  if (typeof text !== 'string') return null;
  const key = normalizeText(text).replace(/^via /, '');
  return Object.hasOwn(ALIASES, key) ? ALIASES[key] : null;
}
