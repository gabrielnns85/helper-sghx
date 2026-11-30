import { describe, it, expect, afterEach, vi } from 'vitest';
import { installFakeSghx } from '../helpers/fake-sghx-medication.js';
import { createPrescriptionFeature } from '../../src/features/prescription/index.js';
import { EXAMPLE_KITS, EXAMPLE_MEDICATIONS } from '../../src/core/prescription/examples.js';
import { SCREEN } from '../../src/core/screen/index.js';

const FAST = 400;
let fake;
afterEach(() => fake?.uninstall());

function fakeSettings(initial, { invalid = [] } = {}) {
  let listener = null;
  return {
    get: vi.fn(async (key) => (key === 'prescription' ? initial : undefined)),
    ignoredKeys: vi.fn(async () => invalid),
    subscribe: vi.fn((fn) => { listener = fn; return () => { listener = null; }; }),
    emit: (prescription) => listener?.({ prescription }),
  };
}

function fakeUi() {
  const sections = [];
  const messages = [];
  return {
    sections,
    messages,
    registerSection: (s) => sections.push(s),
    notify: vi.fn((m) => { messages.push(m); return () => {}; }),
  };
}

const PRESCRIPTION = Object.freeze({ medications: EXAMPLE_MEDICATIONS, kits: EXAMPLE_KITS });

async function setup({ sghx = {}, prescription = PRESCRIPTION, brokenSettings = false, invalid } = {}) {
  fake = installFakeSghx(sghx);
  const ui = fakeUi();
  const settings = fakeSettings(prescription, { invalid });
  if (brokenSettings) settings.get.mockRejectedValue(new Error('storage fora'));
  const feature = createPrescriptionFeature({ root: document, timeout: FAST });
  await feature.init({ ui, bridge: fake.bridge, settings });
  const el = document.createElement('div');
  document.body.appendChild(el);
  ui.sections[0].render(el, { signal: new AbortController().signal });
  const q = (sel) => el.querySelector(sel);
  return {
    feature, ui, el, settings,
    kit: (id) => q(`button[data-kit="${id}"]`),
    med: (id) => q(`input[data-med="${id}"]`),
    launch: () => q('button[data-role="launch"]'),
    clear: () => q('button[data-role="clear"]'),
    search: () => q('input[data-role="search"]'),
    visibleMeds: () => [...el.querySelectorAll('[data-role="medications"] label')].filter((l) => !l.hidden).map((l) => l.dataset.medItem),
    status: () => [...el.querySelectorAll('[data-role="status"] li')].map((li) => li.textContent),
    result: () => q('[data-role="result"]').textContent,
  };
}

const click = (node) => node.dispatchEvent(new MouseEvent('click', { bubbles: true }));
const check = (input) => { input.checked = !input.checked; input.dispatchEvent(new Event('change', { bubbles: true })); };

describe('prescription: painel', () => {
  it('registra a seção para consulta, Sala de Observação e Prescrição', async () => {
    const t = await setup();
    expect(t.feature.id).toBe('prescription');
    expect(t.ui.sections[0].screens).toEqual([SCREEN.CONSULTA, SCREEN.LEITO_OBSERVACAO, SCREEN.PRESCRICAO]);
  });

  it('mostra um botão por kit e uma caixa por medicamento, separando uso local e domiciliar', async () => {
    const t = await setup();
    expect(EXAMPLE_KITS.every((k) => t.kit(k.id))).toBe(true);
    expect(EXAMPLE_MEDICATIONS.every((m) => t.med(m.id))).toBe(true);
    const groups = [...t.el.querySelectorAll('[data-role="medications"] [data-group]')].map((g) => g.dataset.group);
    expect(groups).toEqual(['local', 'home']);
    expect(t.el.textContent).toContain(EXAMPLE_MEDICATIONS[0].dosage);
  });

  it('clicar arma e o Lançar mostra quantos itens vai inserir; sem nada armado fica desabilitado', async () => {
    const t = await setup();
    expect(t.launch().disabled).toBe(true);
    check(t.med('dipirona-ev'));
    expect(t.launch().disabled).toBe(false);
    expect(t.launch().textContent).toMatch(/Lançar 1 item/);
  });

  it('o kit só arma os itens dele (não lança)', async () => {
    const t = await setup();
    const kit = EXAMPLE_KITS[0];
    click(t.kit(kit.id));
    expect(kit.items.every((id) => t.med(id).checked)).toBe(true);
    expect(t.launch().textContent).toMatch(new RegExp(`Lançar ${kit.items.length} ite`));
    expect(fake.log.conduta).toEqual([]);
  });

  it('Lançar insere tudo o que está armado, mostra o andamento e não salva', async () => {
    const t = await setup();
    check(t.med('dipirona-ev'));
    check(t.med('dipirona-casa'));

    await t.feature.launch();

    expect(document.querySelectorAll('#PrescricaoMedicamento_GridFarmaciaBasica tr')).toHaveLength(1);
    expect(document.querySelectorAll('#PrescricaoMedicamento_GridFarmaciaExterna tr')).toHaveLength(1);
    expect(t.status().every((s) => s.startsWith('✓'))).toBe(true);
    expect(t.result()).toMatch(/Confira e salve a Prescrição/);
    expect(fake.log.saves).toEqual([]);
  });

  it('depois de lançar, desarma o que entrou; o que falhou continua armado', async () => {
    const t = await setup({ sghx: { displayed: { 9689: 'OUTRO' } } });
    check(t.med('dipirona-ev'));
    check(t.med('metoclopramida-ev'));
    check(t.med('dipirona-casa'));

    await t.feature.launch();

    expect(t.med('dipirona-ev').checked).toBe(false);
    expect(t.med('metoclopramida-ev').checked).toBe(true);
    expect(t.med('dipirona-casa').checked).toBe(true);
    expect(t.result()).toMatch(/Parou em "Metoclopramida EV"/);
    expect(t.result()).toMatch(/não salve sem conferir/);
    expect(t.ui.notify).toHaveBeenCalledWith(expect.objectContaining({ level: 'error' }));
  });

  it('item já prescrito aparece como pulado', async () => {
    const t = await setup();
    check(t.med('dipirona-ev'));
    await t.feature.launch();
    check(t.med('dipirona-ev'));
    await t.feature.launch();
    expect(t.status()[0]).toMatch(/já estava na Prescrição/);
  });

  it('a busca filtra a lista pelo rótulo ou nome, sem acento', async () => {
    const t = await setup();
    t.search().value = 'metoclo';
    t.search().dispatchEvent(new Event('input', { bubbles: true }));
    expect(t.visibleMeds()).toEqual(['metoclopramida-ev', 'metoclopramida-casa']);
  });

  it('Limpar desarma tudo', async () => {
    const t = await setup();
    click(t.kit(EXAMPLE_KITS[0].id));
    click(t.clear());
    expect(t.launch().disabled).toBe(true);
  });

  it('enquanto lança, os botões ficam desabilitados e um segundo Lançar é ignorado', async () => {
    const t = await setup();
    check(t.med('dipirona-ev'));
    const first = t.feature.launch();
    expect(t.launch().disabled).toBe(true);
    await t.feature.launch();
    await first;
    expect(document.querySelectorAll('#PrescricaoMedicamento_GridFarmaciaBasica tr')).toHaveLength(1);
  });

  it('mudança nas configurações atualiza a lista sem recarregar e desarma o que saiu', async () => {
    const t = await setup();
    check(t.med('dipirona-ev'));
    t.settings.emit({ medications: EXAMPLE_MEDICATIONS.slice(1), kits: [] });
    await vi.waitFor(() => expect(t.med('dipirona-ev')).toBeNull());
    expect(t.launch().disabled).toBe(true);
    expect(t.el.querySelector('button[data-kit]')).toBeNull();
  });

  it('configurações ilegíveis: usa os exemplos e avisa', async () => {
    const t = await setup({ brokenSettings: true });
    expect(t.med('dipirona-ev')).not.toBeNull();
    expect(t.ui.notify).toHaveBeenCalledWith(expect.objectContaining({ level: 'error' }));
  });

  it('lista salva que ficou inválida: não oferece os exemplos no lugar dela e avisa onde corrigir', async () => {
    const t = await setup({ invalid: ['prescription'] });
    expect(t.el.querySelector('input[data-med]')).toBeNull();
    expect(t.el.querySelector('button[data-kit]')).toBeNull();
    expect(t.el.textContent).toMatch(/lista salva.*inválida/i);
    expect(t.ui.notify).toHaveBeenCalledWith(expect.objectContaining({ level: 'error', text: expect.stringMatching(/Configurações/) }));
  });

  it('o resultado conta os itens que já estavam na Prescrição', async () => {
    const t = await setup();
    check(t.med('dipirona-ev'));
    await t.feature.launch();
    check(t.med('dipirona-ev'));
    check(t.med('dipirona-casa'));
    await t.feature.launch();
    expect(t.result()).toMatch(/1 já estava na Prescrição/);
  });

  it('lista vazia: explica onde montar a lista', async () => {
    const t = await setup({ prescription: { medications: [], kits: [] } });
    expect(t.el.textContent).toMatch(/Configurações/);
  });
});
