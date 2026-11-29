// Salvar automático da administração de medicamentos: OCULTO e DESLIGADO (AUTO_SAVE = false).
// Combinado com o médico na #19: por enquanto ele confere e salva cada tela no SGHx. Ligar isto é decisão
// da #21 e exige rever a regra "nunca salvar sem confirmação do médico" (docs/funcionalidades.md §4).
// Não há configuração nem botão que ligue: só mudando o código. Ainda não validado no SGHx real (o Salvar
// da solicitação abre a impressão da requisição em seguida).
import { DomHelperError, isVisible, openDialogElements, requireElement, waitUnlessDialog } from '../../core/dom/index.js';

export const AUTO_SAVE = false;

const SCREENS = Object.freeze({
  request: { save: '#SolicitacaoProcedimentosToolbar_Salvar', modal: '#SolicitacaoProcedimentos_Modal', label: 'Solicitação de Procedimentos' },
  prescription: { save: '#PrescricaoMedicamentoToolbar_Salvar', modal: '#PrescricaoMedicamento_Modal', label: 'Prescrição' },
});

async function saveScreen({ save, modal, label }, { root, timeout }) {
  const box = [...root.querySelectorAll(modal)].find(isVisible);
  if (!box) throw new DomHelperError(`A ${label} não está aberta para salvar`);
  const before = openDialogElements({ root });
  requireElement(box, save, `Salvar da ${label}`).click();
  await waitUnlessDialog(() => !isVisible(box), { before, root, timeout, description: `a ${label} fechar depois de salvar` });
}

/**
 * Salva a solicitação de procedimentos (que fica por cima: a prescrição abre antes) e depois a prescrição.
 * Para no primeiro aviso do SGHx.
 */
export async function saveFilledScreens({ prescription, root = document, timeout }) {
  await saveScreen(SCREENS.request, { root, timeout });
  if (prescription) await saveScreen(SCREENS.prescription, { root, timeout });
}
