// Medicamento externo, "não pertencente à Farmácia Básica" (skill sghx, MAPA.md §4.6; issue #59): prescrição
// domiciliar, sem estoque. O combo aceita texto livre e a posologia é um campo de texto simples.
import { DomHelperError, isVisible, requireElement, setFieldValue } from '../dom/index.js';
import { ROUTES } from './routes.js';
import { assertNotListed, chooseMedication, fillPosology, insertRow, listedState, prescriptionModal, setQuantity } from './rows.js';

const EXTERNAL = Object.freeze({
  tab: '#TabPrescricaoMedicamento_2',
  insert: '#PrescricaoMedicamentoExternoGridToolbar_Inserir',
  grid: '#PrescricaoMedicamento_GridFarmaciaExterna',
  via: 'select.comboViaAdmExterno',
  quantity: 'input.quantidadeExterno',
  justification: '#JustificativaFarmaciaExternaModal',
});

const POSOLOGY = Object.freeze({
  link: 'a.restricao_externo',
  modal: '#PosologiaModal',
  text: '#Posologia_Descricao',
  save: '#PosologiaModalToolbar_Salvar', // só leva o texto para a linha
  original: 'data-dsc-posologia-original-externo',
});

const JUSTIFICATION_MIN = 20;

/** O SGHx pode pedir a justificativa do externo ao inserir ou ao escolher o medicamento: aí para. */
function assertNoJustification(root) {
  if ([...root.querySelectorAll(EXTERNAL.justification)].some(isVisible)) {
    throw new DomHelperError(
      `O SGHx pediu a justificativa do medicamento externo: escreva-a (mínimo de ${JUSTIFICATION_MIN} caracteres) e rode de novo`,
    );
  }
}

/**
 * Insere o medicamento na aba externo: nome em texto livre, via, quantidade e posologia. Não salva.
 * Se o SGHx pedir a justificativa do externo, para e deixa para o médico: com menos de 20 caracteres
 * o SGHx esvazia a grade de externos.
 *
 * @param {{ name: string, route: string, quantity: number, dosage: string }} medication
 * @param {{ bridge: object, root?: Document, timeout?: number }} opts
 * @returns {Promise<{ row: Element }>}
 */
export async function addExternalItem(medication, { bridge, root = document, timeout } = {}) {
  const route = ROUTES[medication.route];
  if (!route) throw new DomHelperError(`Via "${medication.route}" sem correspondência na lista "Via Adm." do SGHx`);

  const modal = prescriptionModal(root);
  modal.querySelector(EXTERNAL.tab)?.click();
  assertNotListed(modal, EXTERNAL.grid, medication.name);
  const row = await insertRow(modal, { insert: EXTERNAL.insert, grid: EXTERNAL.grid, root, timeout });
  assertNoJustification(root);
  await chooseMedication(row, medication.name, medication.name, { bridge, root, timeout, ready: () => true });
  assertNoJustification(root);
  await setFieldValue(requireElement(row, EXTERNAL.via, 'Via Adm.'), route.viaLabel, { root });
  await setQuantity(row, EXTERNAL.quantity, medication.quantity, { root });
  await fillPosology(row, POSOLOGY, medication.dosage, { root, timeout });
  assertNoJustification(root);
  return { row };
}

/**
 * Situação do medicamento (pelo nome exibido) na grade de externos: 'none', 'complete' ou 'incomplete'.
 * Para pular o que já foi prescrito sem tomar uma linha pela metade como pronta.
 * @param {string} name
 * @param {{ root?: Document }} [opts]
 * @returns {'none' | 'complete' | 'incomplete'}
 */
export function listedExternalState(name, { root = document } = {}) {
  const where = { grid: EXTERNAL.grid, quantity: EXTERNAL.quantity, original: POSOLOGY.original };
  return listedState(prescriptionModal(root), where, name);
}
