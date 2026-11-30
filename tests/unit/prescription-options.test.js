import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { initPrescriptionPage } from '../../src/options/prescription-page.js';
import { createSettings } from '../../src/core/storage/settings.js';
import { DEFAULT_SETTINGS } from '../../src/core/storage/defaults.js';
import { validateSetting } from '../../src/core/storage/settings-rules.js';
import { EXAMPLE_KITS, EXAMPLE_MEDICATIONS } from '../../src/core/prescription/examples.js';
import { createFakeArea, createFakeEvent } from '../helpers/fake-chrome.js';

const OPTIONS_DIR = join(import.meta.dirname, '..', '..', 'src', 'options');
const HTML = readFileSync(join(OPTIONS_DIR, 'prescription.html'), 'utf8');
const page = new DOMParser().parseFromString(HTML, 'text/html');
const MAIN = new DOMParser().parseFromString(readFileSync(join(OPTIONS_DIR, 'options.html'), 'utf8'), 'text/html');

let area;
let onChanged;
let settings;
let confirm;

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const medRow = (id) => $(`[data-med-row="${id}"]`);
const kitRow = (id) => $(`[data-kit-row="${id}"]`);
const status = () => $('#status').textContent;
const stored = async () => (await area.get('settings')).settings?.prescription;
const click = (node) => node.dispatchEvent(new MouseEvent('click', { bubbles: true }));
const type = (node, value) => {
  node.value = value;
  node.dispatchEvent(new Event('input', { bubbles: true }));
  node.dispatchEvent(new Event('change', { bubbles: true }));
};
const setChecked = (node, checked) => {
  node.checked = checked;
  node.dispatchEvent(new Event('change', { bubbles: true }));
};

async function open(initial = {}) {
  document.body.innerHTML = page.body.innerHTML;
  onChanged = createFakeEvent();
  area = createFakeArea(initial, { onChanged, areaName: 'local' });
  settings = createSettings({ area, onChanged });
  confirm = vi.fn(() => true);
  return initPrescriptionPage({ settings, root: document, confirm });
}

beforeEach(() => open());
afterEach(() => { document.body.innerHTML = ''; });

describe('configuração prescription', () => {
  it('padrão = 5 medicamentos e os kits de exemplo, dentro das regras', () => {
    expect(DEFAULT_SETTINGS.prescription).toEqual({ medications: EXAMPLE_MEDICATIONS, kits: EXAMPLE_KITS });
    expect(validateSetting('prescription', DEFAULT_SETTINGS.prescription)).toEqual([]);
  });

  it('set recusa lista fora das regras e não grava', async () => {
    const bad = { medications: [{ ...EXAMPLE_MEDICATIONS[0], dosage: '' }], kits: [] };
    await expect(settings.set({ prescription: bad })).rejects.toThrow(/Posologia/);
  });
});

describe('páginas', () => {
  it('a página principal tem a seção prescription com link para a página de Prescrição', () => {
    const section = MAIN.querySelector('[data-setting="prescription"]');
    expect(section.querySelector('a[href="prescription.html"]')).not.toBeNull();
  });

  it('prescription.html: português, sem script inline, só prescription.js', () => {
    expect(page.documentElement.lang).toBe('pt-BR');
    const scripts = [...page.querySelectorAll('script')];
    expect(scripts.map((s) => s.getAttribute('src'))).toEqual(['prescription.js']);
    expect(page.querySelector('[onclick], [onsubmit], [onchange]')).toBeNull();
    expect(page.querySelector('#status').getAttribute('aria-live')).toBe('polite');
  });
});

describe('ao abrir', () => {
  it('lista os medicamentos e os kits salvos (ou os exemplos)', () => {
    expect($$('[data-med-row]').map((r) => r.dataset.medRow)).toEqual(EXAMPLE_MEDICATIONS.map((m) => m.id));
    expect($$('[data-kit-row]').map((r) => r.dataset.kitRow)).toEqual(EXAMPLE_KITS.map((k) => k.id));
    const first = EXAMPLE_MEDICATIONS[0];
    expect(medRow(first.id).querySelector('[data-field="dosage"]').value).toBe(first.dosage);
    expect(medRow(first.id).textContent).toContain(first.name);
  });
});

describe('ajustar dose de um medicamento', () => {
  it('muda posologia e quantidade e salva', async () => {
    const id = EXAMPLE_MEDICATIONS[0].id;
    type(medRow(id).querySelector('[data-field="dosage"]'), 'aplicar 2 ampolas ev agora');
    type(medRow(id).querySelector('[data-field="quantity"]'), '2');
    click($('#save'));
    await vi.waitFor(async () => expect((await stored())?.medications[0]).toMatchObject({ dosage: 'APLICAR 2 AMPOLAS EV AGORA', quantity: 2 }));
    expect(status()).toMatch(/salv/i);
  });

  it('valor inválido: mostra o erro e não grava nada', async () => {
    type(medRow(EXAMPLE_MEDICATIONS[0].id).querySelector('[data-field="dosage"]'), '.');
    click($('#save'));
    await vi.waitFor(() => expect(status()).toMatch(/Corrija/));
    expect($('#errors').textContent).toMatch(/Posologia/);
    expect(await stored()).toBeUndefined();
  });
});

describe('adicionar e excluir medicamentos', () => {
  it('uso local: escolhe da lista da Farmácia Básica e grava o nome exato do SGHx', async () => {
    const form = $('#add-med');
    type(form.querySelector('[name="mode"]'), 'local');
    type(form.querySelector('[name="search"]'), 'metoclopramida10');
    expect([...form.querySelector('[name="code"]').options].map((o) => o.textContent)).toEqual(['METOCLOPRAMIDA10 MG']);
    type(form.querySelector('[name="code"]'), '3626');
    type(form.querySelector('[name="label"]'), 'Metoclopramida VO');
    type(form.querySelector('[name="route"]'), 'VO');
    type(form.querySelector('[name="quantity"]'), '1');
    type(form.querySelector('[name="dosage"]'), 'tomar 1 comprimido agora');
    click($('#add-med-button'));
    click($('#save'));
    await vi.waitFor(async () => expect((await stored())?.medications.at(-1)).toMatchObject({
      mode: 'local', code: 3626, name: 'METOCLOPRAMIDA10 MG', dosage: 'TOMAR 1 COMPRIMIDO AGORA',
    }));
  });

  it('domiciliar: nome livre em maiúsculas e sem código', async () => {
    const form = $('#add-med');
    type(form.querySelector('[name="mode"]'), 'home');
    type(form.querySelector('[name="homeName"]'), 'paracetamol 500 mg comprimido');
    type(form.querySelector('[name="label"]'), 'Paracetamol (casa)');
    type(form.querySelector('[name="route"]'), 'VO');
    type(form.querySelector('[name="quantity"]'), '12');
    type(form.querySelector('[name="dosage"]'), 'tomar 1 comprimido de 6/6 horas se dor');
    click($('#add-med-button'));
    const added = $$('[data-med-row]').at(-1);
    expect(added.textContent).toContain('PARACETAMOL 500 MG COMPRIMIDO');
    expect(added.dataset.medRow).toBe('paracetamol-casa');
  });

  it('adicionar com campo faltando mostra o erro e não adiciona', () => {
    const before = $$('[data-med-row]').length;
    type($('#add-med [name="mode"]'), 'home');
    click($('#add-med-button'));
    expect($$('[data-med-row]')).toHaveLength(before);
    expect($('#add-med-error').textContent).not.toBe('');
  });

  it('excluir o medicamento também o tira dos kits', async () => {
    const kit = EXAMPLE_KITS[0];
    const id = kit.items[0];
    click(medRow(id).querySelector('[data-action="remove-med"]'));
    expect(medRow(id)).toBeNull();
    expect(kitRow(kit.id).querySelector(`[data-kit-item="${id}"]`)).toBeNull();
  });
});

describe('kits', () => {
  it('cria um kit, marca itens, ordena e salva', async () => {
    click($('#add-kit'));
    const row = $$('[data-kit-row]').at(-1);
    type(row.querySelector('[data-field="label"]'), 'Novo kit');
    setChecked(row.querySelector(`[data-kit-item="${EXAMPLE_MEDICATIONS[1].id}"]`), true);
    click(row.querySelector('[data-action="up-kit"]'));
    click($('#save'));
    await vi.waitFor(async () => {
      const kits = (await stored())?.kits;
      expect(kits.at(-2)).toMatchObject({ label: 'Novo kit', items: [EXAMPLE_MEDICATIONS[1].id] });
    });
  });

  it('excluir kit', () => {
    const id = EXAMPLE_KITS[0].id;
    click(kitRow(id).querySelector('[data-action="remove-kit"]'));
    expect(kitRow(id)).toBeNull();
  });

  it('kit sem itens não salva', async () => {
    click($('#add-kit'));
    click($('#save'));
    await vi.waitFor(() => expect(status()).toMatch(/Corrija/));
    expect($('#errors').textContent).toMatch(/ao menos um/);
  });
});

describe('importar e exportar', () => {
  it('exportar escreve o JSON da lista atual', () => {
    click($('#export'));
    expect(JSON.parse($('#transfer').value)).toEqual({ medications: EXAMPLE_MEDICATIONS, kits: EXAMPLE_KITS });
  });

  it('importar JSON válido troca a lista na tela (salva só no Salvar)', async () => {
    $('#transfer').value = JSON.stringify({ medications: EXAMPLE_MEDICATIONS.slice(0, 1), kits: [] });
    click($('#import'));
    expect($$('[data-med-row]')).toHaveLength(1);
    expect(await stored()).toBeUndefined();
  });

  it('importar JSON inválido avisa e não mexe na lista', () => {
    $('#transfer').value = '{ isso não é json';
    click($('#import'));
    expect(status()).toMatch(/JSON/);
    $('#transfer').value = JSON.stringify({ medications: [{ id: 'x' }], kits: [] });
    click($('#import'));
    expect(status()).toMatch(/Importação recusada/);
    expect($$('[data-med-row]')).toHaveLength(EXAMPLE_MEDICATIONS.length);
  });
});

describe('restaurar e sincronizar', () => {
  it('restaurar exemplos pede confirmação e grava só a prescrição', async () => {
    await settings.set({ prescription: { medications: EXAMPLE_MEDICATIONS.slice(0, 1), kits: [] } });
    click($('#restore'));
    await vi.waitFor(async () => expect(await stored()).toEqual({ medications: EXAMPLE_MEDICATIONS, kits: EXAMPLE_KITS }));
    expect(confirm).toHaveBeenCalled();
  });

  it('mudança salva em outra aba atualiza a tela', async () => {
    await settings.set({ prescription: { medications: EXAMPLE_MEDICATIONS.slice(0, 2), kits: [] } });
    await vi.waitFor(() => expect($$('[data-med-row]')).toHaveLength(2));
  });

  it('mudança em outra configuração (ex.: fila) não apaga a edição ainda não salva', async () => {
    const id = EXAMPLE_MEDICATIONS[0].id;
    type(medRow(id).querySelector('[data-field="dosage"]'), 'EDITADO');
    await settings.set({ autoLogin: { enabled: false, mode: 'cloud', user: '', password: '' } });
    await new Promise((r) => setTimeout(r, 0));
    expect(medRow(id).querySelector('[data-field="dosage"]').value).toBe('EDITADO');
  });

  it('lista salva que ficou inválida: avisa que a tela mostra os exemplos', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await open({ settings: { prescription: { medications: [{ id: 'x' }], kits: [] } } });
    expect(status()).toMatch(/inválida/);
  });

  it('falha ao ler as configurações trava o Salvar', async () => {
    document.body.innerHTML = page.body.innerHTML;
    const broken = { load: vi.fn(async () => { throw new Error('storage fora'); }), subscribe: vi.fn() };
    await initPrescriptionPage({ settings: broken, root: document, confirm });
    expect($('#save').disabled).toBe(true);
    expect(status()).toMatch(/storage fora/);
  });
});
