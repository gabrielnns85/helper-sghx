import { createResponse } from './bridge-protocol.js';
import { setPageFieldValue } from './dom/page-fields.js';
import { HISTORY_TIMEOUT_MS, historyRange, parseAcolhimentoEntries } from './history.js';

/** Modal "Certificado em Nuvem" da tela de login (skill sghx, MAPA.md §1 passo 2a). */
const CLOUD_PROVIDER_MODAL = '#modalProvedorCertificado';
const MODAL_SUBMIT = '#modalLoginEntra';

/** Visível de verdade: nem ele nem um ancestral escondido. */
function isShown(win, el) {
  for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
    const style = win.getComputedStyle(node);
    if (node.hidden || style.display === 'none' || style.visibility === 'hidden') return false;
  }
  return Boolean(el);
}

/**
 * Entrar do Certificado em Nuvem (#10). O botão é <a href="javascript:provedorEscolhido()">:
 * clicado do mundo isolado, a CSP da extensão bloqueia o javascript:, então o clique sai daqui.
 * Só esse botão, só com o modal aberto: leva ao provedor escolhido (VIDAAS), não grava nada.
 */
function submitCloudProvider(win) {
  const modal = win.document.querySelector(CLOUD_PROVIDER_MODAL);
  if (!isShown(win, modal)) throw new Error('O modal "Certificado em Nuvem" não está aberto');
  const provider = modal.querySelector('#comboProvedor')?.selectedOptions?.[0]?.text ?? '';
  if (!/vidaas/i.test(provider)) throw new Error('O provedor escolhido não é o VIDAAS; não cliquei em entrar');
  const button = modal.querySelector(MODAL_SUBMIT);
  if (!button) throw new Error('Botão "entrar" do Certificado em Nuvem não encontrado');
  button.click();
  return { clicked: true };
}

/** Índice do Histórico: só leitura, o mesmo pedido da aba Histórico (MAPA.md §16). */
const HISTORY_ENDPOINT = 'CompartilhadoHistoricoUsuario/BuscaGridIndice';
const HISTORY_INDEX_VISUALIZATION = '2';

/**
 * Pede o Índice do Histórico pelo `ajax` da própria página e devolve SÓ os acolhimentos parseados
 * (nunca o HTML, que é dado de paciente). Rejeita se faltar o ajax, vier resposta estranha ou passar
 * de 10 s.
 */
function fetchHistoryIndex(win, payload) {
  const codUsuario = payload?.codUsuario;
  if (!Number.isInteger(codUsuario) || codUsuario <= 0) {
    return Promise.reject(new Error('codUsuario inválido para ler o Histórico'));
  }
  if (typeof win.ajax !== 'function' || typeof win.getGlobalUrl !== 'function') {
    return Promise.reject(new Error('A página não tem ajax/getGlobalUrl para ler o Histórico'));
  }
  const { from, to } = historyRange();
  const data = { CodUsuario: codUsuario, DatInicial: from, DatFinal: to, TipoVisualizacao: HISTORY_INDEX_VISUALIZATION };
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('O Histórico não respondeu dentro do tempo')), HISTORY_TIMEOUT_MS);
    try {
      win.ajax(win.getGlobalUrl(HISTORY_ENDPOINT), data, (html) => {
        clearTimeout(timer);
        if (typeof html === 'string') resolve(parseAcolhimentoEntries(html));
        else reject(new Error('Resposta inesperada do Histórico'));
      });
    } catch (err) {
      clearTimeout(timer); // ajax/getGlobalUrl lançaram na hora: não deixa o timer de 10 s pendente
      reject(err);
    }
  });
}

/**
 * Comandos que a ponte (mundo MAIN) aceita. Nada aqui pode salvar no
 * prontuário: os comandos só leem o estado da página ou preenchem campos,
 * como o usuário faria. Qualquer script da página consegue chamar estes
 * comandos, então nunca exponha algo que a própria página não possa fazer.
 */
export function createPageHandlers(win) {
  return {
    ping() {
      return { ko: Boolean(win.ko), jquery: Boolean(win.jQuery) };
    },
    // Preenche widget DevExtreme ou observable do Knockout (ver src/core/dom/fields.js).
    setFieldValue(payload) {
      return setPageFieldValue(win, payload);
    },
    submitCloudProvider() {
      return submitCloudProvider(win);
    },
    // Acolhimentos do Histórico (data/hora da entrada do paciente): leitura, ver src/core/history.js.
    fetchHistoryIndex(payload) {
      return fetchHistoryIndex(win, payload);
    },
  };
}

export async function handleRequest(request, handlers) {
  if (!Object.hasOwn(handlers, request.type)) {
    return createResponse(request, { ok: false, error: `Comando desconhecido: ${request.type}` });
  }
  try {
    const payload = await handlers[request.type](request.payload);
    return createResponse(request, { ok: true, payload });
  } catch (err) {
    return createResponse(request, { ok: false, error: err?.message ?? err });
  }
}
