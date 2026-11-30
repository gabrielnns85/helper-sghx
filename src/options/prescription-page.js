// Controlador da página de Prescrição das opções (#26): edita num rascunho a lista de medicamentos
// (dose de cada um) e os kits, e só grava no Salvar. Recebe `settings`, `root` e `confirm` para ser
// testado no jsdom. Linhas em prescription-rows.js, formulário de inclusão em prescription-add.js.
import { validatePrescription } from '../core/prescription/model.js';
import { DEFAULT_SETTINGS } from '../core/storage/defaults.js';
import { bindAddForm } from './prescription-add.js';
import { describeError, draftToPrescription, moveItem, parseImport, removeMedication, uniqueId } from './prescription-form.js';
import { elementMaker, kitRow, medicationRow } from './prescription-rows.js';

const SETTING_KEY = 'prescription';
const MESSAGES = Object.freeze({
  saved: 'Lista salva. Já vale nas abas abertas do SGHx.',
  invalid: 'Corrija os itens listados. Nada foi salvo.',
  imported: 'Importado. Confira e clique em Salvar.',
  exported: 'Lista copiada para o campo abaixo.',
  restored: 'Lista de exemplo restaurada.',
  confirmRestore: 'Trocar a sua lista de medicamentos e kits pela lista de exemplo?',
  savedInvalid: 'A sua lista salva ficou inválida (ex.: um medicamento mudou no SGHx) e foi ignorada: a tela mostra a '
    + 'lista de exemplo. Monte a sua de novo (ou importe uma cópia) e salve.',
  loadFailed: 'Recarregue a página antes de mudar algo, para não apagar o que já está salvo.',
});

/** Rascunho a partir da configuração: cópias simples, editáveis. */
const toDraft = ({ medications, kits }) => ({
  medications: medications.map((m) => ({ ...m })),
  kits: kits.map((k) => ({ ...k, items: [...k.items] })),
});

const indexOf = (list, id) => list.findIndex((x) => x.id === id);

/** Operações sobre o rascunho (sempre devolvem um rascunho novo). */
const DRAFT_ACTIONS = Object.freeze({
  'up-med': (d, id) => ({ ...d, medications: moveItem(d.medications, indexOf(d.medications, id), -1) }),
  'down-med': (d, id) => ({ ...d, medications: moveItem(d.medications, indexOf(d.medications, id), 1) }),
  'remove-med': (d, id) => removeMedication(d, id),
  'up-kit': (d, id) => ({ ...d, kits: moveItem(d.kits, indexOf(d.kits, id), -1) }),
  'down-kit': (d, id) => ({ ...d, kits: moveItem(d.kits, indexOf(d.kits, id), 1) }),
  'remove-kit': (d, id) => ({ ...d, kits: d.kits.filter((k) => k.id !== id) }),
});

const withMedication = (d, id, patch) => ({ ...d, medications: d.medications.map((m) => (m.id === id ? { ...m, ...patch } : m)) });
const withKit = (d, id, patch) => ({ ...d, kits: d.kits.map((k) => (k.id === id ? { ...k, ...patch } : k)) });

/** Marca/desmarca o medicamento no kit, mantendo a ordem da lista. */
function toggleKitItem(d, kitId, medId, checked) {
  const kit = d.kits.find((k) => k.id === kitId);
  const items = new Set(kit.items.filter((i) => i !== medId));
  if (checked) items.add(medId);
  return withKit(d, kitId, { items: d.medications.map((m) => m.id).filter((id) => items.has(id)) });
}

/**
 * @param {{ settings: { load: Function, set: Function, subscribe: Function, ignoredKeys?: Function },
 *   root?: Document, confirm?: (message: string) => boolean }} opts
 */
export async function initPrescriptionPage({ settings, root = document, confirm = (m) => root.defaultView.confirm(m) }) {
  const $ = (selector) => root.querySelector(selector);
  const make = elementMaker(root);
  const page = { draft: toDraft(DEFAULT_SETTINGS.prescription), known: '' };

  const showStatus = (kind, text) => { $('#status').dataset.kind = kind; $('#status').textContent = text; };
  const showErrors = (texts) => $('#errors').replaceChildren(...texts.map((t) => make('li', {}, t)));
  const render = () => {
    $('#medications').replaceChildren(...page.draft.medications.map((m) => medicationRow(make, m)));
    $('#kits').replaceChildren(...page.draft.kits.map((k) => kitRow(make, k, page.draft.medications)));
  };
  const setDraft = (next) => { page.draft = next; render(); };
  /** Lista vinda da configuração: guarda o valor para só redesenhar quando ela mudar de fato. */
  const loadDraft = (prescription) => { page.known = JSON.stringify(prescription); setDraft(toDraft(prescription)); };

  bindRows({ $, page, setDraft });
  bindAddForm({
    form: $('#add-med'), button: $('#add-med-button'), error: $('#add-med-error'), make,
    getDraft: () => page.draft, onAdd: (med) => setDraft({ ...page.draft, medications: [...page.draft.medications, med] }),
  });
  $('#add-kit').addEventListener('click', () => {
    const id = uniqueId('kit', new Set(page.draft.kits.map((k) => k.id)), 'kit');
    setDraft({ ...page.draft, kits: [...page.draft.kits, { id, label: '', items: [] }] });
  });
  bindToolbar({ $, page, settings, confirm, setDraft, loadDraft, showStatus, showErrors });

  try {
    loadDraft((await settings.load())[SETTING_KEY]);
    if ((await settings.ignoredKeys?.() ?? []).includes(SETTING_KEY)) showStatus('error', MESSAGES.savedInvalid);
  } catch (err) {
    for (const id of ['#save', '#restore', '#import']) $(id).disabled = true;
    showStatus('error', `${err.message}. ${MESSAGES.loadFailed}`);
    return;
  }
  // Prescrição mudada em outra aba: atualiza a tela. Mudança em outra configuração não mexe no rascunho.
  settings.subscribe((all) => { if (JSON.stringify(all[SETTING_KEY]) !== page.known) loadDraft(all[SETTING_KEY]); });
}

/** Edição nas linhas (sem redesenhar, para não perder o foco) e botões de ordem/exclusão. */
function bindRows({ $, page, setDraft }) {
  $('#medications').addEventListener('input', (ev) => {
    const row = ev.target.closest('[data-med-row]');
    const name = ev.target.dataset.field;
    if (row && name) page.draft = withMedication(page.draft, row.dataset.medRow, { [name]: ev.target.value });
  });
  $('#kits').addEventListener('input', (ev) => {
    const row = ev.target.closest('[data-kit-row]');
    if (row && ev.target.dataset.field === 'label') page.draft = withKit(page.draft, row.dataset.kitRow, { label: ev.target.value });
  });
  $('#kits').addEventListener('change', (ev) => {
    const row = ev.target.closest('[data-kit-row]');
    const medId = ev.target.dataset.kitItem;
    if (row && medId) page.draft = toggleKitItem(page.draft, row.dataset.kitRow, medId, ev.target.checked);
  });
  const onAction = (ev) => {
    const target = ev.target.closest('[data-action]');
    const row = target?.closest('[data-med-row], [data-kit-row]');
    const action = row && DRAFT_ACTIONS[target.dataset.action];
    if (action) setDraft(action(page.draft, row.dataset.medRow ?? row.dataset.kitRow));
  };
  $('#medications').addEventListener('click', onAction);
  $('#kits').addEventListener('click', onAction);
}

/** Salvar, Restaurar exemplos, Exportar e Importar. */
function bindToolbar({ $, page, settings, confirm, setDraft, loadDraft, showStatus, showErrors }) {
  async function save() {
    const prescription = draftToPrescription(page.draft);
    const errors = validatePrescription(prescription);
    showErrors(errors.map((e) => describeError(e, prescription)));
    if (errors.length) { showStatus('error', MESSAGES.invalid); return; }
    try {
      await settings.set({ [SETTING_KEY]: prescription });
      page.known = JSON.stringify(prescription);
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
      loadDraft(DEFAULT_SETTINGS.prescription);
      showStatus('ok', MESSAGES.restored);
    } catch (err) {
      showStatus('error', err.message);
    }
  }

  $('#save').addEventListener('click', () => save());
  $('#restore').addEventListener('click', () => restore());
  $('#export').addEventListener('click', () => {
    $('#transfer').value = JSON.stringify(draftToPrescription(page.draft), null, 2);
    showStatus('ok', MESSAGES.exported);
  });
  $('#import').addEventListener('click', () => {
    const parsed = parseImport($('#transfer').value);
    if (parsed.error) { showStatus('error', parsed.error); return; }
    setDraft(toDraft(parsed.value));
    showStatus('ok', MESSAGES.imported);
  });
}
