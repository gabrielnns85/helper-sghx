// Etapas da Solicitação de Procedimentos (skill sghx, MAPA.md §4.3, §10.1 e §19). Só preenchem: o Salvar
// da observação apenas leva o texto para a linha (sem servidor). O Salvar da solicitação é do médico.
import {
  DomHelperError,
  TimeoutError,
  clickAndWait,
  isVisible,
  normalizeText,
  openDialogElements,
  requireElement,
  sameText,
  SghxDialogError,
  setFieldValue,
  waitFor,
  waitUnlessDialog,
} from '../../core/dom/index.js';

const SOLICITACAO = '#SolicitacaoProcedimentos_Modal';
const SEARCH_BUTTON = 'span.btn-pesquisar';
const SEARCH_MODAL = '#modalPesquisaProcedimentoCompleto';
const SEARCH_NAME = '#inputPesquisaProcedimentoCompleto';
const SEARCH_RUN = '#PesquisaProcedimentoCompletoToolbar_Pesquisar';
const SEARCH_ROWS = '#gridResultadoPesquisaProcedimentoCompleto tr[data-codtabelasus]';
const SEARCH_SELECT = '#PesquisaProcedimentoCompletoToolbar_Selecionar';
const SEARCH_EXIT = '#PesquisaProcedimentoCompletoToolbar_Sair';
const GRID_ROWS = 'tr[data-bind*="selecionaProcedimento"]';
const OBSERVATION_LINK = 'a[data-bind*="inserirObservacao"]';
const OBSERVATION_MODAL = '#ObservacaoProcedimentoModal';
const OBSERVATION_TEXT = '#Observacao-Procedimento textarea[data-bind*="DscObservacaoProcedimento"]';
const OBSERVATION_SAVE = '#ObservacaoProcedimentoToolbar_Salvar'; // só leva o texto para a linha
const OBSERVATION_EXIT = '#ObservacaoProcedimentoToolbar_Sair';
const CLINICAL_NOTES = '#idTextAreaDadosClinicos';
const CID_CODE = 'input[data-bind="value: CodCid, enable: Enable"]';
const CID_DESCRIPTION = 'input[data-bind="value: DscCid"]';

export const OBSERVATION_MAX = 1024;
export const CLINICAL_NOTES_MIN = 20;
/** A busca da pesquisa de procedimento vai ao servidor. */
const SEARCH_TIMEOUT = 20_000;
const CID_FORMAT = /^[A-Z][0-9A-Z]{2,3}$/;
/** Aviso do SGHx para CID inválido ("Código CID inválido."): só esse é fechado pela extensão. */
const CID_REJECTED = /\bcid\b.*inv[aá]lido/i;
const TEXT_SEPARATOR = '; ';

function solicitacao(root) {
  const modal = [...root.querySelectorAll(SOLICITACAO)].find(isVisible);
  if (!modal) throw new DomHelperError('A Solicitação de Procedimentos não está aberta');
  return modal;
}

const sameDescription = (a, b) => normalizeText(a).replace(/\.$/, '') === normalizeText(b).replace(/\.$/, '');
const rowDescription = (row) => row.cells[0]?.textContent ?? '';
const canEdit = (row) => isVisible(row.querySelector(OBSERVATION_LINK));

const matchesProcedure = (procedure) => (r) =>
  r.dataset.codtabelasusoficial === procedure.sigtap && sameDescription(r.dataset.dsctabelasus, procedure.description);

/**
 * A grade da pesquisa abre vazia: escreve a descrição no "Nome do Procedimento" (busca por "contém") e clica
 * em Pesquisar. Devolve a linha do procedimento, ou null se a busca não a trouxe dentro do tempo.
 */
async function searchProcedure(procedure, root, timeout) {
  await setFieldValue(requireElement(root, SEARCH_NAME, 'Campo "Nome do Procedimento" da pesquisa'), procedure.description.replace(/\.$/, ''), { root });
  requireElement(root, SEARCH_RUN, 'Botão Pesquisar da pesquisa').click();
  try {
    return await waitFor(() => [...root.querySelectorAll(SEARCH_ROWS)].find(matchesProcedure(procedure)), {
      root,
      timeout: timeout ?? SEARCH_TIMEOUT,
      description: `o procedimento ${procedure.sigtap} na pesquisa`,
    });
  } catch (err) {
    if (err instanceof TimeoutError) return null;
    throw err;
  }
}

/**
 * Pesquisa o procedimento, marca a linha certa e clica em Selecionar. Se a grade já tem a linha
 * (ainda editável, de uma rodada anterior), devolve essa e não duplica.
 *
 * @param {{ sigtap: string, description: string }} procedure
 * @param {{ root?: Document, timeout?: number }} [opts]
 * @returns {Promise<Element>} a linha do procedimento na grade da solicitação
 */
export async function addProcedure(procedure, { root = document, timeout } = {}) {
  const modal = solicitacao(root);
  const existing = [...modal.querySelectorAll(GRID_ROWS)].find((r) => sameDescription(rowDescription(r), procedure.description) && canEdit(r));
  if (existing) return existing;

  await clickAndWait(requireElement(modal, SEARCH_BUTTON, 'Botão "Pesquisar Procedimentos"'), SEARCH_MODAL, { root, timeout });
  const found = await searchProcedure(procedure, root, timeout);
  if (!found) {
    root.querySelector(SEARCH_EXIT)?.click();
    throw new DomHelperError(`Procedimento ${procedure.sigtap} (${procedure.description}) não encontrado na pesquisa do SGHx`);
  }

  await setFieldValue(requireElement(found, 'input[type=checkbox]', 'Seleção do procedimento'), true, { root });
  const count = modal.querySelectorAll(GRID_ROWS).length;
  const before = openDialogElements({ root });
  requireElement(root, SEARCH_SELECT, 'Botão Selecionar da pesquisa').click();
  return waitUnlessDialog(
    () => {
      const rows = [...modal.querySelectorAll(GRID_ROWS)];
      return rows.length > count ? rows.findLast((r) => sameDescription(rowDescription(r), procedure.description)) : null;
    },
    { before, root, timeout, description: 'o procedimento entrar na grade da solicitação' },
  );
}

/** Texto que já está no campo + o novo, sem repetir e sem apagar nada do que já existe. */
function appendText(current, text) {
  const existing = current.trim();
  if (!existing) return text;
  if (normalizeText(existing).includes(normalizeText(text))) return null;
  return `${existing}${TEXT_SEPARATOR}${text}`;
}

/**
 * Escreve a medicação na observação da linha (onde a enfermagem lê, ex.: "DICLOFENACO… - APLICAR 1 AMPOLA IM
 * AGORA"). Linha reaproveitada com outra observação: acrescenta, nunca apaga. Acima de 1024 caracteres (limite
 * do campo) é erro: cortar poderia sumir com o nome do medicamento.
 * @param {Element} row linha do procedimento
 * @param {string} text
 */
export async function setProcedureObservation(row, text, { root = document, timeout } = {}) {
  if (text.length > OBSERVATION_MAX) throw new DomHelperError(`Observação do procedimento passa de ${OBSERVATION_MAX} caracteres`);
  const link = requireElement(row, OBSERVATION_LINK, 'Link da observação do procedimento');
  row.click(); // seleciona a linha: a observação abre para o procedimento selecionado
  const box = await clickAndWait(link, OBSERVATION_MODAL, { root, timeout });
  const field = requireElement(box, OBSERVATION_TEXT, 'Campo da observação do procedimento');
  const next = appendText(field.value, text);
  const before = openDialogElements({ root });
  if (next === null || next.length > OBSERVATION_MAX) {
    requireElement(box, OBSERVATION_EXIT, 'Sair da observação').click();
    await waitUnlessDialog(() => !isVisible(box), { before, root, timeout, description: 'a observação fechar' });
    if (next === null) return;
    throw new DomHelperError(`A observação do procedimento já tem texto e passaria de ${OBSERVATION_MAX} caracteres: confira a linha`);
  }
  await setFieldValue(field, next, { root });
  requireElement(box, OBSERVATION_SAVE, 'Salvar da observação').click();
  await waitUnlessDialog(() => !isVisible(box), { before, root, timeout, description: 'a observação fechar' });
}

/**
 * "Observações / Dados Clínicos": escreve o texto, acrescentando depois do que o médico já escreveu (nunca
 * apaga) e sem repetir.
 * @returns {Promise<boolean>} true se escreveu
 */
export async function fillClinicalNotes(text, { root = document } = {}) {
  if (text.trim().length < CLINICAL_NOTES_MIN) {
    throw new DomHelperError(`Dados clínicos precisam de pelo menos ${CLINICAL_NOTES_MIN} caracteres`);
  }
  const field = requireElement(solicitacao(root), CLINICAL_NOTES, 'Campo "Observações / Dados Clínicos"');
  const next = appendText(field.value, text);
  if (next === null) return false;
  await setFieldValue(field, next, { root });
  return true;
}

/** "r52.9" → "R529"; formato inválido → null. */
const normalizeCid = (code) => {
  const cid = String(code ?? '').toUpperCase().replace(/[.\s]/g, '');
  return CID_FORMAT.test(cid) ? cid : null;
};

/**
 * CID-10 da solicitação: mantém o que o SGHx trouxe do diagnóstico; senão escreve o da sessão e espera o
 * SGHx confirmar a descrição. "Código CID inválido": fecha esse aviso e lança erro. Qualquer outro aviso
 * fica aberto (o médico lê) e é repassado.
 *
 * @param {string | null} code CID da sessão (ex.: "R529" ou "R52.9")
 * @returns {Promise<'kept' | 'filled' | 'missing'>}
 */
export async function fillCid(code, { root = document, timeout } = {}) {
  const modal = solicitacao(root);
  const input = [...modal.querySelectorAll(CID_CODE)].find(isVisible);
  const description = modal.querySelector(CID_DESCRIPTION);
  if (!input || !description) throw new DomHelperError('Campo CID10 da solicitação não encontrado');
  if (input.value.trim()) return 'kept';
  const cid = normalizeCid(code);
  if (!cid) return 'missing';

  const before = openDialogElements({ root });
  await setFieldValue(input, cid, { root, verify: false });
  try {
    await waitUnlessDialog(() => description.value.trim(), { before, root, timeout, description: 'o SGHx conferir o CID' });
  } catch (err) {
    if (!(err instanceof SghxDialogError) || !CID_REJECTED.test(err.dialog.message)) throw err;
    err.dialog.buttons.find((b) => sameText(b.text, 'OK'))?.el.click();
    throw new DomHelperError(`CID "${cid}" recusado pelo SGHx: ${err.dialog.message}`);
  }
  return 'filled';
}
