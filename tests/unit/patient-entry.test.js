import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { clearFixture } from '../helpers/load-fixture.js';
import { loadPatientFixture, patchContainer, patchPainel } from '../helpers/patient-fixture.js';
import {
  createPatientDataFeature,
  HISTORY_MAX_ATTEMPTS,
  HISTORY_RETRY_MS,
} from '../../src/features/patient-data/index.js';
import { HISTORY_TIMEOUT_MS } from '../../src/core/history.js';
import { SCREEN } from '../../src/core/screen/index.js';

/*
 * A entrada vem SEMPRE do Histórico: ao abrir a consulta a feature pede em segundo plano, pela ponte,
 * `fetchHistoryIndex({ codUsuario })` (lista de acolhimentos) e usa o mais recente do mesmo atendimento.
 * Não bloqueia a leitura do resto; falha ou falta de acolhimento deixam entry null (no máximo 2 tentativas).
 */
const POLL_MS = 1000;
const ENTRIES = [
  { attendance: 1001, seq: 1, dateTime: '29/11/2026 15:20:00' },
  { attendance: 1001, seq: 5, dateTime: '29/11/2026 15:34:10' },
  { attendance: 1000, seq: 1, dateTime: '28/11/2026 09:00:00' },
];

function fakeScreen(...stack) {
  const make = (s) => Object.freeze({ id: s.at(-1) ?? SCREEN.UNKNOWN, stack: Object.freeze([...s]) });
  let current = make(stack);
  const listeners = new Set();
  return {
    current: () => current,
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    go(...next) {
      const previous = current;
      current = make(next);
      for (const fn of [...listeners]) fn({ previous, current });
    },
  };
}

const fakeSession = () => ({
  current: vi.fn().mockResolvedValue({ id: 'a1' }),
  start: vi.fn().mockResolvedValue({ id: 'a1' }),
  claim: vi.fn().mockResolvedValue({ id: 'a1' }),
  clear: vi.fn().mockResolvedValue(null),
  set: vi.fn().mockResolvedValue(undefined),
  get: vi.fn().mockResolvedValue(null),
});

async function setup({ request = vi.fn().mockResolvedValue(ENTRIES), withBridge = true, stack = ['fila', 'consulta'], fixture = {} } = {}) {
  loadPatientFixture(fixture);
  const session = fakeSession();
  const screen = fakeScreen(...stack);
  const bridge = { request };
  const ui = { sections: [], registerSection(s) { this.sections.push(s); }, notify: vi.fn(() => () => {}) };
  const feature = createPatientDataFeature({ root: document, pollMs: POLL_MS });
  await feature.init({ session, screen, ui, ...(withBridge ? { bridge } : {}) });
  await vi.advanceTimersByTimeAsync(0);
  const render = () => {
    const el = document.createElement('div');
    ui.sections[0].render(el, { screen: screen.current(), signal: new AbortController().signal });
    return el;
  };
  const entryText = () => render().querySelector('[data-role=entry]')?.textContent ?? null;
  return { session, screen, bridge, request, ui, render, entryText, tick: (ms = POLL_MS) => vi.advanceTimersByTimeAsync(ms) };
}

const lastSaved = (session) => session.set.mock.calls.at(-1)?.[1];

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  clearFixture();
});

describe('patient-data: entrada pelo Histórico', () => {
  it('ao abrir a consulta pede o Índice do paciente em segundo plano, uma vez', async () => {
    const t = await setup();
    expect(t.request).toHaveBeenCalledTimes(1);
    expect(t.request).toHaveBeenCalledWith('fetchHistoryIndex', { codUsuario: 782657 }, expect.any(Object));
  });

  it('o pedido do Histórico espera pelo menos os 10 s do handler (o cliente da ponte espera só 1 s)', async () => {
    const t = await setup();
    const options = t.request.mock.calls[0][2];
    expect(options.timeoutMs).toBeGreaterThanOrEqual(HISTORY_TIMEOUT_MS);
  });

  it('grava na sessão o acolhimento mais recente do mesmo atendimento como entry { date, time }', async () => {
    const t = await setup();
    expect(lastSaved(t.session).entry).toEqual({ date: '29/11/2026', time: '15:34' });
  });

  it('não bloqueia: grava o paciente com entry null enquanto o Histórico não responde, e regrava ao chegar', async () => {
    let resolve;
    const request = vi.fn(() => new Promise((r) => { resolve = r; }));
    const t = await setup({ request });
    expect(t.session.set).toHaveBeenCalledTimes(1);
    expect(lastSaved(t.session)).toMatchObject({ name: 'PACIENTE SINTETICO', entry: null });
    resolve(ENTRIES);
    await t.tick();
    expect(t.session.set).toHaveBeenCalledTimes(2);
    expect(lastSaved(t.session).entry).toEqual({ date: '29/11/2026', time: '15:34' });
  });

  it('sem acolhimento do atendimento, usa o mais recente da lista', async () => {
    const request = vi.fn().mockResolvedValue([{ attendance: 1000, seq: 1, dateTime: '28/11/2026 09:00:00' }]);
    const t = await setup({ request });
    expect(lastSaved(t.session).entry).toEqual({ date: '28/11/2026', time: '09:00' });
  });

  it('pede uma vez por identidade: leituras seguintes e modais não repetem o pedido', async () => {
    const t = await setup();
    await t.tick(POLL_MS * 5);
    t.screen.go('fila', 'consulta', 'prescricao');
    await t.tick(POLL_MS * 5);
    expect(t.request).toHaveBeenCalledTimes(1);
  });

  it('troca de paciente no mesmo modal: novo pedido com o novo código, entry do novo paciente', async () => {
    const request = vi.fn((type, { codUsuario }) =>
      Promise.resolve(codUsuario === 900001 ? [{ attendance: 2002, seq: 1, dateTime: '29/11/2026 18:00:00' }] : ENTRIES),
    );
    const t = await setup({ request });
    patchPainel({ CodUsuario: 900001, NomUsuario: 'OUTRO PACIENTE SINTETICO' });
    patchContainer({ NumAtendimento: 2002 });
    await t.tick(POLL_MS * 2);
    expect(request).toHaveBeenLastCalledWith('fetchHistoryIndex', { codUsuario: 900001 }, expect.any(Object));
    expect(lastSaved(t.session)).toMatchObject({ userCode: 900001, entry: { date: '29/11/2026', time: '18:00' } });
  });

  it('a entrada de um paciente nunca vai para o seguinte enquanto o novo Histórico não chega', async () => {
    let resolveSecond;
    const request = vi
      .fn()
      .mockResolvedValueOnce(ENTRIES)
      .mockImplementationOnce(() => new Promise((r) => { resolveSecond = r; }));
    const t = await setup({ request });
    patchPainel({ CodUsuario: 900001, NomUsuario: 'OUTRO PACIENTE SINTETICO' });
    patchContainer({ NumAtendimento: 2002 });
    await t.tick(POLL_MS * 2);
    expect(lastSaved(t.session)).toMatchObject({ userCode: 900001, entry: null });
    resolveSecond([]);
  });
});

describe('patient-data: falhas do Histórico', () => {
  it('falha do pedido: grava o resto com entry null, sem lançar e sem console', async () => {
    const spies = ['log', 'info', 'warn', 'error', 'debug'].map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const t = await setup({ request: vi.fn().mockRejectedValue(new Error('ponte fora do ar')) });
    expect(lastSaved(t.session)).toMatchObject({ name: 'PACIENTE SINTETICO', entry: null });
    spies.forEach((spy) => expect(spy).not.toHaveBeenCalled());
  });

  it('tenta de novo depois do intervalo e para no máximo de tentativas', async () => {
    const request = vi.fn().mockRejectedValue(new Error('falhou'));
    const t = await setup({ request });
    expect(request).toHaveBeenCalledTimes(1);
    await t.tick(HISTORY_RETRY_MS - POLL_MS * 2);
    expect(request).toHaveBeenCalledTimes(1);
    await t.tick(HISTORY_RETRY_MS * 3);
    expect(request).toHaveBeenCalledTimes(HISTORY_MAX_ATTEMPTS);
    expect(HISTORY_MAX_ATTEMPTS).toBe(2);
  });

  it('a segunda tentativa que der certo preenche a entrada', async () => {
    const request = vi.fn().mockRejectedValueOnce(new Error('falhou')).mockResolvedValue(ENTRIES);
    const t = await setup({ request });
    expect(lastSaved(t.session).entry).toBeNull();
    await t.tick(HISTORY_RETRY_MS + POLL_MS);
    expect(lastSaved(t.session).entry).toEqual({ date: '29/11/2026', time: '15:34' });
    await t.tick(HISTORY_RETRY_MS * 3);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('sem nenhum acolhimento: entry null e conta como tentativa', async () => {
    const request = vi.fn().mockResolvedValue([]);
    const t = await setup({ request });
    expect(lastSaved(t.session).entry).toBeNull();
    await t.tick(HISTORY_RETRY_MS * 4);
    expect(request).toHaveBeenCalledTimes(HISTORY_MAX_ATTEMPTS);
  });

  it('resposta que não é lista ou com lixo: entry null, sem lançar', async () => {
    for (const payload of [null, undefined, 'texto', { a: 1 }, [null, 3, { dateTime: 5 }]]) {
      const t = await setup({ request: vi.fn().mockResolvedValue(payload) });
      expect(lastSaved(t.session).entry).toBeNull();
      clearFixture();
    }
  });

  it('sem ponte (ctx.bridge ausente): lê e grava normalmente, com entry null', async () => {
    const t = await setup({ withBridge: false });
    expect(lastSaved(t.session)).toMatchObject({ name: 'PACIENTE SINTETICO', entry: null });
  });

  it('nome inválido: não pede o Histórico nem grava', async () => {
    const t = await setup({ fixture: { painel: { NomUsuario: 'Paciente' } } });
    expect(t.request).not.toHaveBeenCalled();
    expect(t.session.set).not.toHaveBeenCalled();
  });
});

describe('patient-data: saindo da consulta', () => {
  it('na fila não pede o Histórico', async () => {
    const t = await setup({ stack: ['fila'] });
    await t.tick(POLL_MS * 5);
    expect(t.request).not.toHaveBeenCalled();
  });

  it('resposta que chega depois de voltar à fila não grava nada', async () => {
    let resolve;
    const request = vi.fn(() => new Promise((r) => { resolve = r; }));
    const t = await setup({ request });
    const writes = t.session.set.mock.calls.length;
    t.screen.go('fila');
    resolve(ENTRIES);
    await t.tick(POLL_MS * 3);
    expect(t.session.set).toHaveBeenCalledTimes(writes);
  });

  it('reabrir a consulta depois de sair pede o Histórico de novo', async () => {
    const t = await setup();
    t.screen.go('fila');
    await t.tick(POLL_MS);
    t.screen.go('fila', 'consulta');
    await t.tick(POLL_MS * 2);
    expect(t.request).toHaveBeenCalledTimes(2);
  });
});

describe('patient-data: falha do Histórico visível no painel', () => {
  const FALHA = /não foi possível ler o Histórico/i;

  it('esgotadas as tentativas com erro: o painel diz que não foi possível ler o Histórico', async () => {
    const t = await setup({ request: vi.fn().mockRejectedValue(new Error('ponte fora do ar')) });
    await t.tick(HISTORY_RETRY_MS * 3);
    expect(t.entryText()).toMatch(FALHA);
  });

  it('enquanto ainda há tentativa a fazer, mostra "—" (não anuncia falha cedo demais)', async () => {
    const t = await setup({ request: vi.fn().mockRejectedValue(new Error('falhou')) });
    expect(t.entryText()).toBe('—');
  });

  it('sem nenhum acolhimento (resposta vazia) não é falha: continua "—"', async () => {
    const t = await setup({ request: vi.fn().mockResolvedValue([]) });
    await t.tick(HISTORY_RETRY_MS * 3);
    expect(t.entryText()).toBe('—');
  });

  it('a 2ª tentativa que dá certo mostra a entrada, sem aviso de falha', async () => {
    const request = vi.fn().mockRejectedValueOnce(new Error('falhou')).mockResolvedValue(ENTRIES);
    const t = await setup({ request });
    await t.tick(HISTORY_RETRY_MS + POLL_MS);
    expect(t.entryText()).toBe('29/11/2026 15:34');
  });

  it('o sinal de falha não vai para a sessão: o objeto gravado é o mesmo de sempre', async () => {
    const t = await setup({ request: vi.fn().mockRejectedValue(new Error('falhou')) });
    await t.tick(HISTORY_RETRY_MS * 3);
    expect(JSON.stringify(lastSaved(t.session))).not.toMatch(/Hist[óo]rico|failed|fail/i);
    expect(Object.keys(lastSaved(t.session))).not.toContain('entryFailed');
  });

  it('troca de paciente: o aviso do paciente anterior não vale para o novo', async () => {
    const request = vi.fn().mockRejectedValueOnce(new Error('a')).mockRejectedValueOnce(new Error('b')).mockImplementation(() => new Promise(() => {}));
    const t = await setup({ request });
    await t.tick(HISTORY_RETRY_MS * 3);
    expect(t.entryText()).toMatch(FALHA);
    patchPainel({ CodUsuario: 900002, NomUsuario: 'OUTRO PACIENTE SINTETICO' });
    patchContainer({ NumAtendimento: 2002, Atendimento: { NumAtendimento: 2002, CodUsuario: 900002 } });
    await t.tick(POLL_MS * 2);
    expect(t.entryText()).toBe('—');
  });

  it('a falha não escreve no console', async () => {
    const spies = ['log', 'info', 'warn', 'error', 'debug'].map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const t = await setup({ request: vi.fn().mockRejectedValue(new Error('falhou')) });
    await t.tick(HISTORY_RETRY_MS * 3);
    spies.forEach((spy) => expect(spy).not.toHaveBeenCalled());
  });
});
