// Leitura defensiva e formatação dos dados do paciente (skill sghx, MAPA.md §13–14).
// Tudo que vem do `data-model` da página é não confiável: o que não bater vira null, nunca lança.

const DAY_MS = 24 * 60 * 60 * 1000;
const ENTRY_TIME = /Hr\.Entrada:\s*(\d{1,2}):(\d{2})/i;
const DATE_TIME = /^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{1,2}):(\d{2})/;
const DATE_ONLY = /^(\d{2}\/\d{2}\/\d{4})/;
const PHONE_LABEL = /^[A-Za-zÀ-ÿ]+:\s*/;

const pad = (n) => String(n).padStart(2, '0');

/** `data-model` como objeto, ou null se faltar, for JSON inválido ou não for objeto. */
export function readModel(el) {
  if (!el) return null;
  try {
    const value = JSON.parse(el.getAttribute('data-model'));
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

/** Texto aparado, ou null se não for texto ou ficar vazio. Números viram texto. */
export function text(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().replace(/\s+/g, ' ');
  return trimmed === '' ? null : trimmed;
}

/** Só os dígitos, ou null se não sobrar nenhum (CPF com espaço, SUS numérico…). */
export function digits(value) {
  const only = (text(value) ?? '').replace(/\D/g, '');
  return only === '' ? null : only;
}

/** "dd/mm/aaaa hh:mm:ss" → "dd/mm/aaaa" (a hora do nascimento é lixo). */
export function dateOnly(value) {
  return DATE_ONLY.exec(text(value) ?? '')?.[1] ?? null;
}

/** "CEL:(99)999999999 " → "99999999999": tira rótulo, espaços e pontuação (só dígitos). */
export function cleanPhone(value) {
  const cleaned = (text(value) ?? '').replace(PHONE_LABEL, '').replace(/\D/g, '');
  return cleaned === '' ? null : cleaned;
}

/** Sexo: uma letra maiúscula (M/F), ou null. */
export function sexFrom(...values) {
  for (const value of values) {
    const letter = text(value)?.toUpperCase();
    if (letter && /^[A-Z]$/.test(letter)) return letter;
  }
  return null;
}

/**
 * Entrada do atendimento: a hora vem de `Hr.Entrada: hh:mm` (Atendimento.NomUsuario) e a data de
 * DataInicioConsulta; se a hora de entrada for maior que a de início, a entrada foi no dia anterior
 * (virada da meia-noite). Sem `Hr.Entrada` não há entrada (null).
 * @returns {Readonly<{ date: string | null, time: string }> | null}
 */
export function entryFrom(attendance, startedAt) {
  const entry = ENTRY_TIME.exec(text(attendance?.NomUsuario) ?? '');
  if (!entry) return null;
  const time = `${pad(Number(entry[1]))}:${entry[2]}`;
  const start = DATE_TIME.exec(text(startedAt) ?? '');
  if (!start) return Object.freeze({ date: null, time });
  const [, day, month, year, startHour, startMinute] = start;
  const entryMinutes = Number(entry[1]) * 60 + Number(entry[2]);
  const startMinutes = Number(startHour) * 60 + Number(startMinute);
  const base = Date.UTC(Number(year), Number(month) - 1, Number(day));
  const at = new Date(entryMinutes > startMinutes ? base - DAY_MS : base);
  const date = `${pad(at.getUTCDate())}/${pad(at.getUTCMonth() + 1)}/${at.getUTCFullYear()}`;
  return Object.freeze({ date, time });
}
