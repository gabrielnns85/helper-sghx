// Entrada do paciente (#16): vem SEMPRE do acolhimento mais recente do Histórico, pedido em segundo plano
// pela ponte (`fetchHistoryIndex`, src/core/bridge-handlers.js). Um pedido por identidade (paciente +
// atendimento); falha ou falta de acolhimento deixam a entrada null e tentam de novo depois de um tempo,
// no máximo HISTORY_MAX_ATTEMPTS vezes. Nada de console: esgotadas as tentativas com ERRO, `failedFor`
// avisa o painel (diferente de "sem acolhimento", que é só entrada vazia). Esse aviso não vai para a sessão.
import { HISTORY_TIMEOUT_MS, pickEntry } from '../../core/history.js';

export const HISTORY_RETRY_MS = 5000;
export const HISTORY_MAX_ATTEMPTS = 2;
/** O cliente da ponte espera 1 s por padrão; o Histórico pode levar até o tempo do handler, com folga. */
const BRIDGE_MARGIN_MS = 2000;
const REQUEST_OPTIONS = Object.freeze({ timeoutMs: HISTORY_TIMEOUT_MS + BRIDGE_MARGIN_MS });

/**
 * @param {{ bridge?: { request(type: string, payload?: unknown, options?: { timeoutMs?: number }): Promise<unknown> }, onChange: () => void }} opts
 */
export function createEntryLoader({ bridge, onChange }) {
  let state = null;
  let generation = 0;

  const isCurrent = (run, key) => run === generation && state?.key === key;

  async function load(key, userCode, attendanceNumber) {
    const run = generation;
    let entry = null;
    let failed = false;
    try {
      entry = pickEntry(await bridge.request('fetchHistoryIndex', { codUsuario: userCode }, REQUEST_OPTIONS), attendanceNumber);
    } catch {
      failed = true; // sem entrada; a próxima tentativa vem depois do intervalo
    }
    if (!isCurrent(run, key)) return;
    state = { ...state, inFlight: false, entry, failed, finishedAt: Date.now() };
    if (entry !== null || (failed && state.attempts >= HISTORY_MAX_ATTEMPTS)) onChange();
  }

  return {
    /** Pede o Histórico se ainda for preciso para esta identidade (não bloqueia). */
    ensure({ key, userCode, attendanceNumber }) {
      if (!bridge || !Number.isInteger(userCode) || userCode <= 0) return;
      if (state?.key !== key) state = { key, attempts: 0, finishedAt: 0, inFlight: false, entry: null, failed: false };
      if (state.inFlight || state.entry !== null || state.attempts >= HISTORY_MAX_ATTEMPTS) return;
      if (state.attempts > 0 && Date.now() - state.finishedAt < HISTORY_RETRY_MS) return;
      state = { ...state, attempts: state.attempts + 1, inFlight: true };
      load(key, userCode, attendanceNumber);
    },

    /** Entrada desta identidade, ou null (ainda não chegou, falhou ou não há acolhimento). */
    entryFor(key) {
      return state?.key === key ? state.entry : null;
    },

    /** Esgotou as tentativas e todas deram erro: o painel avisa (sem acolhimento não conta como falha). */
    failedFor(key) {
      return state?.key === key && !state.inFlight && state.entry === null && state.failed && state.attempts >= HISTORY_MAX_ATTEMPTS;
    },

    /** Esquece tudo (saiu da consulta): respostas atrasadas são ignoradas. */
    reset() {
      generation += 1;
      state = null;
    },
  };
}
