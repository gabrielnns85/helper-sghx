// Seção "Administração de medicação" do painel: um botão por caso de teste, o andamento e o resultado.
// Só textos fixos e nomes de medicamento (nada do paciente). Tudo por textContent, sem HTML.

const HINT = 'Casos de teste (texto fixo). A extensão só preenche: confira e salve no SGHx.';
const STEP_MARK = Object.freeze({ running: '…', ok: '✓', warn: '!', error: '✗', info: '•' });

/**
 * @param {Element} el contêiner da seção
 * @param {{ cases: { id: string, label: string }[], onRun: (id: string) => void }} opts
 * @returns {(view: { running: boolean, steps: { text: string, state: string }[], result: string }) => void} pinta o estado
 */
export function mountView(el, { cases, onRun }) {
  const doc = el.ownerDocument;
  const make = (tag, attrs = {}, text = '') => {
    const node = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (text) node.textContent = text;
    return node;
  };

  const hint = make('div', { 'data-role': 'hint' }, HINT);
  const buttons = make('div', { 'data-role': 'cases' });
  for (const c of cases) {
    const button = make('button', { type: 'button', 'data-case': c.id }, c.label);
    button.addEventListener('click', () => onRun(c.id));
    buttons.append(button);
  }
  const status = make('ol', { 'data-role': 'status' });
  const result = make('div', { 'data-role': 'result' });
  el.append(hint, buttons, status, result);

  return function paint(view) {
    for (const button of buttons.querySelectorAll('button')) button.disabled = view.running;
    status.replaceChildren(...view.steps.map((s) => make('li', { 'data-state': s.state }, `${STEP_MARK[s.state] ?? ''} ${s.text}`)));
    result.textContent = view.result;
  };
}
