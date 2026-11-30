import { describe, it, expect, afterEach } from 'vitest';
import { installFakeSghx } from '../helpers/fake-sghx-medication.js';
import { openConduta, CONDUTA } from '../../src/core/soap-tools.js';
import { addLocalUseItem, addExternalItem, ROUTES, normalizeRoute } from '../../src/core/prescription/index.js';
import { getOpenDialogs } from '../../src/core/dom/index.js';

const FAST = { timeout: 400 };
const HALOPERIDOL = Object.freeze({
  code: 3607, name: 'HALOPERIDOL 5MG/ML SOLUCAO INJETAVEL AMP 1 ML', route: 'IM', quantity: 1,
  dosage: 'APLICAR 1 AMPOLA IM AGORA', controlType: 5,
});
const DIPIRONA_CASA = Object.freeze({
  code: null, name: 'DIPIRONA 500MG COMPRIMIDO', route: 'VO', quantity: 10,
  dosage: 'TOMAR 1 COMPRIMIDO DE 6/6 HORAS SE DOR OU FEBRE', controlType: 1,
});

let fake;
afterEach(() => fake?.uninstall());

const openPrescription = () => openConduta(CONDUTA.PRESCRICAO, FAST);

describe('routes: vias do SGHx', () => {
  it('cada via tem o código e o texto da lista "Via Adm."', () => {
    expect(ROUTES.IM).toEqual({ viaCode: '2', viaLabel: 'VIA INTRAMUSCULAR' });
    expect(ROUTES.VO).toEqual({ viaCode: '1', viaLabel: 'VIA ORAL' });
    expect(ROUTES.SC).toEqual({ viaCode: '3', viaLabel: 'VIA SUBCUTANEA' });
    expect(ROUTES.EV).toEqual({ viaCode: '4', viaLabel: 'VIA INTRAVENOSA' });
    expect(Object.isFrozen(ROUTES)).toBe(true);
  });

  it.each([['iv', 'EV'], ['VIA ORAL', 'VO'], ['Subcutânea', 'SC'], ['retal', null], ['', null], [undefined, null]])(
    'normalizeRoute(%s) → %s',
    (text, route) => expect(normalizeRoute(text)).toBe(route),
  );
});

describe('addLocalUseItem: Farmácia Básica com Uso Local', () => {
  it('insere a linha com medicamento, via, quantidade, Uso Local e posologia', async () => {
    fake = installFakeSghx();
    await openPrescription();

    const { row, controlType } = await addLocalUseItem(HALOPERIDOL, { bridge: fake.bridge, ...FAST });

    expect(fake.bridge.calls.at(-1).payload.value).toBe(3607);
    expect(row.querySelector('select.comboViaAdm').value).toBe('2');
    expect(row.querySelector('input.quantidade').value).toBe('1');
    expect(row.querySelector('input.usoLocal').checked).toBe(true);
    expect(row.getAttribute('data-dsc-posologia-original')).toBe('APLICAR 1 AMPOLA IM AGORA');
    expect(controlType).toBe('5');
  });

  it('Inserir ignorado enquanto a prescrição carrega: clica de novo e insere uma linha só', async () => {
    fake = installFakeSghx({ ignoredInserts: 2 });
    await openPrescription();
    await addLocalUseItem(HALOPERIDOL, { bridge: fake.bridge, timeout: 3000 });
    expect(fake.log.inserts).toBe(3);
    expect(document.querySelectorAll('#PrescricaoMedicamento_GridFarmaciaBasica tr')).toHaveLength(1);
  });

  it('SGHx lento: o aviso de linha incompleta do reclique aparece depois → erro, não segue', async () => {
    fake = installFakeSghx({ lateInsertMs: 700 });
    await openPrescription();
    await expect(addLocalUseItem(HALOPERIDOL, { bridge: fake.bridge, timeout: 3000 })).rejects.toThrow(/são obrigatórios/);
  });

  it('SGHx lento sem aviso: o reclique criou linha a mais → erro que manda excluir a linha em branco', async () => {
    fake = installFakeSghx({ lateInsertMs: 700, allowBlankRows: true });
    await openPrescription();
    await expect(addLocalUseItem(HALOPERIDOL, { bridge: fake.bridge, timeout: 3000 }))
      .rejects.toThrow(/linha a mais na Prescrição/);
  });

  it('Inserir que nunca responde: erro claro depois do tempo limite', async () => {
    fake = installFakeSghx({ ignoredInserts: 1000 });
    await openPrescription();
    await expect(addLocalUseItem(HALOPERIDOL, { bridge: fake.bridge, timeout: 1200 })).rejects.toThrow(/linha nova/);
  });

  it('troca o "." que o SGHx põe nas Recomendações pela posologia', async () => {
    fake = installFakeSghx({ posologiaInicial: '.' });
    await openPrescription();
    const { row } = await addLocalUseItem(HALOPERIDOL, { bridge: fake.bridge, ...FAST });
    expect(row.querySelector('abbr.posologia').textContent).toBe('APLICAR 1 AMPOLA IM AGORA');
  });

  it('não mexe no setor de estoque (fica o padrão do SGHx)', async () => {
    fake = installFakeSghx();
    await openPrescription();
    const { row } = await addLocalUseItem(HALOPERIDOL, { bridge: fake.bridge, ...FAST });
    expect(row.querySelector('select.comboSetorEstoque').value).toBe('1');
  });

  it('aviso do SGHx ao escolher o medicamento: para e deixa o aviso para o médico ler', async () => {
    fake = installFakeSghx({ medWarning: 'HALOPERIDOL já foi prescrito e consta pendente entrega!' });
    await openPrescription();
    await expect(addLocalUseItem(HALOPERIDOL, { bridge: fake.bridge, ...FAST }))
      .rejects.toThrow(/O SGHx avisou: "HALOPERIDOL já foi prescrito/);
    expect(getOpenDialogs()).toHaveLength(1);
  });

  it('linha anterior incompleta: repassa o aviso do SGHx', async () => {
    fake = installFakeSghx();
    await openPrescription();
    document.querySelector('#PrescricaoMedicamentoGridToolbar_Inserir').click(); // linha vazia deixada pelo médico
    await expect(addLocalUseItem(HALOPERIDOL, { bridge: fake.bridge, ...FAST })).rejects.toThrow(/são obrigatórios/);
  });

  it('confere o medicamento exibido: outro nome na tela → erro', async () => {
    fake = installFakeSghx({ displayed: { 3607: 'HALOPERIDOL DECANOATO 50MG/ML' } });
    await openPrescription();
    await expect(addLocalUseItem(HALOPERIDOL, { bridge: fake.bridge, ...FAST }))
      .rejects.toThrow(/Medicamento na tela \("HALOPERIDOL DECANOATO 50MG\/ML"\) diferente do pedido/);
  });

  it('não duplica: medicamento já na grade da Farmácia Básica → erro e nenhuma linha nova', async () => {
    fake = installFakeSghx();
    await openPrescription();
    await addLocalUseItem(HALOPERIDOL, { bridge: fake.bridge, ...FAST });
    await expect(addLocalUseItem(HALOPERIDOL, { bridge: fake.bridge, ...FAST })).rejects.toThrow(/já está na Prescrição/);
    expect(document.querySelectorAll('#PrescricaoMedicamento_GridFarmaciaBasica tr')).toHaveLength(1);
  });

  it('quantidade recusada pela máscara: erro, não segue como se estivesse preenchida', async () => {
    fake = installFakeSghx({ rejectQuantity: true });
    await openPrescription();
    await expect(addLocalUseItem(HALOPERIDOL, { bridge: fake.bridge, ...FAST })).rejects.toThrow(/Qtd/);
  });

  it('medicamento sem código não vai para a Farmácia Básica', async () => {
    fake = installFakeSghx();
    await openPrescription();
    await expect(addLocalUseItem(DIPIRONA_CASA, { bridge: fake.bridge, ...FAST })).rejects.toThrow(/código/);
  });

  it('via sem correspondência no SGHx: erro claro', async () => {
    fake = installFakeSghx();
    await openPrescription();
    await expect(addLocalUseItem({ ...HALOPERIDOL, route: 'XX' }, { bridge: fake.bridge, ...FAST })).rejects.toThrow(/via/i);
  });

  it('nunca clica no Salvar da prescrição', async () => {
    fake = installFakeSghx();
    await openPrescription();
    await addLocalUseItem(HALOPERIDOL, { bridge: fake.bridge, ...FAST });
    expect(fake.log.saves).toEqual([]);
    expect(document.querySelector('#PrescricaoMedicamento_Modal')).not.toBeNull();
  });
});

describe('addExternalItem: medicamento externo (prescrição domiciliar)', () => {
  it('insere na aba externo com texto livre, via, quantidade e posologia', async () => {
    fake = installFakeSghx();
    await openPrescription();

    const { row } = await addExternalItem(DIPIRONA_CASA, { bridge: fake.bridge, ...FAST });

    expect(fake.bridge.calls.at(-1).payload.value).toBe('DIPIRONA 500MG COMPRIMIDO');
    expect(row.querySelector('select.comboViaAdmExterno').value).toBe('1');
    expect(row.querySelector('input.quantidadeExterno').value).toBe('10');
    expect(row.getAttribute('data-dsc-posologia-original-externo')).toBe('TOMAR 1 COMPRIMIDO DE 6/6 HORAS SE DOR OU FEBRE');
    expect(row.querySelector('abbr.posologiaExterno').textContent).toMatch(/\.\.\.$/); // a tela abrevia
    expect(fake.log.saves).toEqual([]);
  });

  it('justificativa que abre ao escolher o medicamento também para o preenchimento', async () => {
    fake = installFakeSghx({ justificationOnChoose: true });
    await openPrescription();
    await expect(addExternalItem(DIPIRONA_CASA, { bridge: fake.bridge, ...FAST })).rejects.toThrow(/justificativa/i);
    expect(document.querySelector('#PosologiaModal')).toBeNull();
  });

  it('não duplica o externo já na grade', async () => {
    fake = installFakeSghx();
    await openPrescription();
    await addExternalItem(DIPIRONA_CASA, { bridge: fake.bridge, ...FAST });
    await expect(addExternalItem(DIPIRONA_CASA, { bridge: fake.bridge, ...FAST })).rejects.toThrow(/já está na Prescrição/);
  });

  it('justificativa do externo aberta: para e pede ao médico (menos de 20 caracteres esvazia a grade)', async () => {
    fake = installFakeSghx({ externalJustification: true });
    await openPrescription();
    await expect(addExternalItem(DIPIRONA_CASA, { bridge: fake.bridge, ...FAST })).rejects.toThrow(/justificativa/i);
  });
});
