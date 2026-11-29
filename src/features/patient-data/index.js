// Dados do paciente (#16, F1): ao abrir a consulta, lê nome, nascimento/idade, sexo, Cartão SUS,
// CID e entrada (mais mãe, endereço e telefones para outros sites), guarda SÓ na sessão do
// atendimento (`ctx.session`, apagada ao voltar à fila) e mostra o resumo no painel. A entrada vem do
// acolhimento mais recente do Histórico, pedido em segundo plano (entry-loader.js).
// Somente leitura: não clica nem escreve na página. Nada vai ao console, ao disco nem à rede.
import { SCREEN } from '../../core/screen/index.js';
import { createEntryLoader } from './entry-loader.js';
import { parsePatient } from './parse.js';
import { renderSummary } from './summary.js';
import { validatePatient } from './validate.js';

const SESSION_KEY = 'paciente';
/** O CID muda no campo (Knockout) sem evento de DOM confiável: reler a cada tanto. */
export const POLL_MS = 1000;
export { HISTORY_MAX_ATTEMPTS, HISTORY_RETRY_MS } from './entry-loader.js';
const INPUT_EVENTS = ['change', 'input'];

const STATUS_TEXT = Object.freeze({
  waiting: 'Aguardando os dados do paciente',
  invalid: 'Nome do paciente não reconhecido: nada foi guardado',
  error: 'Não foi possível guardar os dados do paciente. Os outros sites não vão recebê-los; feche e reabra a consulta.',
});

const isId = (value) => Number.isInteger(value) && value > 0;

/**
 * Por que a leitura não pode ser guardada (null = pode). Sem código do paciente e número do atendimento
 * não há identidade: guardar assim misturaria pacientes numa chave "null:null".
 */
function blockedStatus(parsed) {
  if (!isId(parsed.userCode) || !isId(parsed.attendanceNumber)) return 'waiting';
  if (validatePatient(parsed).blocking) return parsed.name === null ? 'waiting' : 'invalid';
  return null;
}

const inConsulta = (screen) => screen.id === SCREEN.CONSULTA || (Array.isArray(screen.stack) && screen.stack.includes(SCREEN.CONSULTA));

/**
 * @param {{ root?: Document, pollMs?: number }} [opts]
 */
export function createPatientDataFeature({ root = document, pollMs = POLL_MS } = {}) {
  let ctx;
  let timer = null;
  let busy = false;
  let generation = 0;
  let saved = null; // { signature, patient } do que está em `paciente` na sessão (null = nada guardado)
  let attendanceId = null; // atendimento da sessão onde se grava (start() ou current())
  let ownerKey = null; // identidade (paciente:atendimento) a quem esse atendimento pertence
  let loader = null;
  let dirty = false;
  let view = Object.freeze({ status: 'waiting', patient: null, entryFailed: false });
  const listeners = new Set();

  const setView = (next) => {
    const entryFailed = next.entryFailed ?? false;
    if (next.status === view.status && next.patient === view.patient && entryFailed === view.entryFailed) return;
    view = Object.freeze({ ...next, entryFailed });
    for (const listener of [...listeners]) listener();
  };

  const hasFocus = () => (root.ownerDocument ?? root).hasFocus?.() ?? true;

  /** Descobre o atendimento aberto pelo ciclo de vida da sessão (1ª leitura depois de entrar na consulta). */
  async function ensureAttendance() {
    if (attendanceId !== null) return;
    const current = await ctx.session.current();
    if (!current?.id) throw new Error('Sem atendimento aberto na sessão');
    attendanceId = current.id;
  }

  /** Tira o paciente da sessão (só a chave: o atendimento fica), para nunca sobrar o anterior. */
  async function removeStored() {
    if (saved === null) return;
    await ctx.session.set(SESSION_KEY, null, { expectId: attendanceId });
    saved = null;
  }

  /** Outro paciente no mesmo modal: apaga o antigo ANTES e abre um atendimento novo para o novo. */
  async function switchAttendance(key) {
    await removeStored();
    const started = await ctx.session.start({ activate: hasFocus() });
    if (!started?.id) throw new Error('A sessão não abriu o atendimento');
    attendanceId = started.id;
    ownerKey = key; // já vale: se o set falhar, o próximo ciclo não repete o start
  }

  /** Grava o que foi lido (se mudou) no atendimento certo. */
  async function save(parsed, run) {
    const key = `${parsed.userCode}:${parsed.attendanceNumber}`;
    // Entrada: acolhimento do Histórico, pedido em segundo plano (não bloqueia a gravação do resto).
    loader.ensure({ key, userCode: parsed.userCode, attendanceNumber: parsed.attendanceNumber });
    const patient = Object.freeze({ ...parsed, entry: loader.entryFor(key) });
    const signature = JSON.stringify(patient);
    const entryFailed = loader.failedFor(key); // só para o painel: nunca entra no objeto da sessão
    if (signature === saved?.signature) {
      setView({ status: 'ok', patient: saved.patient, entryFailed });
      return;
    }
    if (ownerKey !== null && key !== ownerKey) await switchAttendance(key);
    if (run !== generation) return;
    await ensureAttendance();
    if (run !== generation) return;
    await ctx.session.set(SESSION_KEY, patient, { expectId: attendanceId });
    if (run !== generation) return;
    ownerKey = key;
    saved = { signature, patient };
    setView({ status: 'ok', patient, entryFailed });
  }

  /** Relê a tela e grava na sessão só se algo mudou; sem identidade ou nome válido, tira o paciente da sessão. */
  async function refresh() {
    if (busy) return;
    busy = true;
    const run = generation;
    try {
      const parsed = parsePatient(root);
      const blocked = blockedStatus(parsed);
      if (blocked === null) {
        await save(parsed, run);
        return;
      }
      await removeStored();
      if (run !== generation) return;
      setView({ status: blocked, patient: null });
    } catch {
      // A falha aparece no painel (status 'error'); nada vai ao console (LGPD).
      if (run !== generation) return;
      setView({ status: 'error', patient: null });
    } finally {
      // Uma leitura de antes de stop()/start() não libera a exclusão da leitura nova.
      if (run === generation) {
        busy = false;
        if (dirty) {
          dirty = false;
          refresh();
        }
      }
    }
  }

  /** O Histórico respondeu: relê já (ou assim que a leitura em andamento acabar). */
  function requestRefresh() {
    if (busy) dirty = true;
    else refresh();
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
    dirty = false;
    loader.reset();
    saved = null;
    attendanceId = null;
    ownerKey = null;
    INPUT_EVENTS.forEach((type) => root.removeEventListener(type, refresh, true));
    setView({ status: 'waiting', patient: null });
  }

  const onScreen = () => (inConsulta(ctx.screen.current()) ? start() : stop());

  function renderSection(el, { signal }) {
    const paint = () => renderSummary(el, { patient: view.patient, message: STATUS_TEXT[view.status], entryFailed: view.entryFailed });
    listeners.add(paint);
    signal.addEventListener('abort', () => listeners.delete(paint));
    paint();
  }

  return {
    id: 'patient-data',
    async init(context) {
      ctx = context;
      loader = createEntryLoader({ bridge: ctx.bridge, onChange: requestRefresh });
      ctx.ui.registerSection({ id: 'patient-data', title: 'Paciente', screens: [SCREEN.CONSULTA], render: renderSection });
      ctx.screen.subscribe(onScreen);
      onScreen();
    },
  };
}
