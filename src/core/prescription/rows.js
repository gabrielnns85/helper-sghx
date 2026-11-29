// Peças comuns das linhas da Prescrição de Medicamentos (skill sghx, MAPA.md §4.6 e §20).
// Só preenchem: os "Salvar" das posologias apenas levam o texto para a linha (não vão ao servidor).
// O Salvar da prescrição (#PrescricaoMedicamentoToolbar_Salvar) é do médico.
import {
  DomHelperError,
  clickAndWait,
  isVisible,
  openDialogElements,
  setFieldValue,
  waitUnlessDialog,
} from '../dom/index.js';

const PRESCRIPTION_MODAL = '#PrescricaoMedicamento_Modal';

/** Modal da prescrição aberto, ou erro. */
export function prescriptionModal(root) {
  const modal = [...root.querySelectorAll(PRESCRIPTION_MODAL)].find(isVisible);
  if (!modal) throw new DomHelperError('A Prescrição de Medicamentos não está aberta');
  return modal;
}

/** Elemento obrigatório dentro de `scope`, com mensagem que diz o que faltou. */
export function required(scope, selector, what) {
  const el = scope.querySelector(selector);
  if (!el) throw new DomHelperError(`${what} não encontrado na tela do SGHx (${selector})`);
  return el;
}

/**
 * Clica em Inserir e devolve a linha nova da grade. Aviso do SGHx (ex.: linha anterior incompleta)
 * vira SghxDialogError.
 */
export async function insertRow(modal, { insert, grid, root, timeout }) {
  const tbody = required(modal, grid, 'Grade da prescrição');
  const count = tbody.children.length;
  const before = openDialogElements({ root });
  required(modal, insert, 'Botão Inserir').click();
  return waitUnlessDialog(() => (tbody.children.length > count ? tbody.lastElementChild : null), {
    before,
    root,
    timeout,
    description: 'linha nova na grade da prescrição',
  });
}

/** Escolhe o medicamento no dxSelectBox da linha (pela ponte) e espera `ready(row)` ou um aviso. */
export async function chooseMedication(row, value, { bridge, root, timeout, ready }) {
  const combo = required(row, '.comboMedicamento', 'Campo do medicamento');
  const before = openDialogElements({ root });
  await setFieldValue(combo, value, { bridge, root });
  await waitUnlessDialog(() => ready(row), { before, root, timeout, description: 'o SGHx carregar o medicamento escolhido' });
}

/**
 * Abre a posologia da linha, escreve o texto (substitui o "." que o SGHx põe por padrão) e leva para a
 * linha pelo Salvar do submodal, que não grava no servidor.
 */
export async function fillPosology(row, { link, modal, text, save, shown }, dosage, { root, timeout }) {
  await clickAndWait(required(row, link, 'Link da posologia'), modal, { root, timeout });
  const box = [...root.querySelectorAll(modal)].find(isVisible);
  await setFieldValue(required(box, text, 'Campo da posologia'), dosage, { root });
  const before = openDialogElements({ root });
  required(box, save, 'Salvar da posologia').click();
  await waitUnlessDialog(() => !isVisible(box), { before, root, timeout, description: 'a posologia fechar' });
  const written = row.querySelector(shown)?.textContent.trim();
  if (written !== dosage) {
    throw new DomHelperError(`A posologia não chegou à linha da prescrição (ficou "${written ?? ''}")`);
  }
}
