// Lança na Prescrição de Medicamentos tudo o que foi armado (#24): abre a conduta se precisar e insere
// item a item — uso local na Farmácia Básica com Uso Local, domiciliar na aba externo. Nunca salva.
// Não duplica (o que já está na grade é pulado) e para no primeiro erro: o SGHx não aceita outra linha
// com a anterior incompleta, e o médico precisa ver onde parou.
import { CONDUTA, openConduta } from '../../core/soap-tools.js';
import { DomHelperError } from '../../core/dom/index.js';
import { addExternalItem, addLocalUseItem, listedExternalState, listedLocalState } from '../../core/prescription/index.js';

const CONTROLLED = '5'; // IndTipoControle: controlado/psicotrópico (skill sghx, MAPA.md §20)
const CONTROLLED_NOTE = 'controlado: confira a receita de controle especial';

/**
 * @typedef {'pending' | 'running' | 'ok' | 'skipped' | 'error'} ItemStatus
 * @typedef {{ id: string, label: string, status: ItemStatus, note?: string, message?: string }} ItemResult
 * @typedef {{ results: ReadonlyArray<ItemResult>, stopped: boolean, error?: string }} LaunchOutcome
 */

const errorText = (err) => err?.message ?? String(err);

async function insertItem(med, opts) {
  const listed = (med.mode === 'local' ? listedLocalState : listedExternalState)(med.name, opts);
  if (listed === 'complete') return { status: 'skipped' };
  if (listed === 'incomplete') {
    throw new DomHelperError('já há uma linha incompleta deste medicamento na Prescrição: complete ou exclua essa linha');
  }
  if (med.mode !== 'local') {
    await addExternalItem(med, opts);
    return { status: 'ok' };
  }
  const { controlType } = await addLocalUseItem(med, opts);
  return controlType === CONTROLLED ? { status: 'ok', note: CONTROLLED_NOTE } : { status: 'ok' };
}

/**
 * @param {ReadonlyArray<{ id: string, label: string, mode: string, code: number, name: string,
 *   route: string, quantity: number, dosage: string }>} medications na ordem de inserção
 * @param {{ bridge: object, root?: Document, timeout?: number,
 *   onProgress?: (results: ReadonlyArray<ItemResult>) => void }} opts
 * @returns {Promise<LaunchOutcome>}
 */
export async function launchPrescription(medications, { bridge, root = document, timeout, onProgress = () => {} }) {
  let results = Object.freeze(medications.map((m) => Object.freeze({ id: m.id, label: m.label, status: 'pending' })));
  if (!results.length) return { results, stopped: false };
  const update = (i, patch) => {
    results = Object.freeze(results.map((r, j) => (j === i ? Object.freeze({ ...r, ...patch }) : r)));
    onProgress(results);
  };
  const opts = { bridge, root, timeout };

  try {
    await openConduta(CONDUTA.PRESCRICAO, opts);
  } catch (err) {
    return { results, stopped: true, error: errorText(err) };
  }
  for (const [i, med] of medications.entries()) {
    update(i, { status: 'running' });
    try {
      update(i, await insertItem(med, opts));
    } catch (err) {
      update(i, { status: 'error', message: errorText(err) });
      return { results, stopped: true };
    }
  }
  return { results, stopped: false };
}
