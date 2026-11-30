// Formulário "Adicionar medicamento" da página de Prescrição (#26). Uso local: o médico ESCOLHE da lista
// da Farmácia Básica lida do SGHx (nome exato, nunca digitado). Domiciliar: nome livre em maiúsculas.
import { findBasicItem } from '../core/prescription/pharmacy.js';
import { validatePrescription } from '../core/prescription/model.js';
import { draftToPrescription, normalizeMedication, searchPharmacy, uniqueId } from './prescription-form.js';
import { routeOptions } from './prescription-rows.js';

const CLEARED_FIELDS = Object.freeze(['label', 'homeName', 'quantity', 'dosage', 'search']);

/** Medicamento novo a partir dos campos do formulário. */
function readMedication(field, takenIds) {
  const mode = field('mode').value;
  const chosen = mode === 'local' ? findBasicItem(Number(field('code').value)) : null;
  return normalizeMedication({
    id: uniqueId(field('label').value, takenIds),
    label: field('label').value,
    mode,
    code: chosen?.code ?? 0,
    name: mode === 'local' ? chosen?.name ?? '' : field('homeName').value,
    route: field('route').value,
    quantity: field('quantity').value,
    dosage: field('dosage').value,
  });
}

/**
 * Liga o formulário. `getDraft()` dá o rascunho atual; `onAdd(med)` recebe o medicamento já validado.
 * @param {{ form: Element, button: Element, error: Element, make: Function,
 *   getDraft: () => { medications: object[], kits: object[] }, onAdd: (med: object) => void }} opts
 */
export function bindAddForm({ form, button, error, make, getDraft, onAdd }) {
  const field = (name) => form.querySelector(`[name="${name}"]`);
  field('route').append(...routeOptions(make));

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

  button.addEventListener('click', () => {
    const draft = getDraft();
    const med = readMedication(field, new Set(draft.medications.map((m) => m.id)));
    const index = draft.medications.length;
    const candidate = { medications: [...draftToPrescription(draft).medications, med], kits: [] };
    const errors = validatePrescription(candidate)
      .filter((e) => e.path === `prescription.medications.${index}` || e.path.startsWith(`prescription.medications.${index}.`));
    error.textContent = errors.map((e) => e.message).join('; ');
    if (errors.length) return;
    onAdd(med);
    for (const name of CLEARED_FIELDS) field(name).value = '';
    fillCodes();
  });
}
