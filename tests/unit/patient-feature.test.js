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

  it('troca de paciente sem fechar o modal: abre outro atendimento (start) antes de gravar', async () => {
    const t = await setup();
    patchPainel({ CodUsuario: 782658, NomUsuario: 'OUTRO PACIENTE SINTETICO' });
    patchContainer({ NumAtendimento: 1002, Atendimento: { NumAtendimento: 1002, CodUsuario: 782658 } });
    await t.tick();
    expect(t.session.start).toHaveBeenCalledTimes(1);
    expect(t.session.set).toHaveBeenCalledTimes(2);
    expect(t.session.start.mock.invocationCallOrder[0]).toBeLessThan(t.session.set.mock.invocationCallOrder[1]);
    expect(lastSaved(t.session)).toMatchObject({ userCode: 782658, attendanceNumber: 1002, name: 'OUTRO PACIENTE SINTETICO' });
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
