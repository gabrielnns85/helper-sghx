// Farmácia Básica com Uso Local (skill sghx, MAPA.md §4.6 e §20): medicação aplicada na unidade, que
// sai do estoque. O setor de estoque fica o que o SGHx traz (FARMACIA CENTRAL), como na prescrição manual.
import { DomHelperError, requireElement, setFieldValue } from '../dom/index.js';
import { ROUTES } from './routes.js';
import { assertNotListed, chooseMedication, fillPosology, insertRow, listedState, prescriptionModal, setQuantity } from './rows.js';

const BASIC = Object.freeze({
  tab: '#TabPrescricaoMedicamento_0',
  insert: '#PrescricaoMedicamentoGridToolbar_Inserir',
  grid: '#PrescricaoMedicamento_GridFarmaciaBasica',
  via: 'select.comboViaAdm',
  quantity: 'input.quantidade',
  localUse: 'input.usoLocal',
});

const POSOLOGY = Object.freeze({
  link: 'a.restricao',
  modal: '#PosologiaMedicamentoModal',
  text: 'textarea[data-bind*="Posologia_Descricao"]',
  save: '#PosologiaMedicamentoModalToolbar_Salvar', // só leva o texto para a linha
  original: 'data-dsc-posologia-original',
});

/** As vias da linha só chegam depois que o SGHx carrega o medicamento escolhido. */
const viasLoaded = (row) => row.querySelector(BASIC.via)?.options.length > 1;

/**
 * Insere o medicamento na Farmácia Básica com Uso Local marcado: medicamento (pelo código), via,
 * quantidade, Uso Local e posologia. Confere o medicamento exibido e não duplica um que já está na grade.
 * Não salva.
 *
 * @param {{ code: number | null, name: string, route: string, quantity: number, dosage: string }} medication
 * @param {{ bridge: object, root?: Document, timeout?: number }} opts
 * @returns {Promise<{ row: Element, controlType: string | null }>} `controlType` = IndTipoControle da tela
 */
export async function addLocalUseItem(medication, { bridge, root = document, timeout } = {}) {
  if (!Number.isInteger(medication.code) || medication.code <= 0) {
    throw new DomHelperError(`"${medication.name}" não tem código da Farmácia Básica: o Uso Local precisa do medicamento do estoque`);
  }
  const route = ROUTES[medication.route];
  if (!route) throw new DomHelperError(`Via "${medication.route}" sem correspondência na lista "Via Adm." do SGHx`);

  const modal = prescriptionModal(root);
  modal.querySelector(BASIC.tab)?.click();
  assertNotListed(modal, BASIC.grid, medication.name);
  const row = await insertRow(modal, { insert: BASIC.insert, grid: BASIC.grid, root, timeout });
  await chooseMedication(row, medication.code, medication.name, { bridge, root, timeout, ready: viasLoaded });
  await setFieldValue(requireElement(row, BASIC.via, 'Via Adm.'), route.viaCode, { root });
  await setQuantity(row, BASIC.quantity, medication.quantity, { root });
  await setFieldValue(requireElement(row, BASIC.localUse, 'Uso Local'), true, { root });
  await fillPosology(row, POSOLOGY, medication.dosage, { root, timeout });
  return { row, controlType: row.getAttribute('data-indtipocontrole') };
}

/**
 * Situação do medicamento (pelo nome exibido) na grade da Farmácia Básica: 'none', 'complete' ou 'incomplete'.
 * Para pular o que já foi prescrito sem tomar uma linha pela metade como pronta.
 * @param {string} name
 * @param {{ root?: Document }} [opts]
 * @returns {'none' | 'complete' | 'incomplete'}
 */
export function listedLocalState(name, { root = document } = {}) {
  const where = { grid: BASIC.grid, quantity: BASIC.quantity, original: POSOLOGY.original };
  return listedState(prescriptionModal(root), where, name);
}
