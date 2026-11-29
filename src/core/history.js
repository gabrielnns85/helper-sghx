// Índice do Histórico do paciente (skill sghx, MAPA.md §16): `CompartilhadoHistoricoUsuario/BuscaGridIndice`
// devolve linhas <tr> soltas. Daqui sai só o que a extensão usa: os ACOLHIMENTOS (data/hora da entrada).
// Funções puras, sem rede e sem console: o HTML é dado de paciente e não deve sair daqui inteiro.

const HISTORY_DAYS = 30;
/** Quanto a ponte espera a página responder o Índice (o cliente da ponte espera um pouco mais). */
export const HISTORY_TIMEOUT_MS = 10_000;
const DAY_MS = 24 * 60 * 60 * 1000;
const ACOLHIMENTO_ACTION = '3';
const DATE_TIME = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}):(\d{2})$/;

const pad = (n) => String(n).padStart(2, '0');
const formatDate = (date) => `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
const plain = (value) => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();

const numberOrNull = (value) => {
  const number = Number(value);
  return typeof value === 'string' && value.trim() !== '' && Number.isInteger(number) ? number : null;
};

/** Período consultado: de 30 dias antes até hoje, em dd/mm/aaaa. */
export function historyRange(now = new Date()) {
  return Object.freeze({ from: formatDate(new Date(now.getTime() - HISTORY_DAYS * DAY_MS)), to: formatDate(now) });
}

/**
 * O código de ação manda: com ele, só o 3 é acolhimento (um texto que cite "acolhimento" não reabilita
 * outros códigos). Sem o atributo (ou vazio), vale o texto do procedimento.
 */
function isAcolhimento(row) {
  const action = (row.dataset.codacaodestino ?? '').trim();
  if (action !== '') return action === ACOLHIMENTO_ACTION;
  return plain(row.textContent).includes('ACOLHIMENTO');
}

/**
 * Acolhimentos do HTML do Índice: `{ attendance, seq, dateTime: 'dd/mm/aaaa hh:mm:ss' }`.
 * Linha sem data/hora válida é ignorada; entrada que não seja texto devolve lista vazia.
 * O HTML é lido num documento inerte (sem scripts, sem imagens).
 * @param {unknown} html
 * @returns {ReadonlyArray<Readonly<{ attendance: number | null, seq: number | null, dateTime: string }>>}
 */
export function parseAcolhimentoEntries(html) {
  if (typeof html !== 'string' || html === '') return Object.freeze([]);
  const doc = new DOMParser().parseFromString(`<table><tbody>${html}</tbody></table>`, 'text/html');
  const entries = [...doc.querySelectorAll('tr')]
    .filter(isAcolhimento)
    .map((row) => ({
      attendance: numberOrNull(row.dataset.numatendimento),
      seq: numberOrNull(row.dataset.seqitematendimento),
      dateTime: (row.dataset.datatendimento ?? '').trim(),
    }))
    .filter((entry) => DATE_TIME.test(entry.dateTime))
    .map((entry) => Object.freeze(entry));
  return Object.freeze(entries);
}

/** "dd/mm/aaaa hh:mm:ss" → número comparável (aaaammddhhmmss). */
function sortKey(dateTime) {
  const [, day, month, year, hour, minute, second] = DATE_TIME.exec(dateTime);
  return Number(`${year}${month}${day}${hour}${minute}${second}`);
}

const isValidEntry = (entry) => entry !== null && typeof entry === 'object' && typeof entry.dateTime === 'string' && DATE_TIME.test(entry.dateTime);
const latest = (list) => list.reduce((best, entry) => (sortKey(entry.dateTime) > sortKey(best.dateTime) ? entry : best));

/**
 * Entrada do atendimento: o acolhimento mais recente do mesmo atendimento; sem ele, o mais recente da
 * lista (decisão do usuário: vale o acolhimento mais recente da janela, mesmo de outro atendimento). A lista vem da página (não confiável): o que não for válido é ignorado.
 * @returns {Readonly<{ date: string, time: string }> | null}
 */
export function pickEntry(entries, attendanceNumber) {
  if (!Array.isArray(entries)) return null;
  const valid = entries.filter(isValidEntry);
  if (valid.length === 0) return null;
  const sameAttendance = valid.filter((entry) => attendanceNumber !== null && entry.attendance === attendanceNumber);
  const chosen = latest(sameAttendance.length > 0 ? sameAttendance : valid);
  const [date, time] = chosen.dateTime.split(' ');
  return Object.freeze({ date, time: time.slice(0, 5) });
}
