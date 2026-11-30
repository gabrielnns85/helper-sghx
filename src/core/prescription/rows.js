// Peças comuns das linhas da Prescrição de Medicamentos (skill sghx, MAPA.md §4.6 e §20).
// Só preenchem: os "Salvar" das posologias apenas levam o texto para a linha (não vão ao servidor).
// O Salvar da prescrição (#PrescricaoMedicamentoToolbar_Salvar) é do médico.
import {
  DEFAULT_TIMEOUT,
  DomHelperError,
  TimeoutError,
  SghxDialogError,
  clickAndWait,
  getOpenDialogs,
  isVisible,
  normalizeText,
  openDialogElements,
  requireElement,
  setFieldValue,
  waitUnlessDialog,
} from '../dom/index.js';

const PRESCRIPTION_MODAL = '#PrescricaoMedicamento_Modal';
/** Texto exibido pelo dxSelectBox do medicamento (o primeiro input é o hidden com o valor). */
const MEDICATION_TEXT = '.comboMedicamento input[type=text]';
/** Intervalo entre cliques no Inserir enquanto o SGHx termina de carregar a prescrição. */
const INSERT_RETRY_MS = 500;
/** Janela depois de um reclique para uma linha tardia aparecer (ver confirmSingleRow). */
const SETTLE_MS = 2 * INSERT_RETRY_MS;

/** Modal da prescrição aberto, ou erro. */
export function prescriptionModal(root) {
  const modal = [...root.querySelectorAll(PRESCRIPTION_MODAL)].find(isVisible);
  if (!modal) throw new DomHelperError('A Prescrição de Medicamentos não está aberta');
  return modal;
}

const displayedMedication = (row) => row.querySelector(MEDICATION_TEXT)?.value.trim() ?? '';
const sameMedication = (a, b) => normalizeText(a) === normalizeText(b);

/** Linhas da grade com o medicamento (de uma rodada anterior ou do médico). */
function listedRows(modal, grid, name) {
  const tbody = requireElement(modal, grid, 'Grade da prescrição');
  return [...tbody.children].filter((row) => sameMedication(displayedMedication(row), name));
}

/** O medicamento já está na grade? */
export const isListed = (modal, grid, name) => listedRows(modal, grid, name).length > 0;

/**
 * Situação do medicamento na grade: 'none' (não está), 'complete' (com quantidade e posologia) ou
 * 'incomplete' (linha pela metade, ex.: uma rodada que falhou: nunca contar como já prescrito).
 * @param {{ grid: string, quantity: string, original: string }} where seletores da aba e atributo da posologia
 * @returns {'none' | 'complete' | 'incomplete'}
 */
export function listedState(modal, { grid, quantity, original }, name) {
  const rows = listedRows(modal, grid, name);
  if (!rows.length) return 'none';
  const complete = (row) => {
    const dosage = row.getAttribute(original)?.trim() ?? '';
    return Number(row.querySelector(quantity)?.value.replace(/\D/g, '') || 0) > 0 && dosage !== '' && dosage !== '.';
  };
  return rows.every(complete) ? 'complete' : 'incomplete';
}

/** Não duplica: o medicamento já estar na grade é erro. */
export function assertNotListed(modal, grid, name) {
  if (isListed(modal, grid, name)) {
    throw new DomHelperError(`"${name}" já está na Prescrição: confira a linha que já existe`);
  }
}

/**
 * Clica em Inserir e devolve a linha nova da grade. Logo que o modal aparece, o SGHx ainda não ligou o
 * botão (o clique não faz nada): clica de novo a cada INSERT_RETRY_MS até o tempo limite, sempre conferindo
 * antes se a linha já entrou (com o botão ligado ela entra na hora, conferido no SGHx). Aviso do SGHx (ex.:
 * linha anterior incompleta) vira SghxDialogError.
 */
export async function insertRow(modal, { insert, grid, root, timeout = DEFAULT_TIMEOUT }) {
  const tbody = requireElement(modal, grid, 'Grade da prescrição');
  const button = requireElement(modal, insert, 'Botão Inserir');
  const count = tbody.children.length;
  const added = () => (tbody.children.length > count ? tbody.lastElementChild : null);
  const before = openDialogElements({ root });
  const deadline = Date.now() + timeout;
  let clicks = 0;
  for (;;) {
    if (added()) return confirmSingleRow(tbody, count, clicks, { before, root });
    button.click();
    clicks += 1;
    try {
      await waitUnlessDialog(added, {
        before,
        root,
        timeout: Math.max(1, Math.min(INSERT_RETRY_MS, deadline - Date.now())),
        description: 'linha nova na grade da prescrição',
      });
      return confirmSingleRow(tbody, count, clicks, { before, root });
    } catch (err) {
      if (!(err instanceof TimeoutError) || Date.now() >= deadline) throw err;
    }
  }
}

/**
 * SGHx lento: um clique repetido pode ter criado mais de uma linha, e a segunda chega depois da primeira.
 * Quando houve reclique, espera uma janela de acomodação antes de conferir: linha em branco a mais não passa.
 */
async function confirmSingleRow(tbody, count, clicks, { before, root }) {
  if (clicks > 1) {
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    const late = getOpenDialogs({ root }).filter((d) => !before.includes(d.el)).at(-1);
    if (late) throw new SghxDialogError(late); // o SGHx recusou o reclique: aviso fica aberto para o médico
  }
  if (tbody.children.length > count + 1) {
    throw new DomHelperError('O Inserir criou linha a mais na Prescrição (o SGHx demorou): exclua a linha em branco antes de salvar');
  }
  return tbody.lastElementChild;
}

/**
 * Escolhe o medicamento no dxSelectBox da linha (pela ponte), espera `ready(row)` ou um aviso do SGHx e
 * confere o nome exibido: medicamento diferente do pedido é erro (nunca segue com outro fármaco).
 */
export async function chooseMedication(row, value, name, { bridge, root, timeout, ready }) {
  const combo = requireElement(row, '.comboMedicamento', 'Campo do medicamento');
  const before = openDialogElements({ root });
  await setFieldValue(combo, value, { bridge, root });
  await waitUnlessDialog(() => ready(row) && displayedMedication(row), {
    before,
    root,
    timeout,
    description: 'o SGHx carregar o medicamento escolhido',
  });
  const shown = displayedMedication(row);
  if (!sameMedication(shown, name)) {
    throw new DomHelperError(`Medicamento na tela ("${shown}") diferente do pedido ("${name}"): confira a linha da prescrição`);
  }
}

/** Quantidade com máscara: grava, relê e confere os dígitos (a máscara pode recusar o valor). */
export async function setQuantity(row, selector, quantity, { root }) {
  const field = requireElement(row, selector, 'Qtd.');
  await setFieldValue(field, String(quantity), { root, verify: false });
  const digits = field.value.replace(/\D/g, '');
  if (digits !== String(quantity)) {
    throw new DomHelperError(`Qtd. não aplicada: esperado ${quantity}, ficou "${field.value}"`);
  }
}

/**
 * Abre a posologia da linha, escreve o texto (substitui o "." que o SGHx põe por padrão) e leva para a
 * linha pelo Salvar do submodal, que não grava no servidor. A linha mostra a posologia abreviada ("..."):
 * confere o texto inteiro no atributo `original` da tr.
 */
export async function fillPosology(row, { link, modal, text, save, original }, dosage, { root, timeout }) {
  await clickAndWait(requireElement(row, link, 'Link da posologia'), modal, { root, timeout });
  const box = [...root.querySelectorAll(modal)].find(isVisible);
  const before = openDialogElements({ root });
  await setFieldValue(requireElement(box, text, 'Campo da posologia'), dosage, { root });
  requireElement(box, save, 'Salvar da posologia').click();
  await waitUnlessDialog(() => !isVisible(box), { before, root, timeout, description: 'a posologia fechar' });
  const written = row.getAttribute(original)?.trim();
  if (written !== dosage) {
    throw new DomHelperError(`A posologia não chegou à linha da prescrição (ficou "${written ?? ''}")`);
  }
}
