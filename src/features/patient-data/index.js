// Dados do paciente (#16, F1): ao abrir a consulta, lê nome, nascimento/idade, sexo, Cartão SUS,
// CID e entrada (mais mãe, endereço e telefones para outros sites), guarda SÓ na sessão do
// atendimento (`ctx.session`, apagada ao voltar à fila) e mostra o resumo no painel.
// Somente leitura: não clica nem escreve na página. Nada vai ao console, ao disco nem à rede.
import { SCREEN } from '../../core/screen/index.js';
import { parsePatient } from './parse.js';
import { renderSummary } from './summary.js';
import { validatePatient } from './validate.js';

const SESSION_KEY = 'paciente';
/** O CID muda no campo (Knockout) sem evento de DOM confiável: reler a cada tanto. */
export const POLL_MS = 1000;
const INPUT_EVENTS = ['change', 'input'];

const STATUS_TEXT = Object.freeze({
  waiting: 'Aguardando os dados do paciente',
  invalid: 'Nome do paciente não reconhecido: nada foi guardado',
  error: 'Não foi possível guardar os dados do paciente',
});

const inConsulta = (screen) => screen.id === SCREEN.CONSULTA || (Array.isArray(screen.stack) && screen.stack.includes(SCREEN.CONSULTA));

/**
 * @param {{ root?: Document, pollMs?: number }} [opts]
 */
export function createPatientDataFeature({ root = document, pollMs = POLL_MS } = {}) {
  let ctx;
  let timer = null;
  let busy = false;
  let generation = 0;
  let lastSignature = null;
  let identityKey = null;
  let view = Object.freeze({ status: 'waiting', patient: null });
  const listeners = new Set();

  const setView = (next) => {
    if (next.status === view.status && next.patient === view.patient) return;
    view = Object.freeze(next);
    for (const listener of [...listeners]) listener();
  };

  const hasFocus = () => (root.ownerDocument ?? root).hasFocus?.() ?? true;

  /** Relê a tela e grava na sessão só se algo mudou; troca de paciente reabre o atendimento antes. */
  async function refresh() {
    if (busy) return;
    busy = true;
    const run = generation;
    try {
      const patient = parsePatient(root);
      if (validatePatient(patient).blocking) {
        setView({ status: patient.name === null ? 'waiting' : 'invalid', patient: null });
        return;
      }
      const signature = JSON.stringify(patient);
      if (signature === lastSignature) return;
      const key = `${patient.userCode}:${patient.attendanceNumber}`;
      // A 1ª leitura usa o atendimento aberto pelo ciclo de vida da sessão ao entrar na consulta.
      if (identityKey !== null && key !== identityKey) await ctx.session.start({ activate: hasFocus() });
      if (run !== generation) return;
      await ctx.session.set(SESSION_KEY, patient);
      if (run !== generation) return;
      identityKey = key;
      lastSignature = signature;
      setView({ status: 'ok', patient });
    } catch {
      // A falha aparece no painel (status 'error'); nada vai ao console (LGPD).
      if (run !== generation) return;
      setView({ status: 'error', patient: null });
    } finally {
      busy = false;
    }
  }

  function start() {
    if (timer !== null) return;
    generation += 1;
    timer = setInterval(refresh, pollMs);
    INPUT_EVENTS.forEach((type) => root.addEventListener(type, refresh, true));
    refresh();
  }

  function stop() {
    if (timer === null) return;
    clearInterval(timer);
    timer = null;
    generation += 1;
    busy = false;
    lastSignature = null;
    identityKey = null;
    INPUT_EVENTS.forEach((type) => root.removeEventListener(type, refresh, true));
    setView({ status: 'waiting', patient: null });
  }

  const onScreen = () => (inConsulta(ctx.screen.current()) ? start() : stop());

  function renderSection(el, { signal }) {
    const paint = () => renderSummary(el, { patient: view.patient, message: STATUS_TEXT[view.status] });
    listeners.add(paint);
    signal.addEventListener('abort', () => listeners.delete(paint));
    paint();
  }

  return {
    id: 'patient-data',
    async init(context) {
      ctx = context;
      ctx.ui.registerSection({ id: 'patient-data', title: 'Paciente', screens: [SCREEN.CONSULTA], render: renderSection });
      ctx.screen.subscribe(onScreen);
      onScreen();
    },
  };
}
