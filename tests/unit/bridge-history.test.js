import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { createRequest } from '../../src/core/bridge-protocol.js';
import { createPageHandlers, handleRequest } from '../../src/core/bridge-handlers.js';
import { MEDICO, indexHtml, indexRow } from '../helpers/history-index.js';

/*
 * fetchHistoryIndex({ codUsuario }) roda no mundo da página: pede o Índice do Histórico (leitura) pelo
 * `ajax` do próprio SGHx e devolve SÓ os acolhimentos já parseados, nunca o HTML (dado de paciente).
 */
const ENDPOINT = 'CompartilhadoHistoricoUsuario/BuscaGridIndice';

function fakeWin(respond = () => indexHtml(indexRow())) {
  return {
    ajax: vi.fn((url, data, callback) => callback(respond(url, data))),
    getGlobalUrl: vi.fn((path) => `/sistema/${path}`),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 10, 29, 12));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('bridge: fetchHistoryIndex', () => {
  it('pede o Índice pelo ajax da página, 30 dias até hoje, sem gravar nada', async () => {
    const win = fakeWin();
    await createPageHandlers(win).fetchHistoryIndex({ codUsuario: 782657 });
    expect(win.getGlobalUrl).toHaveBeenCalledWith(ENDPOINT);
    expect(win.ajax).toHaveBeenCalledTimes(1);
    expect(win.ajax.mock.calls[0][0]).toBe(`/sistema/${ENDPOINT}`);
    expect(win.ajax.mock.calls[0][1]).toEqual({ CodUsuario: 782657, DatInicial: '30/10/2026', DatFinal: '29/11/2026', TipoVisualizacao: '2' });
  });

  it('devolve só os acolhimentos parseados, nunca o HTML', async () => {
    const win = fakeWin(() =>
      indexHtml(indexRow({ attendance: 1001, seq: 11, action: 5, procedure: MEDICO }), indexRow({ attendance: 1001, seq: 1, dateTime: '29/11/2026 15:20:00' })),
    );
    const result = await createPageHandlers(win).fetchHistoryIndex({ codUsuario: 782657 });
    expect(result).toEqual([{ attendance: 1001, seq: 1, dateTime: '29/11/2026 15:20:00' }]);
    expect(JSON.stringify(result)).not.toMatch(/<tr|<td|MEDICO/);
  });

  it.each([[0], [-1], [1.5], ['782657'], [null], [undefined], [NaN], [Infinity]])('recusa codUsuario inválido (%s) sem chamar o ajax', async (codUsuario) => {
    const win = fakeWin();
    await expect(createPageHandlers(win).fetchHistoryIndex({ codUsuario })).rejects.toThrow(/codUsuario/i);
    expect(win.ajax).not.toHaveBeenCalled();
  });

  it('recusa payload ausente', async () => {
    await expect(createPageHandlers(fakeWin()).fetchHistoryIndex()).rejects.toThrow(/codUsuario/i);
  });

  it('rejeita quando a página não tem ajax ou getGlobalUrl', async () => {
    await expect(createPageHandlers({}).fetchHistoryIndex({ codUsuario: 1 })).rejects.toThrow();
    await expect(createPageHandlers({ ajax: vi.fn() }).fetchHistoryIndex({ codUsuario: 1 })).rejects.toThrow();
  });

  it('rejeita resposta que não é texto', async () => {
    await expect(createPageHandlers(fakeWin(() => ({ erro: true }))).fetchHistoryIndex({ codUsuario: 1 })).rejects.toThrow();
  });

  it('rejeita se o ajax lançar', async () => {
    const win = { ajax: () => { throw new Error('quebrou'); }, getGlobalUrl: (p) => p };
    await expect(createPageHandlers(win).fetchHistoryIndex({ codUsuario: 1 })).rejects.toThrow('quebrou');
  });

  it('se o ajax lançar na hora, não deixa o timer de 10 s pendente', async () => {
    const win = { ajax: () => { throw new Error('quebrou'); }, getGlobalUrl: (p) => p };
    await expect(createPageHandlers(win).fetchHistoryIndex({ codUsuario: 1 })).rejects.toThrow('quebrou');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('se o getGlobalUrl lançar na hora, também não deixa timer', async () => {
    const win = { ajax: vi.fn(), getGlobalUrl: () => { throw new Error('sem url'); } };
    await expect(createPageHandlers(win).fetchHistoryIndex({ codUsuario: 1 })).rejects.toThrow('sem url');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('resposta a tempo limpa o timer', async () => {
    await createPageHandlers(fakeWin()).fetchHistoryIndex({ codUsuario: 1 });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rejeita por tempo (10 s) se a página nunca responder', async () => {
    const win = { ajax: vi.fn(), getGlobalUrl: (p) => p };
    const promise = createPageHandlers(win).fetchHistoryIndex({ codUsuario: 1 });
    const assertion = expect(promise).rejects.toThrow(/tempo|timeout/i);
    await vi.advanceTimersByTimeAsync(10_000);
    await assertion;
  });

  it('resposta tardia depois do tempo é ignorada', async () => {
    let callback;
    const win = { ajax: (url, data, cb) => { callback = cb; }, getGlobalUrl: (p) => p };
    const promise = createPageHandlers(win).fetchHistoryIndex({ codUsuario: 1 });
    const assertion = expect(promise).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(10_000);
    await assertion;
    expect(() => callback(indexHtml(indexRow()))).not.toThrow();
  });

  it('chega pela ponte como comando conhecido', async () => {
    const handlers = createPageHandlers(fakeWin());
    const res = await handleRequest(createRequest('fetchHistoryIndex', { codUsuario: 782657 }, 'h1'), handlers);
    expect(res).toMatchObject({ id: 'h1', ok: true });
    expect(res.payload).toEqual([{ attendance: 1001, seq: 1, dateTime: '29/11/2026 15:20:00' }]);
  });
});
