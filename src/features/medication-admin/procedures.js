// Procedimentos de administração de medicamentos (protocolo UPA JACANA SALA DE MEDICACAO; skill sghx,
// MAPA.md §10.3 e §19). O mesmo SIGTAP aparece em mais de uma linha da pesquisa ("AMA - …",
// "MEDICACAO RAPIDA - FAST TRACK"): a linha é escolhida pelo SIGTAP e pela descrição exata.
import { deepFreeze } from '../../core/storage/values.js';

export const PROCEDURES = deepFreeze({
  EV: { sigtap: '0301100195', description: 'ADMINISTRACAO DE MEDICAMENTOS POR VIA ENDOVENOSA' },
  IM: { sigtap: '0301100209', description: 'ADMINISTRACAO DE MEDICAMENTOS POR VIA INTRAMUSCULAR' },
  VO: { sigtap: '0301100217', description: 'ADMINISTRACAO DE MEDICAMENTOS POR VIA ORAL' },
  SC: { sigtap: '0301100225', description: 'ADMINISTRACAO DE MEDICAMENTOS POR VIA SUBCUTANEA (SC)' },
});

export const GENERIC_PROCEDURE = deepFreeze({
  sigtap: '0301100012',
  description: 'ADMINISTRACAO DE MEDICAMENTOS NA ATENCAO ESPECIALIZADA.',
});

/**
 * Procedimento pela via: uma via com procedimento próprio usa o dele; várias vias (ou nenhuma, ou via sem
 * procedimento próprio) usam o genérico 0301100012.
 * @param {string[]} routes siglas das vias ('EV' | 'IM' | 'VO' | 'SC')
 * @returns {Readonly<{ sigtap: string, description: string }>}
 */
export function procedureFor(routes) {
  const distinct = [...new Set(routes)];
  if (distinct.length === 1 && Object.hasOwn(PROCEDURES, distinct[0])) return PROCEDURES[distinct[0]];
  return GENERIC_PROCEDURE;
}
