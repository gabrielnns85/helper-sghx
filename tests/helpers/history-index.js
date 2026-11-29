/**
 * HTML sintético do Índice do Histórico (CompartilhadoHistoricoUsuario/BuscaGridIndice): como no SGHx,
 * vem como linhas <tr> soltas, depois de um comentário HTML. Dados inventados.
 */
export const ACOLHIMENTO = 'ACOLHIMENTO / CLASSIFICAÇÃO DE RISCO';
export const MEDICO = 'ATENDIMENTO MEDICO EM UNIDADE DE PRONTO ATENDIMENTO';
export const MEDICACAO = 'ADMINISTRACAO DE MEDICAMENTOS POR VIA INTRAMUSCULAR';

/** `action: null` tira o atributo data-codacaodestino da linha (como num HTML que não o traga). */
export function indexRow({ attendance = 1001, seq = 1, action = 3, dateTime = '29/11/2026 15:20:00', procedure = ACOLHIMENTO } = {}) {
  const actionAttr = action === null ? '' : ` data-codacaodestino="${action}"`;
  return (
    `<tr class="linha" data-numatendimento="${attendance}" data-seqitematendimento="${seq}"${actionAttr} ` +
    `data-datatendimento="${dateTime}"><td></td><td>R</td><td></td><td>${dateTime}</td><td>${procedure}</td><td>SIM</td></tr>`
  );
}

export const indexHtml = (...rows) => `<!-- índice sintético -->\n${rows.join('\n')}`;
