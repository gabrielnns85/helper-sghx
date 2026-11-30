// Linhas da página de Prescrição das opções (#26): um medicamento (dose editável) ou um kit (itens
// marcáveis). Só montam DOM a partir do rascunho; tudo por textContent/value, sem HTML.
import { ROUTES } from '../core/prescription/routes.js';

const MODE_LABEL = Object.freeze({ local: 'Uso local', home: 'Domiciliar' });

/** Fábrica de elementos do documento `doc`. */
export function elementMaker(doc) {
  return (tag, attrs = {}, text = '') => {
    const node = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (text) node.textContent = text;
    return node;
  };
}

/** Opções do select de via (EV, IM, VO, SC). */
export const routeOptions = (make) => Object.keys(ROUTES).map((r) => make('option', { value: r }, r));

const actionButton = (make, action, text) => make('button', { type: 'button', class: 'secondary small', 'data-action': action }, text);

function input(make, attrs, value) {
  const node = make(attrs.rows ? 'textarea' : 'input', attrs);
  node.value = value;
  return node;
}

/** Linha de um medicamento: destino e nome exato (só leitura), rótulo, via, quantidade e posologia. */
export function medicationRow(make, med) {
  const row = make('fieldset', { 'data-med-row': med.id, class: 'item' });
  const route = make('select', { 'data-field': 'route', 'aria-label': 'Via' });
  route.append(...routeOptions(make));
  route.value = med.route;
  row.append(
    make('legend', {}, `${MODE_LABEL[med.mode]} · ${med.name}`),
    input(make, { type: 'text', maxlength: '40', 'data-field': 'label', 'aria-label': 'Rótulo no painel' }, med.label),
    route,
    input(make, { type: 'number', min: '1', max: '99999', step: '1', 'data-field': 'quantity', 'aria-label': 'Quantidade' }, String(med.quantity)),
    input(make, { rows: '2', maxlength: '1024', 'data-field': 'dosage', 'aria-label': 'Posologia' }, med.dosage),
    actionButton(make, 'up-med', '↑'), actionButton(make, 'down-med', '↓'), actionButton(make, 'remove-med', 'Excluir'),
  );
  return row;
}

/** Linha de um kit: nome e uma caixa por medicamento da lista. */
export function kitRow(make, kit, medications) {
  const row = make('fieldset', { 'data-kit-row': kit.id, class: 'item' });
  const items = medications.map((med) => {
    const item = make('label', { class: 'toggle' });
    const box = make('input', { type: 'checkbox', 'data-kit-item': med.id });
    box.checked = kit.items.includes(med.id);
    item.append(box, ` ${med.label}`);
    return item;
  });
  row.append(
    make('legend', {}, kit.label || 'Novo kit'),
    input(make, { type: 'text', maxlength: '40', 'data-field': 'label', 'aria-label': 'Nome do kit', placeholder: 'Nome do kit' }, kit.label),
    ...items,
    actionButton(make, 'up-kit', '↑'), actionButton(make, 'down-kit', '↓'), actionButton(make, 'remove-kit', 'Excluir kit'),
  );
  return row;
}
