// Prescrição com várias medicações (#24–#27). No painel, o médico arma medicamentos (um a um ou por kit)
// e lança tudo de uma vez na Prescrição de Medicamentos: uso local na Farmácia Básica com Uso Local,
// domiciliar na aba externo. A lista e os kits vêm da configuração `prescription` (página Prescrição das
// opções) e mudam sem recarregar. Só preenche: o médico confere e salva. Ver docs/prescription.md.
import { SCREEN } from '../../core/screen/index.js';
import { DEFAULT_SETTINGS } from '../../core/storage/defaults.js';
import { launchPrescription } from './launch.js';
import { EMPTY_SELECTION, armKit, armedItems, clearSelection, toggleArmed } from './selection.js';
import { mountView } from './view.js';

const FEATURE_ID = 'prescription';
const TITLE = 'Prescrição';
const SCREENS = Object.freeze([SCREEN.CONSULTA, SCREEN.LEITO_OBSERVACAO, SCREEN.PRESCRICAO]);
const SETTING_KEY = 'prescription';
const DONE = new Set(['ok', 'skipped']);

const RESULT = Object.freeze({
  running: 'Preenchendo a Prescrição…',
  filled: (skipped) => `Preenchido${skipped ? ` (${skipped} já estava${skipped > 1 ? 'm' : ''} na Prescrição)` : ''}. `
    + 'Confira e salve a Prescrição.',
  invalidList: 'A sua lista salva de prescrição ficou inválida (ex.: um medicamento mudou no SGHx) e foi ignorada. '
    + 'Corrija em Configurações › Prescrição.',
  notOpened: (error) => `Não abriu a Prescrição: ${error} Nada foi preenchido.`,
  stopped: (label) => `Parou em "${label}". Nada foi salvo. O que já entrou ficou preenchido na Prescrição `
    + '(pode haver linha incompleta): não salve sem conferir; complete, exclua ou saia sem salvar.',
});

/**
 * @param {{ root?: Document, timeout?: number }} [opts]
 */
export function createPrescriptionFeature({ root = document, timeout } = {}) {
  let ctx;
  let state = Object.freeze({
    medications: DEFAULT_SETTINGS.prescription.medications,
    kits: DEFAULT_SETTINGS.prescription.kits,
    selection: EMPTY_SELECTION,
    invalidList: false,
    running: false,
    results: Object.freeze([]),
    result: '',
  });
  const painters = new Set();

  const setState = (patch) => {
    state = Object.freeze({ ...state, ...patch });
    for (const paint of [...painters]) paint(state);
  };

  /** Lista nova (configuração): desarma o que saiu dela. */
  function applySetting({ medications, kits }, invalidList = false) {
    const ids = new Set(medications.map((m) => m.id));
    setState({ medications, kits, invalidList, selection: Object.freeze(state.selection.filter((id) => ids.has(id))) });
  }

  /**
   * Lista salva que não passou nas regras vira a de exemplo nas configurações: aqui ela some (nunca oferecer
   * doses de exemplo no lugar das do médico sem ele saber) e o médico é avisado.
   */
  async function applyFromSettings(prescription) {
    const ignored = await ctx.settings.ignoredKeys?.() ?? [];
    if (!ignored.includes(SETTING_KEY)) { applySetting(prescription); return; }
    applySetting({ medications: [], kits: [] }, true);
    ctx.ui.notify({ level: 'error', text: `${TITLE}: ${RESULT.invalidList}` });
  }

  const select = (next) => { if (!state.running) setState({ selection: next }); };

  function summary({ results, stopped, error }) {
    if (!stopped) return RESULT.filled(results.filter((r) => r.status === 'skipped').length);
    const failed = results.find((r) => r.status === 'error');
    return failed ? RESULT.stopped(failed.label) : RESULT.notOpened(error);
  }

  /** Lança o que está armado. Ignora pedidos enquanto outro lançamento está em andamento. */
  async function launch() {
    const items = armedItems(state.selection, state.medications);
    if (state.running || !items.length) return;
    setState({ running: true, results: Object.freeze([]), result: RESULT.running });
    let outcome;
    try {
      outcome = await launchPrescription(items, {
        bridge: ctx.bridge, root, timeout, onProgress: (results) => setState({ results }),
      });
    } catch (err) {
      outcome = { results: state.results, stopped: true, error: err?.message ?? String(err) };
    }
    const done = new Set(outcome.results.filter((r) => DONE.has(r.status)).map((r) => r.id));
    const text = summary(outcome);
    if (outcome.stopped) ctx.ui.notify({ level: 'error', text: `${TITLE}: ${text}` });
    setState({
      running: false,
      results: outcome.results,
      result: text,
      selection: Object.freeze(state.selection.filter((id) => !done.has(id))),
    });
  }

  function render(el, { signal }) {
    const paint = mountView(el, {
      onToggle: (id) => select(toggleArmed(state.selection, id)),
      onKit: (id) => { const kit = state.kits.find((k) => k.id === id); if (kit) select(armKit(state.selection, kit)); },
      onLaunch: () => launch(),
      onClear: () => select(clearSelection()),
    });
    painters.add(paint);
    signal.addEventListener('abort', () => painters.delete(paint));
    paint(state);
  }

  async function loadSetting() {
    try {
      await applyFromSettings(await ctx.settings.get(SETTING_KEY));
    } catch (err) {
      ctx.ui.notify({ level: 'error', text: `${TITLE}: não consegui ler a lista configurada (${err?.message ?? err}); usando a lista de exemplo.` });
    }
  }

  return {
    id: FEATURE_ID,
    launch,
    async init(context) {
      ctx = context;
      ctx.ui.registerSection({ id: FEATURE_ID, title: TITLE, screens: SCREENS, render });
      await loadSetting();
      ctx.settings.subscribe((all) => {
        applyFromSettings(all[SETTING_KEY]).catch((err) => console.error('[helper-sghx] prescrição: falha ao aplicar a lista', err));
      });
    },
  };
}
