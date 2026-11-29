import { describe, it, expect, afterEach, vi } from 'vitest';
import { installFakeSghx } from '../helpers/fake-sghx-medication.js';
import { createMedicationAdminFeature, AUTO_SAVE } from '../../src/features/medication-admin/index.js';
import { SCREEN } from '../../src/core/screen/index.js';

const FAST = 400;
let fake;
afterEach(() => fake?.uninstall());

function fakeUi() {
  const sections = [];
  const messages = [];
  return {
    sections,
    messages,
    registerSection: (s) => sections.push(s),
    notify: vi.fn((m) => { const entry = { ...m, cleared: false }; messages.push(entry); return () => { entry.cleared = true; }; }),
    errors: () => messages.filter((m) => m.level === 'error' && !m.cleared).map((m) => m.text),
  };
}

function fakeSession(patient) {
  return {
    current: vi.fn(async () => (patient === undefined ? null : { id: 'a1' })),
    get: vi.fn(async (key) => (key === 'paciente' ? patient ?? null : null)),
  };
}

async function setup({ sghx = {}, patient, autoSave, screenId = SCREEN.CONSULTA } = {}) {
  fake = installFakeSghx(sghx);
  const ui = fakeUi();
  const feature = createMedicationAdminFeature({ root: document, timeout: FAST, autoSave });
  const screen = { current: () => ({ id: screenId, stack: ['fila', screenId] }), subscribe: () => () => {} };
  await feature.init({ ui, bridge: fake.bridge, session: fakeSession(patient), screen });
  const el = document.createElement('div');
  ui.sections[0].render(el, { screen: screen.current(), signal: new AbortController().signal });
  return {
    feature, ui, el,
    button: (id) => el.querySelector(`button[data-case="${id}"]`),
    status: () => [...el.querySelectorAll('[data-role="status"] li')].map((li) => li.textContent),
    result: () => el.querySelector('[data-role="result"]').textContent,
    solicitacaoRow: () => document.querySelector('#SolicitacaoProcedimentos_Modal tr[data-bind*="selecionaProcedimento"]'),
    prescriptionRow: () => document.querySelector('#PrescricaoMedicamento_GridFarmaciaBasica tr'),
  };
}

const PATIENT = Object.freeze({ cid: { code: 'R529', description: 'DOR' } });

describe('medication-admin: registro e painel', () => {
  it('registra uma seção para consulta, Sala de Observação, solicitação e prescrição', async () => {
    const t = await setup();
    expect(t.feature.id).toBe('medication-admin');
    expect(t.ui.sections).toHaveLength(1);
    expect(t.ui.sections[0].screens).toEqual([
      SCREEN.CONSULTA, SCREEN.LEITO_OBSERVACAO, SCREEN.SOLICITACAO_PROCEDIMENTO, SCREEN.PRESCRICAO,
    ]);
  });

  it('mostra um botão por caso de teste e o da prescrição domiciliar', async () => {
    const t = await setup();
    const cases = [...t.el.querySelectorAll('button[data-case]')].map((b) => b.dataset.case);
    expect(cases).toEqual(['c1', 'antimicrobiano', 'im', 'vo', 'sc', 'domiciliar']);
  });

  it('salvar automático está desligado no código', () => {
    expect(AUTO_SAVE).toBe(false);
  });
});

describe('medication-admin: medicação comum (sem prescrição)', () => {
  it('IM: abre a solicitação, seleciona o procedimento IM e preenche tudo, sem prescrição', async () => {
    const t = await setup({ patient: PATIENT });

    await t.feature.run('im');

    expect(fake.log.checkedInternal).toEqual([4690]);
    expect(t.solicitacaoRow().dataset.fakeObservacao).toBe('APLICAR 1 AMPOLA IM AGORA - DICLOFENACO 75MG SOLUÇÃO INJETAVEL AMP. 3ML');
    expect(document.querySelector('#idTextAreaDadosClinicos').value).toMatch(/^ADMINISTRAÇÃO DE MEDICAÇÃO: DICLOFENACO/);
    expect(document.querySelector('#PrescricaoMedicamento_Modal')).toBeNull();
    expect(fake.log.saves).toEqual([]);
    expect(t.result()).toMatch(/Confira e salve a Solicitação de Procedimentos/);
    expect(t.ui.errors()).toEqual([]);
  });

  it.each([['vo', 4691], ['sc', 4692]])('%s usa o procedimento da via', async (id, internal) => {
    const t = await setup({ patient: PATIENT });
    await t.feature.run(id);
    expect(fake.log.checkedInternal).toEqual([internal]);
  });

  it('usa o CID da sessão quando a solicitação vem sem CID', async () => {
    const t = await setup({ patient: PATIENT });
    await t.feature.run('im');
    expect(document.querySelector('#SolicitacaoProcedimentos_Modal input[data-bind="value: CodCid, enable: Enable"]').value).toBe('R529');
  });

  it('sem CID na sessão nem na tela: preenche o resto e avisa que falta o CID', async () => {
    const t = await setup({ patient: undefined });
    await t.feature.run('im');
    expect(t.solicitacaoRow()).not.toBeNull();
    expect(t.ui.errors().join(' ')).toMatch(/CID/);
    expect(t.result()).toMatch(/CID/);
  });
});

describe('medication-admin: controlados e antimicrobianos (prescrição de Uso Local)', () => {
  it.each([['c1', 3607, 4690], ['antimicrobiano', 9164, 4690]])(
    '%s: preenche a solicitação e a prescrição com Uso Local',
    async (id, code, internal) => {
      const t = await setup({ patient: PATIENT });

      await t.feature.run(id);

      expect(fake.log.checkedInternal).toEqual([internal]);
      expect(fake.bridge.calls.at(-1).payload.value).toBe(code);
      expect(t.prescriptionRow().querySelector('input.usoLocal').checked).toBe(true);
      expect(t.prescriptionRow().querySelector('abbr.posologia').textContent).toMatch(/AGORA$/);
      expect(fake.log.saves).toEqual([]);
      expect(t.result()).toMatch(/salve a Prescrição e depois a Solicitação/);
    },
  );

  it('mostra o motivo da prescrição no andamento', async () => {
    const t = await setup({ patient: PATIENT });
    await t.feature.run('c1');
    expect(t.status().join(' | ')).toMatch(/controlado/);
  });
});

describe('medication-admin: falhas com mensagem clara', () => {
  it('condutas desativadas: erro diz a etapa e o aviso do SGHx', async () => {
    const t = await setup({ sghx: { condutasDisabled: true } });

    await t.feature.run('im');

    const [error] = t.ui.errors();
    expect(error).toMatch(/abrir a Solicitação de Procedimentos/);
    expect(error).toMatch(/Condutas desativadas/);
    expect(t.result()).toMatch(/Falhou/);
  });

  it('aviso do SGHx na prescrição: erro na etapa da prescrição e a solicitação continua preenchida', async () => {
    const t = await setup({ patient: PATIENT, sghx: { medWarning: 'já foi prescrito e consta pendente entrega!' } });
    await t.feature.run('c1');
    expect(t.ui.errors()[0]).toMatch(/prescrever com Uso Local.*pendente entrega/);
    expect(t.solicitacaoRow()).not.toBeNull();
  });

  it('ignora um segundo clique enquanto preenche', async () => {
    const t = await setup({ patient: PATIENT });
    const first = t.feature.run('im');
    const second = t.feature.run('vo');
    await Promise.all([first, second]);
    expect(fake.log.checkedInternal).toEqual([4690]);
  });

  it('os botões ficam desabilitados durante o preenchimento', async () => {
    const t = await setup({ patient: PATIENT });
    const running = t.feature.run('im');
    expect(t.button('vo').disabled).toBe(true);
    await running;
    expect(t.button('vo').disabled).toBe(false);
  });

  it('clicar no botão roda o caso', async () => {
    const t = await setup({ patient: PATIENT });
    t.button('sc').click();
    await vi.waitFor(() => expect(t.result()).toMatch(/Confira/), { timeout: 2000 });
    expect(fake.log.checkedInternal).toEqual([4692]);
  });
});

describe('medication-admin: prescrição domiciliar de teste (#59)', () => {
  it('insere o item externo e não abre a solicitação de procedimentos', async () => {
    const t = await setup();
    await t.feature.run('domiciliar');
    expect(document.querySelector('#PrescricaoMedicamento_GridFarmaciaExterna tr')).not.toBeNull();
    expect(document.querySelector('#SolicitacaoProcedimentos_Modal')).toBeNull();
    expect(fake.log.saves).toEqual([]);
    expect(t.result()).toMatch(/Confira e salve a Prescrição/);
  });
});

describe('medication-admin: salvar automático (oculto, desligado por padrão)', () => {
  it('ligado só por código: salva a prescrição e depois a solicitação', async () => {
    const t = await setup({ patient: PATIENT, autoSave: true });
    await t.feature.run('c1');
    expect(fake.log.saves).toEqual(['PrescricaoMedicamentoToolbar_Salvar', 'SolicitacaoProcedimentosToolbar_Salvar']);
  });

  it('não salva automático quando faltou o CID', async () => {
    const t = await setup({ autoSave: true });
    await t.feature.run('im');
    expect(fake.log.saves).toEqual([]);
  });
});
