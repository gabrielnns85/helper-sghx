// Leitura defensiva e formatação dos dados do paciente (skill sghx, MAPA.md §13–14).
// Tudo que vem do `data-model` da página é não confiável: o que não bater vira null, nunca lança.

const DATE_ONLY = /^(\d{2}\/\d{2}\/\d{4})/;
const PHONE_LABEL = /^[A-Za-zÀ-ÿ]+:\s*/;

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

/** Mesmo nome, sem diferença de maiúsculas, espaços nem acentos; nome ausente nunca é igual. */
export function sameName(a, b) {
  const plain = (value) => value?.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
  return a !== null && b !== null && plain(a) === plain(b);
}
