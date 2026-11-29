// Ferramentas do SOAP (skill sghx, MAPA.md §4 e §18): abre uma conduta pelo mesmo clique do médico.
// Vale para a consulta PA e para a Sala de Observação, que têm o mesmo #Consulta_Accordion.
// Abrir a Solicitação de Procedimentos ou a Prescrição não grava nada no prontuário.
import { DomHelperError, isVisible, openDialogElements, sameText, waitUnlessDialog } from './dom/index.js';
import { deepFreeze } from './storage/values.js';

const CONDUTA_SPAN = '#Consulta_Accordion span[data-bind*="ChamaConduta"]';

/** Condutas usadas pela extensão: nome exibido (sem acento/caixa) e modal que abre. */
export const CONDUTA = deepFreeze({
  PROCEDIMENTOS: { label: 'Solicitação de Procedimentos', modal: '#SolicitacaoProcedimentos_Modal' },
  PRESCRICAO: { label: 'Prescrição', modal: '#PrescricaoMedicamento_Modal' },
});

const visibleModal = (root, selector) => [...root.querySelectorAll(selector)].find(isVisible) ?? null;

/**
 * Abre a conduta (ou devolve o modal dela, se já estiver aberto). O nome é comparado inteiro, então
 * "Prescrição" não abre a "Prescrição Sala de Observação". Um pop-up do SGHx no lugar do modal
 * (ex.: "Condutas desativadas enquanto não salvar a consulta.") vira erro com o texto do aviso.
 *
 * @param {{ label: string, modal: string }} conduta
 * @param {{ root?: ParentNode, timeout?: number }} [opts]
 * @returns {Promise<Element>} o modal da conduta
 */
export async function openConduta(conduta, { root = document, timeout } = {}) {
  const open = visibleModal(root, conduta.modal);
  if (open) return open;

  const span = [...root.querySelectorAll(CONDUTA_SPAN)].find((s) => sameText(s.textContent, conduta.label));
  if (!span) {
    throw new DomHelperError(
      `Ferramentas do SOAP não encontradas: abra a consulta (ou a Sala de Observação) para usar "${conduta.label}"`,
    );
  }
  const before = openDialogElements({ root });
  span.click();
  return waitUnlessDialog(() => visibleModal(root, conduta.modal), {
    before,
    root,
    timeout,
    description: `"${conduta.label}" abrir`,
  });
}
