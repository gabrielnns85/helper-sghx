// Administração de medicamentos (#19, F1 com texto fixo). Pelo painel, o médico escolhe um caso de teste;
// a extensão abre a Solicitação de Procedimentos pelas Ferramentas do SOAP, seleciona o procedimento pela
// via, escreve a medicação na observação, os dados clínicos e o CID. Para controlados e antimicrobianos,
// abre antes a Prescrição e insere o medicamento na Farmácia Básica com Uso Local.
// Só preenche: o médico confere e salva cada tela (salvar automático oculto e desligado, ver save.js).
// Funciona na consulta PA e na Sala de Observação (mesmas Ferramentas do SOAP). Ver docs/medication-admin.md.
import { SCREEN } from '../../core/screen/index.js';
import { CONDUTA, openConduta } from '../../core/soap-tools.js';
import { addExternalItem, addLocalUseItem } from '../../core/prescription/index.js';
import { HOME_PRESCRIPTION_TEST, TEST_MEDICATIONS } from './medications.js';
import { needsPrescription, resolveControlType } from './prescription-rule.js';
import { addProcedure, fillCid, fillClinicalNotes, setProcedureObservation } from './procedure-steps.js';
import { procedureFor } from './procedures.js';
import { AUTO_SAVE, saveFilledScreens } from './save.js';
import { mountView } from './view.js';

export { AUTO_SAVE } from './save.js';

const FEATURE_ID = 'medication-admin';
const TITLE = 'Administração de medicação';
const SCREENS = Object.freeze([SCREEN.CONSULTA, SCREEN.LEITO_OBSERVACAO, SCREEN.SOLICITACAO_PROCEDIMENTO, SCREEN.PRESCRICAO]);
const SESSION_KEY = 'paciente';

const STEP = Object.freeze({
  OPEN_REQUEST: 'abrir a Solicitação de Procedimentos',
  PROCEDURE: 'selecionar o procedimento',
  OBSERVATION: 'escrever a medicação na observação do procedimento',
  NOTES: 'preencher os dados clínicos',
  CID: 'preencher o CID',
  OPEN_PRESCRIPTION: 'abrir a Prescrição',
  LOCAL_USE: 'prescrever com Uso Local',
  EXTERNAL: 'prescrever o medicamento externo',
  SAVE: 'salvar',
});

const RESULT = Object.freeze({
  request: 'Preenchido. Confira e salve a Solicitação de Procedimentos.',
  both: 'Preenchido. Confira e salve a Solicitação de Procedimentos e depois a Prescrição.',
  prescription: 'Preenchido. Confira e salve a Prescrição.',
  saved: 'Preenchido e salvo.',
  missingCid: ' Falta o CID-10: preencha antes de salvar.',
  mismatch: ' Tipo de controle na tela diverge do texto fixo: confira a prescrição antes de salvar.',
});

const CASES = Object.freeze([...TEST_MEDICATIONS, HOME_PRESCRIPTION_TEST]);
const SCREEN_NAME = Object.freeze({ request: 'a Solicitação de Procedimentos', prescription: 'a Prescrição' });

/** Falha de uma etapa: guarda o nome da etapa para a mensagem ao médico. */
class StepError extends Error {
  constructor(step, cause) {
    super(cause?.message ?? String(cause));
    this.name = 'StepError';
    this.step = step;
  }
}

// Nome primeiro: é o que a enfermagem precisa ler, e nunca fica para trás se o texto for longo.
const observationText = (med) => `${med.name} - ${med.dosage}`;
const clinicalNotesText = (med) => `ADMINISTRAÇÃO DE MEDICAÇÃO: ${med.name}`;

/** CID do paciente guardado na sessão pela #16: `{ cid }` (null = sem atendimento ou sem CID) ou `{ error }`. */
async function sessionCid(session) {
  try {
    const attendance = await session?.current?.();
    if (!attendance) return { cid: null };
    const patient = await session.get(SESSION_KEY, { expectId: attendance.id });
    return { cid: patient?.cid?.code ?? null };
  } catch (err) {
    return { cid: null, error: err?.message ?? String(err) };
  }
}

/** Resultado de falha: diz o que já ficou preenchido, para o médico não salvar uma tela pela metade. */
function failureText(stepName, touched, autoSave) {
  const base = `Falhou em "${stepName}". ${autoSave ? 'Confira o que já foi salvo.' : 'Nada foi salvo.'}`;
  if (!touched.size) return base;
  const screens = [...touched].map((k) => SCREEN_NAME[k]).join(' e ');
  return `${base} Já ficou preenchido em ${screens} (pode haver linha incompleta): não salve sem conferir; complete, exclua ou saia sem salvar.`;
}

/**
 * @param {{ root?: Document, timeout?: number, autoSave?: boolean }} [opts] `autoSave` só para testes;
 *   o padrão é AUTO_SAVE (false)
 */
export function createMedicationAdminFeature({ root = document, timeout, autoSave = AUTO_SAVE } = {}) {
  let ctx;
  let running = false;
  let view = Object.freeze({ running: false, steps: Object.freeze([]), result: '' });
  const painters = new Set();

  const setView = (patch) => {
    view = Object.freeze({ ...view, ...patch });
    for (const paint of [...painters]) paint(view);
  };
  const addStep = (text, state) => setView({ steps: Object.freeze([...view.steps, Object.freeze({ text, state })]) });
  const finishStep = (state) => {
    const last = view.steps.at(-1);
    setView({ steps: Object.freeze([...view.steps.slice(0, -1), Object.freeze({ ...last, state })]) });
  };

  const opts = () => ({ root, timeout, bridge: ctx.bridge });

  async function step(name, action) {
    addStep(name, 'running');
    try {
      const value = await action();
      finishStep('ok');
      return value;
    } catch (err) {
      finishStep('error');
      throw new StepError(name, err);
    }
  }

  /** Prescrição com Uso Local. Devolve true se a tela divergiu do texto fixo (aviso que bloqueia o salvar automático). */
  async function prescribeLocalUse(med, rule, touched) {
    addStep(`Prescrição exigida: medicamento ${rule.reason}`, 'info');
    await step(STEP.OPEN_PRESCRIPTION, () => openConduta(CONDUTA.PRESCRICAO, opts()));
    touched.add('prescription');
    const { controlType } = await step(STEP.LOCAL_USE, () => addLocalUseItem(med, opts()));
    const resolved = resolveControlType(med.controlType, controlType);
    if (!resolved.mismatch) return false;
    const text = `Tipo de controle na tela (${resolved.type}) diferente do texto fixo (${med.controlType}): confira a prescrição`;
    addStep(text, 'warn');
    ctx.ui.notify({ level: 'error', text: `${TITLE}: ${text}` });
    return true;
  }

  /** Solicitação de Procedimentos. Devolve true se faltou o CID (aviso que bloqueia o salvar automático). */
  async function requestProcedure(med, touched) {
    await step(STEP.OPEN_REQUEST, () => openConduta(CONDUTA.PROCEDIMENTOS, opts()));
    touched.add('request');
    const row = await step(STEP.PROCEDURE, () => addProcedure(procedureFor([med.route]), opts()));
    await step(STEP.OBSERVATION, () => setProcedureObservation(row, observationText(med), opts()));
    await step(STEP.NOTES, () => fillClinicalNotes(clinicalNotesText(med), opts()));
    const { cid, error } = await sessionCid(ctx.session);
    if (error) ctx.ui.notify({ level: 'error', text: `${TITLE}: não consegui ler o CID da sessão (${error}).` });
    const missingCid = (await step(STEP.CID, () => fillCid(cid, opts()))) === 'missing';
    if (missingCid) {
      finishStep('warn');
      ctx.ui.notify({ level: 'error', text: `${TITLE}: falta o CID-10 na Solicitação de Procedimentos. Preencha antes de salvar.` });
    }
    return missingCid;
  }

  /**
   * Prescrição ANTES do procedimento: avisos do SGHx na prescrição (alergia, pendente de entrega) aparecem
   * antes de a solicitação estar preenchida, e o médico não salva uma administração sem a prescrição.
   */
  async function administer(med, touched) {
    const rule = needsPrescription(med.controlType);
    const mismatch = rule.required ? await prescribeLocalUse(med, rule, touched) : false;
    const missingCid = await requestProcedure(med, touched);
    if (autoSave && !missingCid && !mismatch) {
      await step(STEP.SAVE, () => saveFilledScreens({ prescription: rule.required, root, timeout }));
      return RESULT.saved;
    }
    return (rule.required ? RESULT.both : RESULT.request) + (missingCid ? RESULT.missingCid : '') + (mismatch ? RESULT.mismatch : '');
  }

  async function prescribeHome(med, touched) {
    await step(STEP.OPEN_PRESCRIPTION, () => openConduta(CONDUTA.PRESCRICAO, opts()));
    touched.add('prescription');
    await step(STEP.EXTERNAL, () => addExternalItem(med, opts()));
    return RESULT.prescription;
  }

  async function execute(id) {
    const chosen = CASES.find((c) => c.id === id);
    const touched = new Set();
    setView({ steps: Object.freeze([]), result: `${chosen.label}: preenchendo…` });
    try {
      const fill = chosen === HOME_PRESCRIPTION_TEST ? prescribeHome : administer;
      setView({ result: await fill(chosen.medication, touched) });
    } catch (err) {
      const stepName = err instanceof StepError ? err.step : 'conferir a medicação';
      ctx.ui.notify({ level: 'error', text: `${TITLE}: falhou em "${stepName}". ${err.message}` });
      setView({ result: failureText(stepName, touched, autoSave) });
    }
  }

  /** Roda um caso. Ignora pedidos enquanto outro está em andamento (botões desabilitados). */
  function run(id) {
    if (running || !CASES.some((c) => c.id === id)) return Promise.resolve();
    running = true;
    setView({ running: true });
    return execute(id).finally(() => {
      running = false;
      setView({ running: false });
    });
  }

  function render(el, { signal }) {
    const paint = mountView(el, { cases: CASES, onRun: run });
    painters.add(paint);
    signal.addEventListener('abort', () => painters.delete(paint));
    paint(view);
  }

  return {
    id: FEATURE_ID,
    run,
    async init(context) {
      ctx = context;
      ctx.ui.registerSection({ id: FEATURE_ID, title: TITLE, screens: SCREENS, render });
    },
  };
}
