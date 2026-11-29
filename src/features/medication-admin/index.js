// Administração de medicamentos (#19, F1 com texto fixo). Pelo painel, o médico escolhe um caso de teste;
// a extensão abre a Solicitação de Procedimentos pelas Ferramentas do SOAP, seleciona o procedimento pela
// via, escreve a medicação na observação, os dados clínicos e o CID. Para controlados e antimicrobianos,
// abre também a Prescrição e insere o medicamento na Farmácia Básica com Uso Local.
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
  both: 'Preenchido. Confira e salve a Prescrição e depois a Solicitação de Procedimentos.',
  prescription: 'Preenchido. Confira e salve a Prescrição.',
  saved: 'Preenchido e salvo.',
  missingCid: ' Falta o CID-10: preencha antes de salvar.',
});

const CASES = Object.freeze([...TEST_MEDICATIONS, HOME_PRESCRIPTION_TEST]);

/** Falha de uma etapa: guarda o nome da etapa para a mensagem ao médico. */
class StepError extends Error {
  constructor(step, cause) {
    super(cause?.message ?? String(cause));
    this.name = 'StepError';
    this.step = step;
  }
}

const observationText = (med) => `${med.dosage} - ${med.name}`;
const clinicalNotesText = (med) => `ADMINISTRAÇÃO DE MEDICAÇÃO: ${med.name}`;

/** CID do paciente guardado na sessão pela #16 (ou null: sem atendimento, sem CID ou erro de leitura). */
async function sessionCid(session) {
  try {
    const attendance = await session?.current?.();
    if (!attendance) return null;
    const patient = await session.get(SESSION_KEY, { expectId: attendance.id });
    return patient?.cid?.code ?? null;
  } catch {
    return null;
  }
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

  async function prescribeLocalUse(med, rule) {
    addStep(`Prescrição exigida: medicamento ${rule.reason}`, 'info');
    await step(STEP.OPEN_PRESCRIPTION, () => openConduta(CONDUTA.PRESCRICAO, opts()));
    const { controlType } = await step(STEP.LOCAL_USE, () => addLocalUseItem(med, opts()));
    const resolved = resolveControlType(med.controlType, controlType);
    if (resolved.mismatch) {
      const text = `Tipo de controle na tela (${resolved.type}) diferente do texto fixo (${med.controlType}): confira a prescrição`;
      addStep(text, 'warn');
      ctx.ui.notify({ level: 'info', text: `${TITLE}: ${text}` });
    }
  }

  async function administer(med) {
    const rule = needsPrescription(med.controlType);
    await step(STEP.OPEN_REQUEST, () => openConduta(CONDUTA.PROCEDIMENTOS, opts()));
    const row = await step(STEP.PROCEDURE, () => addProcedure(procedureFor([med.route]), opts()));
    await step(STEP.OBSERVATION, () => setProcedureObservation(row, observationText(med), opts()));
    await step(STEP.NOTES, () => fillClinicalNotes(clinicalNotesText(med), opts()));
    const cid = await sessionCid(ctx.session);
    const cidResult = await step(STEP.CID, () => fillCid(cid, opts()));
    const missingCid = cidResult === 'missing';
    if (missingCid) {
      finishStep('warn');
      ctx.ui.notify({ level: 'error', text: `${TITLE}: falta o CID-10 na Solicitação de Procedimentos. Preencha antes de salvar.` });
    }
    if (rule.required) await prescribeLocalUse(med, rule);
    if (autoSave && !missingCid) {
      await step(STEP.SAVE, () => saveFilledScreens({ prescription: rule.required, root, timeout }));
      return RESULT.saved;
    }
    return (rule.required ? RESULT.both : RESULT.request) + (missingCid ? RESULT.missingCid : '');
  }

  async function prescribeHome(med) {
    await step(STEP.OPEN_PRESCRIPTION, () => openConduta(CONDUTA.PRESCRICAO, opts()));
    await step(STEP.EXTERNAL, () => addExternalItem(med, opts()));
    return RESULT.prescription;
  }

  async function execute(id) {
    const chosen = CASES.find((c) => c.id === id);
    setView({ steps: Object.freeze([]), result: `${chosen.label}: preenchendo…` });
    try {
      const result = chosen === HOME_PRESCRIPTION_TEST ? await prescribeHome(chosen.medication) : await administer(chosen.medication);
      setView({ result });
    } catch (err) {
      const stepName = err instanceof StepError ? err.step : 'preencher';
      ctx.ui.notify({ level: 'error', text: `${TITLE}: falhou em "${stepName}". ${err.message}` });
      setView({ result: `Falhou em "${stepName}". Nada foi salvo; confira a tela.` });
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
