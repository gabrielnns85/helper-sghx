// CID do atendimento, lido da aba Avaliação (skill sghx, MAPA.md §15). O campo só é preenchido
// depois que o médico salva o diagnóstico, e não tem id estável (GUIDs): acha-se pelo texto
// da legend "Diagnóstico Principal" e dos labels "CID10" e "Categoria/SubCategoria".
import { text } from './format.js';

const PRINCIPAL_LEGEND = 'diagnostico principal';
const CODE_LABEL = 'cid10';
const DESCRIPTION_LABEL = 'categoria/subcategoria';
const DESCRIPTION_SEPARATOR = ' / ';
const TEXT_INPUT = 'input:not([type=radio]):not([type=checkbox]):not([type=hidden]):not([type=button])';

/** Compara sem acento, caixa nem espaços repetidos. */
const normalize = (value) =>
  (text(value) ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();

/** Primeiro campo de texto que vem depois do label, no fieldset. */
function inputAfter(fieldset, labelText) {
  const label = [...fieldset.querySelectorAll('label')].find((l) => normalize(l.textContent) === labelText);
  if (!label) return null;
  return (
    [...fieldset.querySelectorAll(TEXT_INPUT)].find(
      (input) => label.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING,
    ) ?? null
  );
}

/** "CATEGORIA / DESCRIÇÃO" → só o trecho depois da última barra; sem barra, o texto inteiro. */
export function descriptionAfterSlash(value) {
  const full = text(value);
  if (full === null) return null;
  const at = full.lastIndexOf(DESCRIPTION_SEPARATOR);
  return at === -1 ? full : text(full.slice(at + DESCRIPTION_SEPARATOR.length));
}

/**
 * @param {ParentNode} root
 * @returns {Readonly<{ code: string | null, description: string | null }> | null} null = CID ainda não informado
 */
export function readCid(root) {
  const legend = [...root.querySelectorAll('legend')].find((l) => normalize(l.textContent) === PRINCIPAL_LEGEND);
  const fieldset = legend?.closest('fieldset');
  if (!fieldset) return null;
  const code = text(inputAfter(fieldset, CODE_LABEL)?.value)?.toUpperCase() ?? null;
  const description = descriptionAfterSlash(inputAfter(fieldset, DESCRIPTION_LABEL)?.value);
  return code === null && description === null ? null : Object.freeze({ code, description });
}
