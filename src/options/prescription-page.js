// Controlador da página de Prescrição das opções (#26): edita num rascunho a lista de medicamentos
// (dose de cada um) e os kits, e só grava no Salvar. Recebe `settings`, `root` e `confirm` para ser
// testado no jsdom. Tudo por textContent/value, sem HTML.
import { findBasicItem } from '../core/prescription/pharmacy.js';
import { ROUTES } from '../core/prescription/routes.js';
import { validatePrescription } from '../core/prescription/model.js';
import { DEFAULT_SETTINGS } from '../core/storage/defaults.js';
import {
  describeError, draftToPrescription, moveItem, normalizeMedication, parseImport, removeMedication, searchPharmacy, uniqueId,
} from './prescription-form.js';

const SETTING_KEY = 'prescription';
const MODE_LABEL = Object.freeze({ local: 'Uso local', home: 'Domiciliar' });
const MESSAGES = Object.freeze({
  saved: 'Lista salva. Já vale nas abas abertas do SGHx.',
  invalid: 'Corrija os itens listados. Nada foi salvo.',
  imported: 'Importado. Confira e clique em Salvar.',
  exported: 'Lista copiada para o campo abaixo.',
  restored: 'Lista de exemplo restaurada.',
  confirmRestore: 'Trocar a sua lista de medicamentos e kits pela lista de exemplo?',
  loadFailed: 'Recarregue a página antes de mudar algo, para não apagar o que já está salvo.',
});

/** Rascunho a partir da configuração: cópias simples, editáveis. */
const toDraft = ({ medications, kits }) => ({
  medications: medications.map((m) => ({ ...m })),
  kits: kits.map((k) => ({ ...k, items: [...k.items] })),
});

/**
 * @param {{ settings: { load: Function, set: Function, subscribe: Function }, root?: Document,
 *   confirm?: (message: string) => boolean }} opts
 */
export async function initPrescriptionPage({ settings, root = document, confirm = (m) => root.defaultView.confirm(m) }) {
  const $ = (selector) => root.querySelector(selector);
  const make = (tag, attrs = {}, text = '') => {
    const node = root.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (text) node.textContent = text;
    return node;
  };
  let draft = toDraft(DEFAULT_SETTINGS.prescription);

  const showStatus = (kind, text) => { $('#status').dataset.kind = kind; $('#status').textContent = text; };
  const showErrors = (texts) => $('#errors').replaceChildren(...texts.map((t) => make('li', {}, t)));

  const routeSelect = (value, attrs) => {
    const select = make('select', attrs);
    select.append(...Object.keys(ROUTES).map((r) => make('option', { value: r }, r)));
    select.value = value;
    return select;
  };
  const button = (action, text) => make('button', { type: 'button', class: 'secondary small', 'data-action': action }, text);

  function medicationRow(med) {
    const row = make('fieldset', { 'data-med-row': med.id, class: 'item' });
    const quantity = make('input', { type: 'number', min: '1', max: '99999', step: '1', 'data-field': 'quantity', 'aria-label': 'Quantidade' });
    quantity.value = String(med.quantity);
    const label = make('input', { type: 'text', maxlength: '40', 'data-field': 'label', 'aria-label': 'Rótulo no painel' });
    label.value = med.label;
    const dosage = make('textarea', { rows: '2', maxlength: '1024', 'data-field': 'dosage', 'aria-label': 'Posologia' });
    dosage.value = med.dosage;
    row.append(
      make('legend', {}, `${MODE_LABEL[med.mode]} · ${med.name}`),
      label, routeSelect(med.route, { 'data-field': 'route', 'aria-label': 'Via' }), quantity, dosage,
      button('up-med', '↑'), button('down-med', '↓'), button('remove-med', 'Excluir'),
    );
    return row;
  }

  function kitRow(kit) {
    const row = make('fieldset', { 'data-kit-row': kit.id, class: 'item' });
    const label = make('input', { type: 'text', maxlength: '40', 'data-field': 'label', 'aria-label': 'Nome do kit', placeholder: 'Nome do kit' });
    label.value = kit.label;
    const items = draft.medications.map((med) => {
      const item = make('label', { class: 'toggle' });
      const box = make('input', { type: 'checkbox', 'data-kit-item': med.id });
      box.checked = kit.items.includes(med.id);
      item.append(box, ` ${med.label}`);
      return item;
    });
    row.append(make('legend', {}, kit.label || 'Novo kit'), label, ...items,
      button('up-kit', '↑'), button('down-kit', '↓'), button('remove-kit', 'Excluir kit'));
    return row;
  }

  function render() {
    $('#medications').replaceChildren(...draft.medications.map(medicationRow));
    $('#kits').replaceChildren(...draft.kits.map(kitRow));
  }

  const setDraft = (next) => { draft = next; render(); };
  const indexOf = (list, id) => list.findIndex((x) => x.id === id);
  const updateMed = (id, patch) => { draft = { ...draft, medications: draft.medications.map((m) => (m.id === id ? { ...m, ...patch } : m)) }; };
  const updateKit = (id, patch) => { draft = { ...draft, kits: draft.kits.map((k) => (k.id === id ? { ...k, ...patch } : k)) }; };

  // Edição nas linhas: atualiza o rascunho sem redesenhar (não perde o foco do campo).
  $('#medications').addEventListener('input', (ev) => {
    const row = ev.target.closest('[data-med-row]');
    if (row && ev.target.dataset.field) updateMed(row.dataset.medRow, { [ev.target.dataset.field]: ev.target.value });
  });
  $('#kits').addEventListener('input', (ev) => {
    const row = ev.target.closest('[data-kit-row]');
    if (row && ev.target.dataset.field === 'label') updateKit(row.dataset.kitRow, { label: ev.target.value });
  });
  $('#kits').addEventListener('change', (ev) => {
    const row = ev.target.closest('[data-kit-row]');
    const medId = ev.target.dataset.kitItem;
    if (!row || !medId) return;
    const kit = draft.kits.find((k) => k.id === row.dataset.kitRow);
    const items = ev.target.checked ? [...kit.items.filter((i) => i !== medId), medId] : kit.items.filter((i) => i !== medId);
    updateKit(kit.id, { items: draft.medications.map((m) => m.id).filter((id) => items.includes(id)) });
  });

  const ACTIONS = {
    'up-med': (id) => setDraft({ ...draft, medications: moveItem(draft.medications, indexOf(draft.medications, id), -1) }),
    'down-med': (id) => setDraft({ ...draft, medications: moveItem(draft.medications, indexOf(draft.medications, id), 1) }),
    'remove-med': (id) => setDraft(removeMedication(draft, id)),
    'up-kit': (id) => setDraft({ ...draft, kits: moveItem(draft.kits, indexOf(draft.kits, id), -1) }),
    'down-kit': (id) => setDraft({ ...draft, kits: moveItem(draft.kits, indexOf(draft.kits, id), 1) }),
    'remove-kit': (id) => setDraft({ ...draft, kits: draft.kits.filter((k) => k.id !== id) }),
  };
  const onAction = (ev) => {
    const target = ev.target.closest('[data-action]');
    const row = target?.closest('[data-med-row], [data-kit-row]');
    if (row) ACTIONS[target.dataset.action]?.(row.dataset.medRow ?? row.dataset.kitRow);
  };
  $('#medications').addEventListener('click', onAction);
  $('#kits').addEventListener('click', onAction);

  bindAddForm();

  $('#add-kit').addEventListener('click', () => {
    const id = uniqueId('kit', new Set(draft.kits.map((k) => k.id)), 'kit');
    setDraft({ ...draft, kits: [...draft.kits, { id, label: '', items: [] }] });
  });

  async function save() {
    const prescription = draftToPrescription(draft);
    const errors = validatePrescription(prescription);
    showErrors(errors.map((e) => describeError(e, prescription)));
    if (errors.length) { showStatus('error', MESSAGES.invalid); return; }
    try {
      await settings.set({ [SETTING_KEY]: prescription });
      showStatus('ok', MESSAGES.saved);
    } catch (err) {
      showStatus('error', err.message);
    }
  }

  async function restore() {
    if (!confirm(MESSAGES.confirmRestore)) return;
    try {
      await settings.set({ [SETTING_KEY]: DEFAULT_SETTINGS.prescription });
      showErrors([]);
      setDraft(toDraft(DEFAULT_SETTINGS.prescription));
      showStatus('ok', MESSAGES.restored);
    } catch (err) {
      showStatus('error', err.message);
    }
  }

  $('#save').addEventListener('click', () => save());
  $('#restore').addEventListener('click', () => restore());
  $('#export').addEventListener('click', () => {
    $('#transfer').value = JSON.stringify(draftToPrescription(draft), null, 2);
    showStatus('ok', MESSAGES.exported);
  });
  $('#import').addEventListener('click', () => {
    const parsed = parseImport($('#transfer').value);
    if (parsed.error) { showStatus('error', parsed.error); return; }
    setDraft(toDraft(parsed.value));
    showStatus('ok', MESSAGES.imported);
  });

  /** Formulário "Adicionar medicamento": uso local escolhe da lista do SGHx; domiciliar, nome livre. */
  function bindAddForm() {
    const form = $('#add-med');
    const field = (name) => form.querySelector(`[name="${name}"]`);
    field('route').append(...Object.keys(ROUTES).map((r) => make('option', { value: r }, r)));

    const fillCodes = () => field('code').replaceChildren(
      ...searchPharmacy(field('search').value).map((item) => make('option', { value: String(item.code) }, item.name)),
    );
    const syncMode = () => {
      for (const part of form.querySelectorAll('[data-mode]')) part.hidden = part.dataset.mode !== field('mode').value;
    };
    field('search').addEventListener('input', fillCodes);
    field('mode').addEventListener('change', syncMode);
    fillCodes();
    syncMode();

    $('#add-med-button').addEventListener('click', () => {
      const mode = field('mode').value;
      const code = Number(field('code').value);
      const chosen = mode === 'local' ? findBasicItem(code) : null;
      const med = normalizeMedication({
        id: uniqueId(field('label').value, new Set(draft.medications.map((m) => m.id))),
        label: field('label').value, mode, code: chosen?.code ?? 0, name: mode === 'local' ? chosen?.name ?? '' : field('homeName').value,
        route: field('route').value, quantity: field('quantity').value, dosage: field('dosage').value,
      });
      const candidate = { medications: [...draftToPrescription(draft).medications, med], kits: [] };
      const errors = validatePrescription(candidate).filter((e) => e.path.startsWith(`prescription.medications.${draft.medications.length}`));
      $('#add-med-error').textContent = errors.map((e) => e.message).join('; ');
      if (errors.length) return;
      setDraft({ ...draft, medications: [...draft.medications, med] });
      for (const name of ['label', 'homeName', 'quantity', 'dosage', 'search']) field(name).value = '';
      fillCodes();
    });
  }

  try {
    setDraft(toDraft((await settings.load())[SETTING_KEY]));
  } catch (err) {
    for (const id of ['#save', '#restore', '#import']) $(id).disabled = true;
    showStatus('error', `${err.message}. ${MESSAGES.loadFailed}`);
    return;
  }
  // Mudança salva em outra aba: atualiza a tela para não salvar por cima com valores velhos.
  settings.subscribe((all) => setDraft(toDraft(all[SETTING_KEY])));
}
