import { describe, it, expect, afterEach } from 'vitest';
import { installFakeSghx } from '../helpers/fake-sghx-medication.js';
import { openConduta, CONDUTA } from '../../src/core/soap-tools.js';
import {
  addProcedure,
  setProcedureObservation,
  fillClinicalNotes,
  fillCid,
  CLINICAL_NOTES_MIN,
} from '../../src/features/medication-admin/procedure-steps.js';
import { PROCEDURES, GENERIC_PROCEDURE } from '../../src/features/medication-admin/procedures.js';
import { getOpenDialogs } from '../../src/core/dom/index.js';
import { addDialog } from '../helpers/dialogs.js';

const FAST = { timeout: 400 };
let fake;

afterEach(() => fake?.uninstall());

const openSolicitacao = () => openConduta(CONDUTA.PROCEDIMENTOS, FAST);
const cidInput = () => document.querySelector('#SolicitacaoProcedimentos_Modal input[data-bind="value: CodCid, enable: Enable"]');
const cidDescription = () => document.querySelector('#SolicitacaoProcedimentos_Modal input[data-bind="value: DscCid"]');

describe('openConduta: abre a conduta pelas Ferramentas do SOAP', () => {
  it('clica na conduta pelo nome e devolve o modal aberto', async () => {
    fake = installFakeSghx();
    const modal = await openSolicitacao();
    expect(modal.id).toBe('SolicitacaoProcedimentos_Modal');
    expect(fake.log.conduta).toEqual(['Solicitação De Procedimentos']);
  });

  it('"Prescrição" não confunde com "Prescricao Sala De Observacao"', async () => {
    fake = installFakeSghx();
    const modal = await openConduta(CONDUTA.PRESCRICAO, FAST);
    expect(modal.id).toBe('PrescricaoMedicamento_Modal');
    expect(fake.log.conduta).toEqual(['Prescrição']);
  });

  it('funciona também na Sala de Observação', async () => {
    fake = installFakeSghx({ leito: true });
    expect((await openSolicitacao()).id).toBe('SolicitacaoProcedimentos_Modal');
  });

  it('reaproveita o modal já aberto, sem clicar de novo', async () => {
    fake = installFakeSghx();
    await openSolicitacao();
    await openSolicitacao();
    expect(fake.log.conduta).toHaveLength(1);
    expect(document.querySelectorAll('#SolicitacaoProcedimentos_Modal')).toHaveLength(1);
  });

  it('repassa o aviso do SGHx quando as condutas estão desativadas', async () => {
    fake = installFakeSghx({ condutasDisabled: true });
    await expect(openSolicitacao()).rejects.toThrow(/Condutas desativadas enquanto não salvar a consulta/);
  });

  it('sem Ferramentas do SOAP na tela, explica o que fazer', async () => {
    fake = installFakeSghx();
    document.querySelector('#Consulta_Accordion').remove();
    await expect(openSolicitacao()).rejects.toThrow(/Ferramentas do SOAP/);
  });
});

describe('addProcedure: pesquisa e seleciona o procedimento', () => {
  it('escolhe a linha pelo SIGTAP e pela descrição, não a do AMA', async () => {
    fake = installFakeSghx();
    await openSolicitacao();

    const row = await addProcedure(PROCEDURES.IM, FAST);

    expect(fake.log.checkedInternal).toEqual([4690]);
    expect(row.cells[0].textContent.trim()).toBe('ADMINISTRACAO DE MEDICAMENTOS POR VIA INTRAMUSCULAR');
    expect(document.querySelector('#modalPesquisaProcedimentoCompleto')).toBeNull();
  });

  it('o genérico não pega a "MEDICACAO RAPIDA - FAST TRACK", que tem o mesmo SIGTAP', async () => {
    fake = installFakeSghx();
    await openSolicitacao();
    await addProcedure(GENERIC_PROCEDURE, FAST);
    expect(fake.log.checkedInternal).toEqual([305]);
  });

  it('pesquisa pela descrição do procedimento (a grade da pesquisa abre vazia)', async () => {
    fake = installFakeSghx();
    await openSolicitacao();
    await addProcedure(PROCEDURES.VO, FAST);
    expect(fake.log.searches).toEqual(['ADMINISTRACAO DE MEDICAMENTOS POR VIA ORAL']);
  });

  it('procedimento ausente da pesquisa: erro claro e a pesquisa é fechada', async () => {
    fake = installFakeSghx({ searchRows: [] });
    await openSolicitacao();
    await expect(addProcedure(PROCEDURES.SC, FAST)).rejects.toThrow(/0301100225.*não encontrado na pesquisa/);
    expect(document.querySelector('#modalPesquisaProcedimentoCompleto')).toBeNull();
  });

  it('não duplica: com a linha já na grade (rodada anterior), devolve a mesma', async () => {
    fake = installFakeSghx();
    await openSolicitacao();
    const first = await addProcedure(PROCEDURES.IM, FAST);
    const second = await addProcedure(PROCEDURES.IM, FAST);
    expect(second).toBe(first);
    expect(fake.log.checkedInternal).toEqual([4690]);
  });
});

describe('setProcedureObservation: texto da medicação na observação da linha', () => {
  it('abre a observação da linha, escreve e leva o texto para a linha', async () => {
    fake = installFakeSghx();
    await openSolicitacao();
    const row = await addProcedure(PROCEDURES.IM, FAST);

    await setProcedureObservation(row, 'APLICAR 1 AMPOLA IM AGORA - DICLOFENACO 75MG', FAST);

    expect(row.dataset.fakeObservacao).toBe('APLICAR 1 AMPOLA IM AGORA - DICLOFENACO 75MG');
    expect(document.querySelector('#ObservacaoProcedimentoModal')).toBeNull();
  });

  it('texto acima de 1024 caracteres: erro, nunca corta (o nome do medicamento poderia sumir)', async () => {
    fake = installFakeSghx();
    await openSolicitacao();
    const row = await addProcedure(PROCEDURES.IM, FAST);
    await expect(setProcedureObservation(row, 'X'.repeat(1025), FAST)).rejects.toThrow(/1024/);
    expect(row.dataset.fakeObservacao).toBeUndefined();
  });

  it('linha reaproveitada com outra medicação: acrescenta, nunca apaga a observação que já existe', async () => {
    fake = installFakeSghx();
    await openSolicitacao();
    const row = await addProcedure(PROCEDURES.IM, FAST);
    await setProcedureObservation(row, 'HALOPERIDOL - APLICAR 1 AMPOLA IM AGORA', FAST);
    await setProcedureObservation(row, 'DICLOFENACO - APLICAR 1 AMPOLA IM AGORA', FAST);
    expect(row.dataset.fakeObservacao).toBe('HALOPERIDOL - APLICAR 1 AMPOLA IM AGORA; DICLOFENACO - APLICAR 1 AMPOLA IM AGORA');
  });

  it('rodar de novo a mesma medicação não repete o texto', async () => {
    fake = installFakeSghx();
    await openSolicitacao();
    const row = await addProcedure(PROCEDURES.IM, FAST);
    await setProcedureObservation(row, 'DICLOFENACO - APLICAR', FAST);
    await setProcedureObservation(row, 'DICLOFENACO - APLICAR', FAST);
    expect(row.dataset.fakeObservacao).toBe('DICLOFENACO - APLICAR');
  });
});

describe('fillClinicalNotes: dados clínicos (mínimo de 20 caracteres)', () => {
  it('preenche quando o campo está vazio', async () => {
    fake = installFakeSghx();
    await openSolicitacao();
    await expect(fillClinicalNotes('ADMINISTRAÇÃO DE MEDICAÇÃO: DICLOFENACO', FAST)).resolves.toBe(true);
    expect(document.querySelector('#idTextAreaDadosClinicos').value).toBe('ADMINISTRAÇÃO DE MEDICAÇÃO: DICLOFENACO');
  });

  it('não apaga o que o médico já escreveu: acrescenta depois', async () => {
    fake = installFakeSghx();
    await openSolicitacao();
    document.querySelector('#idTextAreaDadosClinicos').value = 'TEXTO DO MÉDICO';
    await expect(fillClinicalNotes('ADMINISTRAÇÃO DE MEDICAÇÃO: DICLOFENACO', FAST)).resolves.toBe(true);
    expect(document.querySelector('#idTextAreaDadosClinicos').value).toBe('TEXTO DO MÉDICO; ADMINISTRAÇÃO DE MEDICAÇÃO: DICLOFENACO');
  });

  it('não repete o texto que já está lá', async () => {
    fake = installFakeSghx();
    await openSolicitacao();
    document.querySelector('#idTextAreaDadosClinicos').value = 'ADMINISTRAÇÃO DE MEDICAÇÃO: DICLOFENACO';
    await expect(fillClinicalNotes('ADMINISTRAÇÃO DE MEDICAÇÃO: DICLOFENACO', FAST)).resolves.toBe(false);
  });

  it(`recusa texto com menos de ${CLINICAL_NOTES_MIN} caracteres`, async () => {
    fake = installFakeSghx();
    await openSolicitacao();
    await expect(fillClinicalNotes('CURTO', FAST)).rejects.toThrow(/20 caracteres/);
  });
});

describe('fillCid: CID-10 da solicitação', () => {
  it('mantém o CID que o SGHx já trouxe do diagnóstico', async () => {
    fake = installFakeSghx({ cid: 'J069' });
    await openSolicitacao();
    expect(await fillCid('R529', FAST)).toBe('kept');
    expect(cidInput().value).toBe('J069');
  });

  it('preenche o CID da sessão e espera o SGHx confirmar a descrição', async () => {
    fake = installFakeSghx();
    await openSolicitacao();
    expect(await fillCid('R529', FAST)).toBe('filled');
    expect(cidInput().value).toBe('R529');
    expect(cidDescription().value).toBe('DESCRICAO SINTETICA');
  });

  it('aceita CID com ponto, como "R52.9"', async () => {
    fake = installFakeSghx();
    await openSolicitacao();
    expect(await fillCid('r52.9', FAST)).toBe('filled');
    expect(cidInput().value).toBe('R529');
  });

  it('sem CID na sessão e campo vazio → "missing", sem tocar no campo', async () => {
    fake = installFakeSghx();
    await openSolicitacao();
    expect(await fillCid(null, FAST)).toBe('missing');
    expect(cidInput().value).toBe('');
  });

  it('outro aviso durante a conferência do CID: não fecha (o médico lê) e repassa o aviso', async () => {
    fake = installFakeSghx();
    await openSolicitacao();
    const extra = () => addDialog({ title: 'Aviso', message: 'Paciente com alergia registrada' });
    document.addEventListener('change', extra, { once: true });
    await expect(fillCid('R529', FAST)).rejects.toThrow(/O SGHx avisou: "Paciente com alergia registrada"/);
    expect(getOpenDialogs()).toHaveLength(1);
  });

  it('CID recusado pelo SGHx: fecha o aviso e explica', async () => {
    fake = installFakeSghx();
    await openSolicitacao();
    await expect(fillCid('R52', FAST)).rejects.toThrow(/CID "R52" recusado pelo SGHx/);
    expect(getOpenDialogs()).toEqual([]);
  });
});
