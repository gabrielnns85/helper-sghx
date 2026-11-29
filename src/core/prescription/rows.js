// Peças comuns das linhas da Prescrição de Medicamentos (skill sghx, MAPA.md §4.6 e §20).
// Só preenchem: os "Salvar" das posologias apenas levam o texto para a linha (não vão ao servidor).
// O Salvar da prescrição (#PrescricaoMedicamentoToolbar_Salvar) é do médico.
import {
  DEFAULT_TIMEOUT,
  DomHelperError,
  TimeoutError,
  clickAndWait,
  isVisible,
  openDialogElements,
  setFieldValue,
  waitUnlessDialog,
} from '../dom/index.js';

const PRESCRIPTION_MODAL = '#PrescricaoMedicamento_Modal';
/** Intervalo entre cliques no Inserir enquanto o SGHx termina de carregar a prescrição. */
const INSERT_RETRY_MS = 500;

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
 * Clica em Inserir e devolve a linha nova da grade. Logo que o modal aparece, o SGHx ainda não ligou o
 * botão (o clique não faz nada): clica de novo a cada INSERT_RETRY_MS até o tempo limite. Com o botão
 * ligado a linha entra na hora (conferido no SGHx), então não há como duplicar. Aviso do SGHx (ex.: linha
 * anterior incompleta) vira SghxDialogError.
 */
export async function insertRow(modal, { insert, grid, root, timeout = DEFAULT_TIMEOUT }) {
  const tbody = required(modal, grid, 'Grade da prescrição');
  const button = required(modal, insert, 'Botão Inserir');
  const count = tbody.children.length;
  const before = openDialogElements({ root });
  const deadline = Date.now() + timeout;
  for (;;) {
    button.click();
    const left = deadline - Date.now();
    try {
      return await waitUnlessDialog(() => (tbody.children.length > count ? tbody.lastElementChild : null), {
        before,
        root,
        timeout: Math.max(1, Math.min(INSERT_RETRY_MS, left)),
        description: 'linha nova na grade da prescrição',
      });
    } catch (err) {
      if (!(err instanceof TimeoutError) || Date.now() >= deadline) throw err;
    }
  }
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
 * linha pelo Salvar do submodal, que não grava no servidor. Confere o texto inteiro no atributo `original` da tr.
 */
export async function fillPosology(row, { link, modal, text, save, original }, dosage, { root, timeout }) {
  await clickAndWait(required(row, link, 'Link da posologia'), modal, { root, timeout });
  const box = [...root.querySelectorAll(modal)].find(isVisible);
  await setFieldValue(required(box, text, 'Campo da posologia'), dosage, { root });
  const before = openDialogElements({ root });
  required(box, save, 'Salvar da posologia').click();
  await waitUnlessDialog(() => !isVisible(box), { before, root, timeout, description: 'a posologia fechar' });
  // A linha mostra a posologia abreviada ("…"): o texto inteiro fica no atributo da tr.
  const written = row.getAttribute(original)?.trim();
  if (written !== dosage) {
    throw new DomHelperError(`A posologia não chegou à linha da prescrição (ficou "${written ?? ''}")`);
  }
}
