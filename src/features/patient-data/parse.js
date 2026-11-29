// Leitura dos dados do paciente nas telas do atendimento (skill sghx, MAPA.md §13–15).
// Função pura: só lê o DOM (nada de cliques, escrita, console ou rede) e devolve um objeto congelado.
import { readCid } from './cid.js';
import { cleanPhone, dateOnly, digits, readModel, sameName, sexFrom, text } from './format.js';
import { readVitals } from './vitals.js';

const CONSULTA_MODAL = '#Consulta_Modal';
const PANEL = '.PainelDadosUsuario[data-model]';
const CONTAINER = '#Consulta_Container[data-model]';

const numberOrNull = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

function readAddress(panel) {
  return Object.freeze({
    street: text(panel.DscEndereco),
    number: text(panel.NumResidencia),
    complement: text(panel.DscComplemento),
    district: text(panel.DscBairro),
    city: text(panel.DscMunicipio),
    formatted: text(panel.EnderecoFormatado),
  });
}

function readPhones(panel) {
  return Object.freeze({
    cell: cleanPhone(panel.TelefonesUsuarioCel),
    landline: cleanPhone(panel.TelefonesUsuarioTel),
    home: cleanPhone(panel.TelefonesUsuarioTelDom),
  });
}

/**
 * Dados do paciente e do atendimento em tela. Campo que não existe ou veio inválido fica null.
 * O CID vem do campo vivo da aba Avaliação (vazio até o médico salvar o diagnóstico); os sinais vitais e
 * o peso, da aba Objetivo (vitals.js). A entrada não vem
 * daqui: é o acolhimento mais recente do Histórico (src/core/history.js), juntado pela feature.
 *
 * @param {ParentNode} [root]
 * @returns {Readonly<{
 *   userCode: number | null, attendanceNumber: number | null, attendanceSeq: number | null,
 *   name: string | null, socialName: string | null, motherName: string | null,
 *   birthDate: string | null, age: number | null, ageText: string | null, sex: string | null,
 *   susCard: string | null, cpf: string | null,
 *   address: object, phones: object,
 *   cid: { code: string | null, description: string | null } | null,
 *   vitals: ReturnType<typeof readVitals> }>}
 */
export function parsePatient(root = document) {
  const scope = root.querySelector(CONSULTA_MODAL) ?? root;
  const panel = readModel(scope.querySelector(PANEL)) ?? {};
  const container = readModel(scope.querySelector(CONTAINER)) ?? {};
  const attendance = container.Atendimento ?? {};

  const name = text(panel.NomUsuario);
  const socialName = text(panel.NomOficialSocial);

  return Object.freeze({
    userCode: numberOrNull(panel.CodUsuario ?? attendance.CodUsuario),
    attendanceNumber: numberOrNull(container.NumAtendimento ?? attendance.NumAtendimento),
    attendanceSeq: numberOrNull(container.SeqItemAtendimento ?? attendance.SeqItemAtendimento),
    name,
    // O SGHx repete o nome oficial quando não há nome social.
    socialName: sameName(name, socialName) ? null : socialName,
    motherName: text(panel.NomMae),
    birthDate: dateOnly(panel.DtNascimento),
    age: numberOrNull(panel.NumIdade),
    ageText: text(panel.Idade),
    sex: sexFrom(panel.TpSexo, attendance.TipoSexo),
    susCard: digits(panel.NumCartaoNacional),
    cpf: digits(panel.NumCpf),
    address: readAddress(panel),
    phones: readPhones(panel),
    cid: readCid(scope),
    vitals: readVitals(scope),
  });
}
