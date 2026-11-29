import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { clearFixture } from '../helpers/load-fixture.js';
import { loadPatientFixture, patchContainer, patchPainel, setCid, setVital } from '../helpers/patient-fixture.js';
import { createPatientDataFeature } from '../../src/features/patient-data/index.js';
import { bindSessionToScreen } from '../../src/core/storage/session-lifecycle.js';
import { SCREEN } from '../../src/core/screen/index.js';

/*
 * createPatientDataFeature({ root, pollMs }) → { id: 'patient-data', init({ session, screen, ui }) }.
 * Na consulta lê o paciente (parsePatient), grava em session.set('paciente', …) e relê a cada pollMs
 * (o CID aparece sem mudar o DOM: o Knockout altera o value dos inputs). Só grava quando algo mudou.
 * Se o paciente ou o atendimento mudarem sem fechar o modal, chama session.start() antes de gravar.
 * O painel mostra o resumo (summary.js) só na tela da consulta.
 */
const POLL_MS = 1000;
const MAE = 'MAE SINTETICA';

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

function fakeUi() {
  const sections = [];
  return { sections, registerSection: (s) => sections.push(s), notify: vi.fn(() => () => {}) };
}

function fakeSession() {
  return {
    start: vi.fn().mockResolvedValue({ id: 'a1' }),
    claim: vi.fn().mockResolvedValue({ id: 'a1' }),
    clear: vi.fn().mockResolvedValue(null),
    current: vi.fn().mockResolvedValue({ id: 'a1' }),
    set: vi.fn().mockResolvedValue(undefined),
    get: vi.fn().mockResolvedValue(null),
  };
}

const ENTRADAS = [{ attendance: 1001, seq: 1, dateTime: '29/11/2026 15:34:10' }];

async function setup({ stack = ['fila', 'consulta'], fixture = {}, session = fakeSession(), bridge } = {}) {
  loadPatientFixture(fixture);
  const screen = fakeScreen(...stack);
  const ui = fakeUi();
  const feature = createPatientDataFeature({ root: document, pollMs: POLL_MS });
  await feature.init({ session, screen, ui, bridge });
  await vi.advanceTimersByTimeAsync(0);
  const el = document.createElement('div');
  const controller = new AbortController();
  const render = () => ui.sections[0].render(el, { screen: screen.current(), signal: controller.signal });
  return { feature, session, screen, ui, el, controller, render, tick: (ms = POLL_MS) => vi.advanceTimersByTimeAsync(ms) };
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

describe('patient-data: leitura ao abrir o atendimento', () => {
  it('registra a feature e uma seção "Paciente" só na tela da consulta', async () => {
    const t = await setup();
    expect(t.feature.id).toBe('patient-data');
    expect(t.ui.sections).toHaveLength(1);
    expect(t.ui.sections[0].screens).toEqual([SCREEN.CONSULTA]);
    expect(t.ui.sections[0].title).toMatch(/paciente/i);
  });

  it('já na consulta: lê e grava o paciente na sessão com a chave "paciente"', async () => {
    const t = await setup();
    expect(t.session.set).toHaveBeenCalledTimes(1);
    expect(t.session.set).toHaveBeenCalledWith(
      'paciente',
      expect.objectContaining({ userCode: 782657, attendanceNumber: 1001, name: 'PACIENTE SINTETICO', motherName: MAE }),
      { expectId: 'a1' },
    );
  });

  it('a primeira leitura não chama session.start (o ciclo de vida já abriu o atendimento)', async () => {
    const t = await setup();
    expect(t.session.start).not.toHaveBeenCalled();
  });

  it('modal sobre a consulta (prescrição) não regrava nem abre outro atendimento', async () => {
    const t = await setup();
    t.screen.go('fila', 'consulta', 'prescricao');
    await t.tick(POLL_MS * 3);
    expect(t.session.set).toHaveBeenCalledTimes(1);
    expect(t.session.start).not.toHaveBeenCalled();
  });

  it('na fila não lê nem grava, e não deixa timer', async () => {
    const t = await setup({ stack: ['fila'] });
    await t.tick(POLL_MS * 5);
    expect(t.session.set).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ao entrar na consulta depois, lê e grava', async () => {
    const t = await setup({ stack: ['fila'] });
    t.screen.go('fila', 'consulta');
    await t.tick(0);
    expect(t.session.set).toHaveBeenCalledTimes(1);
  });

  it('ao voltar à fila para de reler e não grava mais nada', async () => {
    const t = await setup();
    t.screen.go('fila');
    setCid('X111', 'CATEGORIA / OUTRA COISA');
    await t.tick(POLL_MS * 5);
    expect(t.session.set).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('patient-data: sinais vitais e peso', () => {
  it('grava os sinais vitais na sessão, junto com o paciente', async () => {
    const t = await setup();
    expect(lastSaved(t.session).vitals).toEqual({
      bloodPressure: { systolic: 120, diastolic: 80 },
      temperature: 36.5,
      heartRate: 88,
      respiratoryRate: 18,
      oxygenSaturation: 97,
      glucose: 95,
      weightKg: 22,
      heightM: 1.1,
    });
  });

  it('relê e regrava quando o peso muda', async () => {
    const t = await setup();
    setVital('Peso (Kg)', '23,400');
    await t.tick();
    expect(t.session.set).toHaveBeenCalledTimes(2);
    expect(lastSaved(t.session).vitals.weightKg).toBe(23.4);
  });

  it('guarda o peso com a precisão da tela e o painel mostra 1 casa', async () => {
    const t = await setup();
    setVital('Peso (Kg)', '3,455');
    await t.tick();
    expect(lastSaved(t.session).vitals.weightKg).toBe(3.455);
    t.render();
    expect(t.el.querySelector('[data-role=weight]').textContent).toBe('3,5 kg');
  });

  it('mostra o peso no resumo do painel, mas não os demais sinais', async () => {
    const t = await setup();
    t.render();
    expect(t.el.querySelector('[data-role=weight]').textContent).toBe('22 kg');
    expect(t.el.textContent).not.toContain('120');
    expect(t.el.textContent).not.toContain('36,5');
  });
});

describe('patient-data: CID e mudanças durante o atendimento', () => {
  it('relê e regrava quando o CID muda', async () => {
    const t = await setup();
    setCid('X111', 'CATEGORIA NOVA / DESCRICAO NOVA');
    await t.tick();
    expect(t.session.set).toHaveBeenCalledTimes(2);
    expect(lastSaved(t.session).cid).toEqual({ code: 'X111', description: 'DESCRICAO NOVA' });
  });

  it('CID vazio na abertura: grava cid null e, depois de salvar o CID, grava com o CID', async () => {
    const t = await setup({ fixture: { cid: { code: '', description: '' } } });
    expect(lastSaved(t.session).cid).toBeNull();
    setCid('X000', 'CATEGORIA TESTE / DESCRICAO TESTE');
    await t.tick();
    expect(lastSaved(t.session).cid).toEqual({ code: 'X000', description: 'DESCRICAO TESTE' });
  });

  it('não regrava enquanto nada mudou', async () => {
    const t = await setup();
    await t.tick(POLL_MS * 10);
    expect(t.session.set).toHaveBeenCalledTimes(1);
  });

  it('troca de paciente sem fechar o modal: apaga o antigo, abre outro atendimento (start) e só então grava', async () => {
    const session = fakeSession();
    session.start.mockResolvedValue({ id: 'a2' });
    const t = await setup({ session });
    patchPainel({ CodUsuario: 900002, NomUsuario: 'OUTRO PACIENTE SINTETICO' });
    patchContainer({ NumAtendimento: 1002, Atendimento: { NumAtendimento: 1002, CodUsuario: 900002 } });
    await t.tick();
    expect(t.session.start).toHaveBeenCalledTimes(1);
    const calls = t.session.set.mock.calls;
    expect(calls).toHaveLength(3);
    expect(calls[1]).toEqual(['paciente', null, { expectId: 'a1' }]); // some o paciente antigo ANTES do start
    expect(calls[2][2]).toEqual({ expectId: 'a2' }); // o novo vai no atendimento que o start abriu
    const [dropOrder, startOrder, writeOrder] = [
      t.session.set.mock.invocationCallOrder[1],
      t.session.start.mock.invocationCallOrder[0],
      t.session.set.mock.invocationCallOrder[2],
    ];
    expect(dropOrder).toBeLessThan(startOrder);
    expect(startOrder).toBeLessThan(writeOrder);
    expect(lastSaved(t.session)).toMatchObject({ userCode: 900002, attendanceNumber: 1002, name: 'OUTRO PACIENTE SINTETICO' });
  });

  it('novo atendimento do mesmo paciente (NumAtendimento muda) também chama start', async () => {
    const t = await setup();
    patchContainer({ NumAtendimento: 1002, Atendimento: { NumAtendimento: 1002 } });
    await t.tick();
    expect(t.session.start).toHaveBeenCalledTimes(1);
    expect(lastSaved(t.session).attendanceNumber).toBe(1002);
  });

  it('mudar só o CID não abre outro atendimento', async () => {
    const t = await setup();
    setCid('X111', 'CATEGORIA / DESCRICAO NOVA');
    await t.tick();
    expect(t.session.start).not.toHaveBeenCalled();
  });
});

describe('patient-data: paciente certo na sessão (identidade)', () => {
  /** Sessão em memória: start abre um atendimento novo e vazio, set(chave, null) esvazia a chave. */
  function memorySession({ failStart = false } = {}) {
    let data = new Map();
    let n = 1;
    return {
      get data() { return data; },
      current: vi.fn(async () => ({ id: `a${n}` })),
      start: vi.fn(async () => {
        if (failStart) throw new Error('Sessão do atendimento indisponível');
        data = new Map();
        n += 1;
        return { id: `a${n}` };
      }),
      claim: vi.fn(async () => ({ id: `a${n}` })),
      clear: vi.fn(async () => { data = new Map(); return null; }),
      set: vi.fn(async (key, value) => { data.set(key, value); }),
      get: vi.fn(async (key) => data.get(key) ?? null),
    };
  }

  const stored = (session) => session.data.get('paciente') ?? null;
  const OUTRO = { CodUsuario: 900002, NomUsuario: 'OUTRO PACIENTE SINTETICO' };
  const trocaAtendimento = { NumAtendimento: 1002, Atendimento: { NumAtendimento: 1002, CodUsuario: 900002 } };

  it('pergunta qual é o atendimento (current) uma vez e grava com o expectId dele', async () => {
    const t = await setup();
    await t.tick(POLL_MS * 3);
    expect(t.session.current).toHaveBeenCalledTimes(1);
    for (const call of t.session.set.mock.calls) expect(call[2]).toEqual({ expectId: 'a1' });
  });

  it('sem atendimento aberto (current null): não grava e o painel mostra a falha', async () => {
    const session = fakeSession();
    session.current.mockResolvedValue(null);
    const t = await setup({ session });
    expect(session.set).not.toHaveBeenCalled();
    t.render();
    expect(t.el.textContent).toMatch(/não foi possível guardar/i);
  });

  it.each([
    ['CodUsuario', { painel: { CodUsuario: null }, container: { Atendimento: { CodUsuario: null } } }],
    ['NumAtendimento', { container: { NumAtendimento: null, Atendimento: { NumAtendimento: null } } }],
  ])('sem %s a identidade não vale: não grava (nunca a chave "null:null") e fica aguardando', async (_campo, fixture) => {
    const t = await setup({ fixture });
    await t.tick(POLL_MS * 3);
    expect(t.session.set).not.toHaveBeenCalled();
    t.render();
    expect(t.el.querySelector('[data-role=message]')).not.toBeNull();
  });

  it('identidade que aparece depois (atendimento carregando) passa a gravar', async () => {
    const t = await setup({ fixture: { container: { NumAtendimento: null, Atendimento: { NumAtendimento: null } } } });
    patchContainer({ NumAtendimento: 1001, Atendimento: { NumAtendimento: 1001 } });
    await t.tick();
    expect(t.session.set).toHaveBeenCalledTimes(1);
    expect(lastSaved(t.session)).toMatchObject({ attendanceNumber: 1001 });
  });

  it('leitura que vira bloqueante depois de um paciente válido: o paciente some da sessão', async () => {
    const session = memorySession();
    const t = await setup({ session });
    expect(stored(session)).toMatchObject({ name: 'PACIENTE SINTETICO' });
    patchPainel({ NomUsuario: 'Paciente' });
    await t.tick();
    expect(stored(session)).toBeNull();
    expect(session.set).toHaveBeenLastCalledWith('paciente', null, { expectId: 'a1' });
    expect(session.clear).not.toHaveBeenCalled(); // só a chave: o atendimento fica
  });

  it('bloqueado e depois o MESMO paciente de volta: regrava sem abrir outro atendimento', async () => {
    const session = memorySession();
    const t = await setup({ session });
    patchPainel({ NomUsuario: 'Paciente' });
    await t.tick();
    patchPainel({ NomUsuario: 'PACIENTE SINTETICO' });
    await t.tick();
    expect(stored(session)).toMatchObject({ name: 'PACIENTE SINTETICO' });
    expect(session.start).not.toHaveBeenCalled();
  });

  it('bloqueado e depois OUTRO paciente: abre outro atendimento (o antigo não vira dono do novo)', async () => {
    const session = memorySession();
    const t = await setup({ session });
    patchPainel({ NomUsuario: 'Paciente' });
    await t.tick();
    patchPainel(OUTRO);
    patchContainer(trocaAtendimento);
    await t.tick();
    expect(session.start).toHaveBeenCalledTimes(1);
    expect(stored(session)).toMatchObject({ userCode: 900002, name: 'OUTRO PACIENTE SINTETICO' });
  });

  it('troca de paciente com start falhando: a sessão fica SEM paciente e o painel avisa', async () => {
    const session = memorySession({ failStart: true });
    const t = await setup({ session });
    patchPainel(OUTRO);
    patchContainer(trocaAtendimento);
    await t.tick();
    expect(stored(session)).toBeNull();
    t.render();
    expect(t.el.textContent).toMatch(/não foi possível guardar/i);
    await t.tick(POLL_MS * 3);
    expect(stored(session)).toBeNull(); // nunca regrava o novo no atendimento do antigo
  });

  it('start funcionou e o set falhou: não repete o start a cada ciclo', async () => {
    const session = fakeSession();
    session.start.mockResolvedValue({ id: 'a2' });
    const t = await setup({ session });
    // Ordem na troca: apagar o antigo (ok) → start (ok) → gravar o novo (falha uma vez) → tenta de novo (ok).
    session.set.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('indisponível')).mockResolvedValue(undefined);
    patchPainel(OUTRO);
    patchContainer(trocaAtendimento);
    await t.tick(POLL_MS * 4);
    expect(session.start).toHaveBeenCalledTimes(1);
    expect(lastSaved(session)).toMatchObject({ userCode: 900002 });
  });

  it('o apagar do paciente antigo vai com o expectId do atendimento antigo', async () => {
    const session = fakeSession();
    session.start.mockResolvedValue({ id: 'a2' });
    const t = await setup({ session });
    patchPainel(OUTRO);
    patchContainer(trocaAtendimento);
    await t.tick();
    expect(session.set).toHaveBeenCalledWith('paciente', null, { expectId: 'a1' });
  });

  it('sair da consulta e voltar abre de novo o atendimento certo (current outra vez)', async () => {
    const t = await setup();
    t.screen.go('fila');
    await t.tick(POLL_MS);
    t.screen.go('fila', 'consulta');
    await t.tick(POLL_MS);
    expect(t.session.current).toHaveBeenCalledTimes(2);
  });
});

describe('patient-data: stop() e start() com leitura em andamento', () => {
  it('a leitura antiga que termina depois não libera a exclusão da nova (sem leituras em paralelo)', async () => {
    const pendentes = [];
    const session = fakeSession();
    session.set.mockImplementation(() => new Promise((resolve) => pendentes.push(resolve)));
    const t = await setup({ session });
    expect(session.set).toHaveBeenCalledTimes(1); // leitura #1 esperando a gravação
    t.screen.go('fila'); // stop
    t.screen.go('fila', 'consulta'); // start: leitura #2
    await t.tick(0);
    expect(session.set).toHaveBeenCalledTimes(2);
    pendentes[0](); // a leitura #1 (antiga) termina agora
    await t.tick(0);
    await t.tick(POLL_MS * 2); // o intervalo tenta ler de novo, mas a #2 ainda está em andamento
    expect(session.set).toHaveBeenCalledTimes(2);
    pendentes[1]();
    await t.tick(0);
  });
});

describe('patient-data: dados inválidos e falhas', () => {
  it('nome inválido (rótulo do sistema): não grava e o painel avisa que não conseguiu ler', async () => {
    const t = await setup({ fixture: { painel: { NomUsuario: 'Paciente' } } });
    expect(t.session.set).not.toHaveBeenCalled();
    t.render();
    expect(t.el.textContent).toMatch(/não foi possível ler|não reconhecido/i);
    expect(t.el.textContent).not.toMatch(/Paciente\b.*Masculino/);
  });

  it('volta a gravar quando o nome passa a ser válido', async () => {
    const t = await setup({ fixture: { painel: { NomUsuario: 'Paciente' } } });
    patchPainel({ NomUsuario: 'PACIENTE SINTETICO' });
    await t.tick();
    expect(t.session.set).toHaveBeenCalledTimes(1);
  });

  it('falha ao gravar: o painel diz o efeito e o que fazer', async () => {
    const session = fakeSession();
    session.set.mockRejectedValue(new Error('indisponível'));
    const t = await setup({ session });
    t.render();
    expect(t.el.textContent).toContain(
      'Não foi possível guardar os dados do paciente. Os outros sites não vão recebê-los; feche e reabra a consulta.',
    );
  });

  it('falha ao gravar na sessão não quebra e tenta de novo no próximo ciclo', async () => {
    const session = fakeSession();
    session.set.mockRejectedValueOnce(new Error('Sessão do atendimento indisponível'));
    const t = await setup({ session });
    await t.tick();
    expect(session.set).toHaveBeenCalledTimes(2);
    expect(t.feature.id).toBe('patient-data');
  });

  it('não escreve no console, nem com nome inválido ou falha da sessão', async () => {
    const spies = ['log', 'info', 'warn', 'error', 'debug'].map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const session = fakeSession();
    session.set.mockRejectedValueOnce(new Error('falha'));
    const t = await setup({ session });
    await t.tick(POLL_MS * 2);
    patchPainel({ NomUsuario: 'NOME' });
    await t.tick(POLL_MS * 2);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});

describe('patient-data: resumo no painel', () => {
  it('mostra nome, idade/nascimento, sexo, SUS, CID e entrada (do acolhimento no Histórico)', async () => {
    const t = await setup({ bridge: { request: vi.fn().mockResolvedValue(ENTRADAS) } });
    t.render();
    const text = t.el.textContent;
    for (const part of ['PACIENTE SINTETICO', '36 anos', '17/05/1990', 'Masculino', '700000000000001', 'DESCRICAO TESTE', '29/11/2026 15:34']) {
      expect(text).toContain(part);
    }
  });

  it('não mostra mãe, endereço, telefones, CPF nem nome social', async () => {
    const t = await setup();
    t.render();
    const text = t.el.textContent;
    for (const secret of [MAE, 'RUA SINTETICA', 'BAIRRO TESTE', '11900000000', '1130000000', '00000000019', 'NOME SOCIAL']) {
      expect(text).not.toContain(secret);
    }
  });

  it('atualiza o resumo quando o CID muda', async () => {
    const t = await setup({ fixture: { cid: { code: '', description: '' } } });
    t.render();
    expect(t.el.textContent).toMatch(/ainda não informado/i);
    setCid('X000', 'CATEGORIA TESTE / DESCRICAO NOVA TESTE');
    await t.tick();
    expect(t.el.textContent).toContain('DESCRICAO NOVA TESTE');
  });

  it('só usa formatted: nada de HTML inserido no painel', async () => {
    const t = await setup();
    t.render();
    expect(t.el.querySelector('script, img, iframe')).toBeNull();
  });

  it('parar o painel (signal abortado) para de atualizá-lo', async () => {
    const t = await setup();
    t.render();
    t.controller.abort();
    const before = t.el.textContent;
    setCid('X222', 'CATEGORIA / DESCRICAO DEPOIS DE FECHAR');
    await t.tick(POLL_MS * 2);
    expect(t.el.textContent).toBe(before);
  });
});

describe('patient-data: apagar ao voltar à fila (ciclo de vida da sessão)', () => {
  /** Sessão em memória: set grava, clear apaga tudo, como o worker. */
  function memorySession() {
    const store = new Map();
    return {
      store,
      start: vi.fn(async () => { store.clear(); return { id: 'a1' }; }),
      claim: vi.fn(async () => ({ id: 'a1' })),
      current: vi.fn(async () => ({ id: 'a1' })),
      clear: vi.fn(async () => { store.clear(); return null; }),
      set: vi.fn(async (key, value) => { store.set(key, value); }),
      get: vi.fn(async (key) => store.get(key) ?? null),
    };
  }

  it('o paciente fica na sessão na consulta e some ao voltar à fila', async () => {
    const session = memorySession();
    loadPatientFixture();
    const screen = fakeScreen('fila');
    const unbind = bindSessionToScreen({ session, screen });
    const feature = createPatientDataFeature({ root: document, pollMs: POLL_MS });
    await feature.init({ session, screen, ui: fakeUi() });

    screen.go('fila', 'consulta');
    await vi.advanceTimersByTimeAsync(0);
    expect(session.store.get('paciente')).toMatchObject({ name: 'PACIENTE SINTETICO' });

    screen.go('fila');
    await vi.advanceTimersByTimeAsync(POLL_MS * 3);
    expect(session.store.has('paciente')).toBe(false);
    unbind();
  });
});

describe('patient-data: dados só na sessão (LGPD)', () => {
  // import.meta.dirname: no jsdom o URL global não aceita file://.
  const DIR = join(import.meta.dirname, '..', '..', 'src', 'features', 'patient-data');
  // Comentários podem citar o que é proibido ("nada de innerHTML"): só o código conta.
  const stripComments = (code) => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const sources = () => readdirSync(DIR).filter((f) => f.endsWith('.js')).map((f) => [f, stripComments(readFileSync(join(DIR, f), 'utf8'))]);

  it('a feature tem os arquivos previstos', () => {
    expect(readdirSync(DIR)).toEqual(expect.arrayContaining(['index.js', 'parse.js', 'validate.js', 'summary.js']));
  });

  it.each([
    ['chrome.storage.local/sync', /storage\s*\.\s*(local|sync)\b/],
    ['localStorage/sessionStorage/indexedDB', /localStorage|sessionStorage|indexedDB/],
    ['console', /\bconsole\s*\./],
    ['rede (fetch/XHR/beacon/WebSocket)', /\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket/],
    ['HTML dinâmico (innerHTML/outerHTML/insertAdjacentHTML/eval)', /innerHTML|outerHTML|insertAdjacentHTML|\beval\s*\(|new Function/],
  ])('nenhum arquivo da feature usa %s', (_nome, pattern) => {
    for (const [file, source] of sources()) {
      expect(source, file).not.toMatch(pattern);
    }
  });
});
