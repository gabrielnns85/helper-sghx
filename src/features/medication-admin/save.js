// Salvar automático da administração de medicamentos: OCULTO e DESLIGADO (AUTO_SAVE = false).
// Combinado com o médico na #19: por enquanto ele confere e salva cada tela no SGHx. Ligar isto é decisão
// da #21 e exige rever a regra "nunca salvar sem confirmação do médico" (docs/funcionalidades.md §4).
// Não há configuração nem botão que ligue: só mudando o código. Ainda não validado no SGHx real (o Salvar
// da solicitação abre a impressão da requisição em seguida).
import { clickAndWait, isVisible, openDialogElements, waitUnlessDialog } from '../../core/dom/index.js';

export const AUTO_SAVE = false;

const SCREENS = Object.freeze({
  prescription: { save: '#PrescricaoMedicamentoToolbar_Salvar', modal: '#PrescricaoMedicamento_Modal' },
  request: { save: '#SolicitacaoProcedimentosToolbar_Salvar', modal: '#SolicitacaoProcedimentos_Modal' },
});

async function saveScreen({ save, modal }, { root, timeout }) {
  const box = [...root.querySelectorAll(modal)].find(isVisible);
  if (!box) return;
  const before = openDialogElements({ root });
  await clickAndWait(save, () => true, { root, timeout });
  await waitUnlessDialog(() => !isVisible(box), { before, root, timeout, description: `${modal} fechar depois de salvar` });
}

/** Salva a prescrição (que fica por cima) e depois a solicitação de procedimentos. Para no primeiro aviso. */
export async function saveFilledScreens({ prescription, root = document, timeout }) {
  if (prescription) await saveScreen(SCREENS.prescription, { root, timeout });
  await saveScreen(SCREENS.request, { root, timeout });
}
