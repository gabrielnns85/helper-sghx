import { describe, it, expect } from 'vitest';
import { ACOLHIMENTO, MEDICACAO, MEDICO, indexHtml, indexRow } from '../helpers/history-index.js';
import { HISTORY_TIMEOUT_MS, historyRange, parseAcolhimentoEntries, pickEntry } from '../../src/core/history.js';

/*
 * Índice do Histórico (skill sghx, MAPA.md §16): `parseAcolhimentoEntries(html)` lê as linhas soltas e
 * devolve só os ACOLHIMENTOS; `pickEntry(entries, attendanceNumber)` escolhe o mais recente do mesmo
 * atendimento (senão o mais recente de todos) como { date: 'dd/mm/aaaa', time: 'hh:mm' }.
 */
describe('parseAcolhimentoEntries', () => {
  it('lê só as linhas de acolhimento, com atendimento, item e data/hora', () => {
    const html = indexHtml(
      indexRow({ attendance: 1001, seq: 11, action: 5, dateTime: '29/11/2026 16:10:00', procedure: MEDICO }),
      indexRow({ attendance: 1001, seq: 9, action: 18, dateTime: '29/11/2026 16:00:00', procedure: MEDICACAO }),
      indexRow({ attendance: 1001, seq: 1, action: 3, dateTime: '29/11/2026 15:20:00' }),
    );
    expect(parseAcolhimentoEntries(html)).toEqual([{ attendance: 1001, seq: 1, dateTime: '29/11/2026 15:20:00' }]);
  });

  it('sem o atributo do código de ação, reconhece o acolhimento pelo texto do procedimento, sem acento', () => {
    const html = indexHtml(indexRow({ action: null, procedure: 'Acolhimento / Classificação de Risco' }));
    expect(parseAcolhimentoEntries(html)).toHaveLength(1);
    expect(parseAcolhimentoEntries(indexHtml(indexRow({ action: null, procedure: 'ACOLHIMENTO / CLASSIFICACAO DE RISCO' })))).toHaveLength(1);
  });

  it('atributo de código vazio conta como ausente: vale o texto do procedimento', () => {
    const html = '<tr data-codacaodestino="" data-numatendimento="1001" data-datatendimento="29/11/2026 15:20:00"><td>ACOLHIMENTO / CLASSIFICACAO</td></tr>';
    expect(parseAcolhimentoEntries(html)).toHaveLength(1);
  });

  it('com código de ação diferente de 3, a linha é descartada mesmo que o texto cite "acolhimento"', () => {
    const html = indexHtml(
      indexRow({ action: 5, procedure: 'ATENDIMENTO MEDICO APOS ACOLHIMENTO' }),
      indexRow({ action: 99, procedure: 'Acolhimento / Classificação de Risco' }),
      indexRow({ action: 18, procedure: 'REAVALIACAO DO ACOLHIMENTO' }),
    );
    expect(parseAcolhimentoEntries(html)).toEqual([]);
  });

  it('código 3 vale mesmo com texto sem a palavra acolhimento, e o texto não reabilita outros códigos', () => {
    const html = indexHtml(indexRow({ action: 3, procedure: 'OUTRO TEXTO', seq: 1 }), indexRow({ action: 5, procedure: ACOLHIMENTO, seq: 2 }));
    expect(parseAcolhimentoEntries(html).map((entry) => entry.seq)).toEqual([1]);
  });

  it('reconhece o acolhimento pelo código de ação 3 mesmo com outro texto', () => {
    expect(parseAcolhimentoEntries(indexHtml(indexRow({ action: 3, procedure: 'OUTRO TEXTO' })))).toHaveLength(1);
  });

  it('aceita o HTML do SGHx: comentário no início e linhas <tr> soltas', () => {
    expect(parseAcolhimentoEntries(indexHtml(indexRow(), indexRow({ attendance: 1002, dateTime: '28/11/2026 10:00:00' })))).toHaveLength(2);
  });

  it('ignora linha de acolhimento sem data/hora válida', () => {
    const html = indexHtml(indexRow({ dateTime: '' }), indexRow({ dateTime: 'ontem' }), indexRow({ dateTime: '29/11/2026 15:20:00' }));
    expect(parseAcolhimentoEntries(html)).toEqual([{ attendance: 1001, seq: 1, dateTime: '29/11/2026 15:20:00' }]);
  });

  it('atendimento e item que não forem números ficam null, sem lançar', () => {
    const html = '<tr data-codacaodestino="3" data-numatendimento="x" data-datatendimento="29/11/2026 15:20:00"><td>ACOLHIMENTO</td></tr>';
    expect(parseAcolhimentoEntries(html)).toEqual([{ attendance: null, seq: null, dateTime: '29/11/2026 15:20:00' }]);
  });

  it('devolve lista vazia para vazio, sem acolhimento ou valor que não é texto', () => {
    for (const value of ['', '<!-- nada -->', indexHtml(indexRow({ action: 5, procedure: MEDICO })), null, undefined, 42, {}]) {
      expect(parseAcolhimentoEntries(value)).toEqual([]);
    }
  });

  it('devolve a lista e cada entrada congeladas', () => {
    const entries = parseAcolhimentoEntries(indexHtml(indexRow()));
    expect(Object.isFrozen(entries)).toBe(true);
    expect(Object.isFrozen(entries[0])).toBe(true);
  });

  it('não executa nem mantém scripts do HTML recebido', () => {
    globalThis.__helperSghxPwned = false;
    const html = indexHtml(indexRow(), '<script>globalThis.__helperSghxPwned = true</script>');
    parseAcolhimentoEntries(html);
    expect(globalThis.__helperSghxPwned).toBe(false);
    delete globalThis.__helperSghxPwned;
  });
});

describe('pickEntry', () => {
  const entries = (...list) => list.map(([attendance, dateTime]) => ({ attendance, seq: 1, dateTime }));

  it('escolhe o acolhimento mais recente do mesmo atendimento', () => {
    const list = entries([1001, '29/11/2026 15:20:00'], [1001, '29/11/2026 18:45:00'], [1002, '30/11/2026 08:00:00']);
    expect(pickEntry(list, 1001)).toEqual({ date: '29/11/2026', time: '18:45' });
  });

  // Decisão do usuário (#16): a entrada é o acolhimento MAIS RECENTE do Histórico; se nenhum for do mesmo
  // atendimento, vale o mais recente da janela de 30 dias (preferir o do atendimento é só um refinamento).
  it('sem acolhimento do atendimento, usa o mais recente de todos', () => {
    const list = entries([1001, '27/11/2026 15:20:00'], [1002, '28/11/2026 09:05:00']);
    expect(pickEntry(list, 1003)).toEqual({ date: '28/11/2026', time: '09:05' });
  });

  it('sem número de atendimento, usa o mais recente de todos', () => {
    expect(pickEntry(entries([1001, '27/11/2026 15:20:00'], [1002, '28/11/2026 09:05:00']), null)).toEqual({ date: '28/11/2026', time: '09:05' });
  });

  it('compara como data, não como texto: dezembro vem depois de novembro e 2027 depois de 2026', () => {
    expect(pickEntry(entries([1, '30/11/2026 23:59:59'], [1, '01/12/2026 00:00:01']), 1)).toEqual({ date: '01/12/2026', time: '00:00' });
    expect(pickEntry(entries([1, '31/12/2026 10:00:00'], [1, '01/01/2027 09:00:00']), 1)).toEqual({ date: '01/01/2027', time: '09:00' });
  });

  it('devolve a hora com dois dígitos e sem segundos', () => {
    expect(pickEntry(entries([1, '05/01/2026 07:03:59']), 1)).toEqual({ date: '05/01/2026', time: '07:03' });
  });

  it('devolve null para lista vazia, que não é lista, ou sem entradas válidas', () => {
    for (const value of [[], null, undefined, 'x', {}, [null, 3, { dateTime: 5 }, { attendance: 1 }]]) {
      expect(pickEntry(value, 1001)).toBeNull();
    }
  });

  it('ignora entradas inválidas no meio de entradas válidas', () => {
    const list = [{ attendance: 1001, dateTime: 'lixo' }, null, ...entries([1001, '29/11/2026 15:20:00'])];
    expect(pickEntry(list, 1001)).toEqual({ date: '29/11/2026', time: '15:20' });
  });

  it('devolve o resultado congelado', () => {
    expect(Object.isFrozen(pickEntry(entries([1, '29/11/2026 15:20:00']), 1))).toBe(true);
  });
});

describe('historyRange', () => {
  it('vai de 30 dias antes até hoje, em dd/mm/aaaa', () => {
    expect(historyRange(new Date(2026, 10, 29, 12))).toEqual({ from: '30/10/2026', to: '29/11/2026' });
  });

  it('atravessa virada de mês e de ano', () => {
    expect(historyRange(new Date(2027, 0, 10, 8))).toEqual({ from: '11/12/2026', to: '10/01/2027' });
  });
});

describe('HISTORY_TIMEOUT_MS', () => {
  it('é o tempo que o handler da ponte espera pelo Histórico: 10 s', () => {
    expect(HISTORY_TIMEOUT_MS).toBe(10_000);
  });
});
