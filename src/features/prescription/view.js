// Seção "Prescrição" do painel: kits (armam), busca, medicamentos por destino com a posologia que vai
// entrar, Lançar/Limpar, andamento por item e resultado. Só nomes de medicamento e textos fixos (nada do
// paciente). Tudo por textContent, sem HTML.
import { normalizeText } from '../../core/dom/index.js';
import { isArmed } from './selection.js';

const HINT = 'Clique para armar; depois lance tudo de uma vez. A extensão só preenche: confira e salve no SGHx.';
const EMPTY = 'Nenhum medicamento na lista. Monte a sua em Configurações › Prescrição.';
const INVALID = 'A sua lista salva ficou inválida e foi ignorada. Corrija em Configurações › Prescrição.';
const GROUPS = Object.freeze([
  Object.freeze({ mode: 'local', title: 'Uso local (Farmácia Básica)' }),
  Object.freeze({ mode: 'home', title: 'Domiciliar (receita para casa)' }),
]);
const MARK = Object.freeze({ pending: '·', running: '…', ok: '✓', skipped: '•', error: '✗' });

const launchText = (count) => (count === 1 ? 'Lançar 1 item' : `Lançar ${count} itens`);

function statusText(r) {
  const head = `${MARK[r.status]} ${r.label}`;
  if (r.status === 'skipped') return `${head}: já estava na Prescrição`;
  if (r.status === 'error') return `${head}: ${r.message}`;
  if (r.status === 'pending') return `${head}: não lançado`;
  return r.note ? `${head} (${r.note})` : head;
}

const matches = (med, query) => !query || normalizeText(`${med.label} ${med.name}`).includes(query);

/**
 * @param {Element} el contêiner da seção
 * @param {{ onToggle: (id: string) => void, onKit: (id: string) => void, onLaunch: () => void, onClear: () => void }} handlers
 * @returns {(state: { medications: ReadonlyArray<object>, kits: ReadonlyArray<object>, selection: ReadonlyArray<string>,
 *   invalidList: boolean, running: boolean, results: ReadonlyArray<object>, result: string }) => void} pinta o estado
 */
export function mountView(el, { onToggle, onKit, onLaunch, onClear }) {
  const doc = el.ownerDocument;
  const make = (tag, attrs = {}, text = '') => {
    const node = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (text) node.textContent = text;
    return node;
  };

  const kits = make('div', { 'data-role': 'kits' });
  const search = make('input', { type: 'search', 'data-role': 'search', placeholder: 'Buscar medicamento', 'aria-label': 'Buscar medicamento' });
  const list = make('div', { 'data-role': 'medications' });
  const launch = make('button', { type: 'button', 'data-role': 'launch' });
  const clear = make('button', { type: 'button', 'data-role': 'clear' }, 'Limpar');
  const status = make('ol', { 'data-role': 'status' });
  const result = make('div', { 'data-role': 'result', role: 'status' });
  const actions = make('div', { 'data-role': 'actions' });
  actions.append(launch, clear);
  el.append(make('div', { 'data-role': 'hint' }, HINT), kits, search, list, actions, status, result);

  kits.addEventListener('click', (ev) => { const b = ev.target.closest('button[data-kit]'); if (b) onKit(b.dataset.kit); });
  list.addEventListener('change', (ev) => { const i = ev.target.closest('input[data-med]'); if (i) onToggle(i.dataset.med); });
  launch.addEventListener('click', () => onLaunch());
  clear.addEventListener('click', () => onClear());

  const applySearch = () => {
    const query = normalizeText(search.value);
    for (const label of list.querySelectorAll('label[data-med-item]')) label.hidden = !matches(label.med, query);
  };
  search.addEventListener('input', applySearch);

  function medItem(med, state) {
    const label = make('label', { 'data-med-item': med.id });
    label.med = med;
    const box = make('input', { type: 'checkbox', 'data-med': med.id });
    box.checked = isArmed(state.selection, med.id);
    box.disabled = state.running;
    label.append(box, make('span', { 'data-role': 'label' }, ` ${med.label}`),
      make('small', { 'data-role': 'dosage' }, ` ${med.quantity} · ${med.dosage}`));
    return label;
  }

  function paintList(state) {
    if (!state.medications.length) {
      list.replaceChildren(make('p', { 'data-role': 'empty' }, state.invalidList ? INVALID : EMPTY));
      return;
    }
    list.replaceChildren(...GROUPS.map(({ mode, title }) => {
      const meds = state.medications.filter((m) => m.mode === mode);
      if (!meds.length) return null;
      const group = make('fieldset', { 'data-group': mode });
      group.append(make('legend', {}, title), ...meds.map((m) => medItem(m, state)));
      return group;
    }).filter(Boolean));
    applySearch();
  }

  return function paint(state) {
    kits.replaceChildren(...state.kits.map((k) => {
      const button = make('button', { type: 'button', 'data-kit': k.id, title: 'Arma os itens do kit' }, k.label);
      button.disabled = state.running;
      return button;
    }));
    paintList(state);
    launch.textContent = launchText(state.selection.length);
    launch.disabled = state.running || state.selection.length === 0;
    clear.disabled = state.running || state.selection.length === 0;
    status.replaceChildren(...state.results.map((r) => make('li', { 'data-state': r.status }, statusText(r))));
    result.textContent = state.result;
  };
}
