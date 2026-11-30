/**
 * Simulador SINTÉTICO das telas que a administração de medicação usa (issue #19): Ferramentas do
 * SOAP, Solicitação de Procedimentos (pesquisa, grade, observação, CID) e Prescrição (Farmácia
 * Básica com Uso Local, externo, posologias). Imita a estrutura mapeada no SGHx real em 29/11/2026
 * (skill sghx, MAPA.md §18–20) e reage aos cliques como a página. Nenhum dado real.
 */
import { addDialog } from './dialogs.js';
import { installFakeDevExtreme } from './fake-devextreme.js';

/** Linhas da pesquisa de procedimento: o mesmo SIGTAP aparece em mais de uma linha, como no SGHx. */
export const SEARCH_ROWS = Object.freeze([
  { internal: 5614, sigtap: '0202039991', dsc: ' SOROLOGIA SINTETICA IGA ' },
  { internal: 305, sigtap: '0301100012', dsc: 'ADMINISTRACAO DE MEDICAMENTOS NA ATENCAO ESPECIALIZADA. ' },
  { internal: 6833, sigtap: '0301100012', dsc: 'MEDICACAO RAPIDA - FAST TRACK ' },
  { internal: 4689, sigtap: '0301100195', dsc: 'ADMINISTRACAO DE MEDICAMENTOS POR VIA ENDOVENOSA ' },
  { internal: 5204, sigtap: '0301100209', dsc: 'AMA - ADMINISTRAÇÃO DE MEDICAMENTOS POR VIA INTRAMUSCULAR ' },
  { internal: 4690, sigtap: '0301100209', dsc: 'ADMINISTRACAO DE MEDICAMENTOS POR VIA INTRAMUSCULAR ' },
  { internal: 4691, sigtap: '0301100217', dsc: 'ADMINISTRACAO DE MEDICAMENTOS POR VIA ORAL ' },
  { internal: 4692, sigtap: '0301100225', dsc: 'ADMINISTRACAO DE MEDICAMENTOS POR VIA SUBCUTANEA (SC) ' },
]);

/** Itens da Farmácia Básica (código → descrição e IndTipoControle), como o dxSelectBox traz. */
export const BASIC_PHARMACY = Object.freeze({
  3607: { dsc: 'HALOPERIDOL 5MG/ML SOLUCAO INJETAVEL AMP 1 ML', ctl: 5 },
  9164: { dsc: 'BENZILPENICILINA BENZATINA 1.200.000 UI PÓ PARA SUSPENSÃO INJETÁVEL', ctl: 6 },
  163: { dsc: 'DICLOFENACO 75MG SOLUÇÃO INJETAVEL AMP. 3ML', ctl: 1 },
  9303: { dsc: 'DIPIRONA SODICA 500 MG COMPRIMIDO', ctl: 1 },
  9188: { dsc: 'ENOXAPARINA SODICA 40 MG (EQUIVALENTE A 100 MG/ML) SOLUÇÃO INJETÁVEL SERINGA 0,4 ML', ctl: 1 },
  // Exemplos da prescrição (#24), com os nomes exatos do SGHx.
  9697: { dsc: 'DIPIRONA SODICA 500 MG/ML SOLUCAO INJETAVEL AMP. 2ML', ctl: 1 },
  9689: { dsc: 'METOCLOPRAMIDA 5 MG/ML SOLUCAO INJETAVEL AMP. 2ML', ctl: 1 },
  9693: { dsc: 'CETOPROFENO 100 MG PO PARA SOLUCAO INJETAVEL FRASCO AMPOLA I.V', ctl: 1 },
  9809: { dsc: 'TRAMADOL CLORIDRATO 50MG/ML 2ML', ctl: 5 },
});

const VIAS = [
  [1, 'VIA ORAL'], [2, 'VIA INTRAMUSCULAR'], [3, 'VIA SUBCUTANEA'], [4, 'VIA INTRAVENOSA'],
  [5, 'VIA INTRA-ARTERIAL'], [6, 'VIA RETAL'], [8, 'USO LOCAL'], [14, 'VIA SUBLINGUAL'],
];
const viaOptions = () => `<option value=""></option>${VIAS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}`;

const CONDUTA_SPAN = 'titleCase: DscConduta, click: $root.ChamaConduta, style: { color: \'black\' }';
const CID_INPUT = 'value: CodCid, enable: Enable';
const VALID_CID = /^[A-Z]\d{3}$/;

const el = (html) => {
  const tpl = document.createElement('template');
  tpl.innerHTML = html.trim();
  return tpl.content.firstElementChild;
};

const modal = (id, title, body) =>
  el(`<div id="${id}" class="lightbox" style="display: block;"><div class="light-bg"></div>
    <div class="light-content-box -form"><div class="title-modal"><h3 class="title3">${title}</h3></div>${body}</div></div>`);

function consultaHtml({ leito }) {
  const spans = ['Solicitação De Procedimentos', 'Prescrição', 'Prescricao Sala De Observacao']
    .map((t) => `<li><span data-bind="${CONDUTA_SPAN}">${t}</span></li>`)
    .join('');
  const id = leito ? 'LeitoObservacao_Modal' : 'Consulta_Modal';
  const title = leito ? 'Sala Observação' : 'Consulta Médica';
  return `<div class="content">
    <div class="fila-atendimento"><select id="Fila_CodAgrupamento"><option value="1">POR FILA</option></select></div>
    <div id="${id}" class="lightbox" style="display: block;"><div class="light-bg"></div>
      <div class="light-content-box -form"><div class="title-modal"><h3 class="title3">${title}</h3></div>
        <ul class="abas"><li>Subjetivo</li><li>Ferramentas do SOAP</li></ul>
        <div style="display: none;"><div id="Consulta_Accordion"><ul>${spans}</ul></div></div>
      </div></div>
  </div>`;
}

function solicitacaoModal({ cid }) {
  return modal('SolicitacaoProcedimentos_Modal', 'Solicitação de Procedimentos', `
    <div class="toolbar-box"><a href="#" id="SolicitacaoProcedimentosToolbar_Salvar">Salvar</a>
      <a href="#" id="SolicitacaoProcedimentosToolbar_Sair">Sair</a></div>
    <textarea id="idTextAreaDadosClinicos" class="form-input" data-bind="value: DscObservacao"></textarea>
    <fieldset><pesquisa-cid><div class="pesquisa-cid"><label class="form-label">CID10</label>
      <input type="text" data-bind="${CID_INPUT}" class="form-input" maxlength="4" value="${cid ?? ''}"></div>
      <div class="pesquisa-cid"><label class="form-label">Categoria/SubCategoria</label>
      <input type="text" data-bind="value: DscCid" disabled class="form-input" value="${cid ? 'DESCRICAO SINTETICA' : ''}"></div>
      <div class="pesquisa-cid" style="display: none;"><input type="text" data-bind="${CID_INPUT}" class="form-input"></div>
    </pesquisa-cid></fieldset>
    <select class="combo form-input" data-bind="options: ListaPriorizacaoFilaEspera, value: CodPriorizacaoFilaEspera">
      <option value="">SELECIONE</option><option value="1">URGENTE</option><option value="3">BAIXO RISCO</option></select>
    <label><input type="checkbox" data-bind="enable: IndHabilitaEncaminharFila, checked: IndEncaminhaParaFilaAtendimento" checked disabled>
      Encaminhar para fila de Realização de Procedimentos</label>
    <span class="btn-pesquisar pointer" data-bind="click: pesquisaProcedimentos">Pesquisar Procedimentos</span>
    <table><thead><tr><th>Procedimento</th><th>CID-10</th><th>Observação</th><th>Qtde.</th><th>Interv.</th><th>Realizar</th></tr></thead>
      <tbody data-bind="foreach: ListaSolicitacaoProcedimentos"></tbody></table>`);
}

/** Linhas da pesquisa. A grade abre VAZIA: só enche depois de Pesquisar (como no SGHx real). */
const searchRowsHtml = (rows) => rows
  .map((r) => `<tr data-codtabelasus="${r.internal}" data-codtabelasusoficial="${r.sigtap}" data-dsctabelasus="${r.dsc}"
    data-indsituacao="3" data-indexigedetalhamento="0" class="table-tr"><td><input type="checkbox" title="Selecionar"></td>
    <td>${r.sigtap}</td><td>${r.dsc.trim()}</td></tr>`)
  .join('');

function searchModal() {
  return modal('modalPesquisaProcedimentoCompleto', 'Pesquisa de Procedimento', `
    <div class="toolbar-box"><a href="#" id="PesquisaProcedimentoCompletoToolbar_Selecionar">Selecionar</a>
      <a href="#" id="PesquisaProcedimentoCompletoToolbar_Pesquisar">Pesquisar</a>
      <a href="#" id="PesquisaProcedimentoCompletoToolbar_Sair">Sair</a></div>
    <input type="text" id="inputPesquisaProcedimentoCompleto"><input type="text" id="inputPesquisaCodigo">
    <table><thead><tr><th>Selecionar</th><th>Código</th><th>Nome Procedimento</th></tr></thead>
      <tbody id="gridResultadoPesquisaProcedimentoCompleto"></tbody></table>`);
}

function procedureRow(dsc, internal) {
  return el(`<table><tbody><tr data-bind="click: $parent.selecionaProcedimento, css: { selected: false }" data-fake-internal="${internal}">
    <td>${dsc.trim()}</td><td><div data-bind="if: $parent.IndVisibleCid() &amp;&amp; IndExigeCid()"></div></td>
    <td><abbr data-bind="text: DscObservacaoProcedimentoReduzido"></abbr>
      <a href="#" data-bind="click: $parent.inserirObservacao,visible: !AuxSolicitadoAnteriormente()">&gt;</a></td>
    <td><input type="number" data-bind="enable: Enable, value: QtdAutorizacao" value="1"></td>
    <td><input type="number" data-bind="enable: Enable, value: QtdDiaMinIntervaloSessao" value="1"></td>
    <td><input type="checkbox" data-bind="enable: !AuxSolicitadoAnteriormente(), checked: IndRealizado"></td></tr></tbody></table>`)
    .querySelector('tr');
}

const observationModal = () => modal('ObservacaoProcedimentoModal', 'Observação de Procedimento', `
  <div class="toolbar-box"><a href="#" id="ObservacaoProcedimentoToolbar_Salvar">Salvar</a>
    <a href="#" id="ObservacaoProcedimentoToolbar_Sair">Sair</a></div>
  <div id="Observacao-Procedimento"><textarea class="form-input" maxlength="1024" data-bind="value: DscObservacaoProcedimento"></textarea></div>`);

const prescricaoModal = () => modal('PrescricaoMedicamento_Modal', 'Prescrição de Medicamentos', `
  <div class="toolbar-box"><a href="#" id="PrescricaoMedicamentoToolbar_Salvar">Salvar</a>
    <a href="#" id="PrescricaoMedicamentoToolbar_Sair">Sair</a></div>
  <ul><li id="TabPrescricaoMedicamento_0" class="active">Farmácia Básica</li><li id="TabPrescricaoMedicamento_1">Farmácia Central</li>
    <li id="TabPrescricaoMedicamento_2">Medicamentos Não Pertencentes a Farmácia Básica</li></ul>
  <a href="#" id="PrescricaoMedicamentoGridToolbar_Inserir">Inserir</a>
  <a href="#" id="PrescricaoMedicamentoGridToolbar_Excluir" data-disabled="true" class="-disabled">Excluir</a>
  <table id="PrescricaoMedicamento_TblGridFarmaciaBasica"><tbody id="PrescricaoMedicamento_GridFarmaciaBasica"></tbody></table>
  <a href="#" id="PrescricaoMedicamentoExternoGridToolbar_Inserir">Inserir</a>
  <table id="PrescricaoMedicamento_TblGridFarmaciaExterna"><tbody id="PrescricaoMedicamento_GridFarmaciaExterna"></tbody></table>`);

const basicRow = () => el(`<table><tbody><tr>
  <td><select class="combo form-input comboSetorEstoque"><option value="1" selected>FARMACIA CENTRAL</option>
    <option value="10">ESTOQUE MEDICACAO</option></select></td>
  <td><div class="comboMedicamento dx-widget"><input type="hidden"><input type="text"></div></td><td class="un"></td>
  <td><select class="combo form-input comboViaAdm"><option value=""></option></select></td>
  <td><input type="text" class="form-input numMask quantidade"></td><td></td>
  <td><input type="checkbox" class="form-input usoLocal"></td><td><input type="checkbox" class="form-input continuo"></td>
  <td><a href="#" class="restricao">…</a><abbr class="posologia"></abbr></td></tr></tbody></table>`).querySelector('tr');

const externalRow = () => el(`<table><tbody><tr>
  <td><div class="comboMedicamento dx-widget"><input type="hidden"><input type="text"></div></td>
  <td><select class="combo form-input comboViaAdmExterno">${viaOptions()}</select></td>
  <td><input type="text" class="form-input numMask quantidadeExterno"></td>
  <td><input type="checkbox" class="form-input continuoExterno"></td><td><input type="checkbox" class="form-input carbonado"></td>
  <td><a href="#" class="btn-icon-small -lupa restricao_externo"></a><abbr class="posologiaExterno"></abbr></td></tr></tbody></table>`)
  .querySelector('tr');

const posologiaBasicaModal = (initial) => modal('PosologiaMedicamentoModal', 'Posologia', `
  <div class="toolbar-box"><a href="#" id="PosologiaMedicamentoModalToolbar_Salvar">Salvar</a>
    <a href="#" id="PosologiaMedicamentoModalToolbar_Sair">Sair</a></div>
  <input type="text" id="DescricaoDose"><textarea class="form-input" data-bind="value: Posologia_Descricao">${initial}</textarea>`);

const posologiaExternaModal = () => modal('PosologiaModal', 'Posologia', `
  <div class="toolbar-box"><a href="#" id="PosologiaModalToolbar_Salvar">Salvar</a><a href="#" id="PosologiaModalToolbar_Sair">Sair</a></div>
  <textarea id="Posologia_Descricao" class="form-input"></textarea>`);

const justificativaModal = () => modal('JustificativaFarmaciaExternaModal', 'Justificativa', `
  <textarea id="JustificativaFarmaciaExternaModal_Descricao"></textarea>`);

/**
 * Monta a consulta (ou a Sala de Observação) com as Ferramentas do SOAP e liga o comportamento.
 *
 * @param {object} [opts]
 * @param {boolean} [opts.leito] Sala de Observação em vez da consulta
 * @param {boolean} [opts.condutasDisabled] clicar na conduta abre o aviso de consulta não salva
 * @param {string} [opts.cid] CID já trazido pela Solicitação (diagnóstico principal)
 * @param {string} [opts.posologiaInicial='.'] Recomendações da posologia da Farmácia Básica
 * @param {string} [opts.medWarning] aviso do SGHx ao escolher o medicamento da Farmácia Básica
 * @param {boolean} [opts.externalJustification] Inserir externo abre a justificativa
 * @param {Array} [opts.searchRows=SEARCH_ROWS]
 * @param {number} [opts.ignoredInserts=0] cliques no Inserir ignorados (prescrição ainda carregando, como no SGHx)
 * @param {boolean} [opts.allowBlankRows] o Inserir não recusa linha anterior incompleta (para testar a contagem de linhas)
 * @param {number} [opts.lateInsertMs] a linha só entra tantos ms depois do clique (SGHx lento)
 * @param {Record<number, number>} [opts.controlTypes] IndTipoControle da tela por código (diverge do catálogo)
 * @param {Record<number, string>} [opts.displayed] nome exibido no combo por código (simula outro medicamento)
 * @param {boolean} [opts.justificationOnChoose] a justificativa do externo abre ao escolher o medicamento
 * @param {boolean} [opts.rejectQuantity] a máscara da quantidade apaga o valor
 */
export function installFakeSghx(opts = {}) {
  const {
    leito = false, condutasDisabled = false, cid, posologiaInicial = '.', medWarning,
    externalJustification = false, searchRows = SEARCH_ROWS,
  } = opts;
  let ignoredInserts = opts.ignoredInserts ?? 0;
  const timers = [];
  const { controlTypes = {}, displayed = {}, justificationOnChoose = false, rejectQuantity = false } = opts;
  document.body.innerHTML = consultaHtml({ leito });
  const content = document.querySelector('.content');
  const dx = installFakeDevExtreme(window);
  const log = { saves: [], checkedInternal: [], conduta: [], searches: [], inserts: 0 };
  let selectedRow = null;
  let posologiaTarget = null;

  const append = (node) => { content.appendChild(node); return node; };
  const byId = (id) => document.getElementById(id);

  const handlers = {
    conduta(span) {
      const name = span.textContent.trim();
      log.conduta.push(name);
      if (condutasDisabled) {
        addDialog({ title: 'Condutas', message: 'Condutas desativadas enquanto não salvar a consulta.' });
        return;
      }
      if (name === 'Solicitação De Procedimentos' && !byId('SolicitacaoProcedimentos_Modal')) append(solicitacaoModal({ cid }));
      if (name === 'Prescrição' && !byId('PrescricaoMedicamento_Modal')) append(prescricaoModal());
    },
    pesquisar() { append(searchModal()); },
    buscar() {
      // Busca por nome, "contém", mínimo 3 letras (MAPA.md §10.1); sem acento-insensível, como no SGHx.
      const term = byId('inputPesquisaProcedimentoCompleto').value.trim().toUpperCase();
      log.searches.push(term);
      const found = term.length < 3 ? [] : searchRows.filter((r) => r.dsc.toUpperCase().includes(term));
      byId('gridResultadoPesquisaProcedimentoCompleto').innerHTML = searchRowsHtml(found);
    },
    sairPesquisa() { byId('modalPesquisaProcedimentoCompleto')?.remove(); },
    selecionar() {
      const search = byId('modalPesquisaProcedimentoCompleto');
      const checked = [...search.querySelectorAll('#gridResultadoPesquisaProcedimentoCompleto tr')]
        .filter((tr) => tr.querySelector('input[type=checkbox]').checked);
      if (!checked.length) {
        addDialog({ title: 'Selecione Registro', message: 'Nenhum registro selecionado' });
        return;
      }
      search.remove();
      const grid = byId('SolicitacaoProcedimentos_Modal').querySelector('tbody[data-bind*="ListaSolicitacaoProcedimentos"]');
      for (const tr of checked) {
        log.checkedInternal.push(Number(tr.dataset.codtabelasus));
        grid.appendChild(procedureRow(tr.dataset.dsctabelasus, tr.dataset.codtabelasus));
      }
    },
    observacao() {
      // Como no SGHx: a observação abre com o texto que a linha já tem.
      const box = append(observationModal());
      box.querySelector('textarea').value = selectedRow.dataset.fakeObservacao ?? '';
    },
    salvarObservacao() {
      const text = byId('ObservacaoProcedimentoModal').querySelector('textarea').value;
      selectedRow.dataset.fakeObservacao = text;
      selectedRow.querySelector('abbr').textContent = text ? `${text.substring(0, 10)}...` : text;
      byId('ObservacaoProcedimentoModal').remove();
    },
    inserirBasica() {
      log.inserts += 1;
      if (ignoredInserts > 0) { ignoredInserts -= 1; return; }
      if (opts.lateInsertMs) { timers.push(setTimeout(() => handlers.inserirBasicaAgora(), opts.lateInsertMs)); return; }
      handlers.inserirBasicaAgora();
    },
    inserirBasicaAgora() {
      const grid = byId('PrescricaoMedicamento_GridFarmaciaBasica');
      const last = grid.lastElementChild;
      if (!opts.allowBlankRows && last && !last.querySelector('abbr.posologia').textContent) {
        addDialog({ message: "Os campos 'Medicamento', 'Via Adm.', 'Qtd.' e 'Posologia' são obrigatórios." });
        return;
      }
      const tr = grid.appendChild(basicRow());
      dx.create('dxSelectBox', tr.querySelector('.comboMedicamento'), { valueExpr: 'CodMedicamento', displayExpr: 'DscMedicamento' });
    },
    inserirExterno() {
      const tr = byId('PrescricaoMedicamento_GridFarmaciaExterna').appendChild(externalRow());
      dx.create('dxSelectBox', tr.querySelector('.comboMedicamento'), { acceptCustomValue: true, displayExpr: 'DscMedicamento' });
      if (externalJustification) append(justificativaModal());
    },
    posologiaBasica(a) { posologiaTarget = a.closest('tr'); append(posologiaBasicaModal(posologiaInicial)); },
    salvarPosologiaBasica() {
      const text = byId('PosologiaMedicamentoModal').querySelector('textarea').value;
      posologiaTarget.querySelector('abbr.posologia').textContent = text;
      posologiaTarget.setAttribute('data-dsc-posologia-original', text);
      byId('PosologiaMedicamentoModal').remove();
    },
    posologiaExterna(a) { posologiaTarget = a.closest('tr'); append(posologiaExternaModal()); },
    salvarPosologiaExterna() {
      const text = byId('Posologia_Descricao').value;
      // Como no SGHx: a linha mostra a posologia abreviada e guarda o texto inteiro no atributo da tr.
      posologiaTarget.querySelector('abbr.posologiaExterno').textContent = text.length > 40 ? `${text.slice(0, 40)}...` : text;
      posologiaTarget.setAttribute('data-dsc-posologia-original-externo', text);
      byId('PosologiaModal').remove();
    },
    salvarRegistro(id) {
      log.saves.push(id);
      byId(id.replace(/Toolbar_Salvar$/, '_Modal'))?.remove();
    },
  };

  const routes = [
    ['span[data-bind*="ChamaConduta"]', (t) => handlers.conduta(t)],
    ['span.btn-pesquisar', () => handlers.pesquisar()],
    ['#PesquisaProcedimentoCompletoToolbar_Selecionar', () => handlers.selecionar()],
    ['#PesquisaProcedimentoCompletoToolbar_Pesquisar', () => handlers.buscar()],
    ['#PesquisaProcedimentoCompletoToolbar_Sair', () => handlers.sairPesquisa()],
    ['tr[data-bind*="selecionaProcedimento"]', (t) => { selectedRow = t; }],
    ['a[data-bind*="inserirObservacao"]', () => handlers.observacao()],
    ['#ObservacaoProcedimentoToolbar_Salvar', () => handlers.salvarObservacao()],
    ['#ObservacaoProcedimentoToolbar_Sair', () => byId('ObservacaoProcedimentoModal')?.remove()],
    ['#PrescricaoMedicamentoGridToolbar_Inserir', () => handlers.inserirBasica()],
    ['#PrescricaoMedicamentoExternoGridToolbar_Inserir', () => handlers.inserirExterno()],
    ['a.restricao', (t) => handlers.posologiaBasica(t)],
    ['#PosologiaMedicamentoModalToolbar_Salvar', () => handlers.salvarPosologiaBasica()],
    ['a.restricao_externo', (t) => handlers.posologiaExterna(t)],
    ['#PosologiaModalToolbar_Salvar', () => handlers.salvarPosologiaExterna()],
    ['#SolicitacaoProcedimentosToolbar_Salvar, #PrescricaoMedicamentoToolbar_Salvar', (t) => handlers.salvarRegistro(t.id)],
  ];

  const onClick = (ev) => {
    for (const [selector, fn] of routes) {
      const target = ev.target.closest?.(selector);
      if (target) {
        if (target.tagName === 'A') ev.preventDefault();
        fn(target);
      }
    }
  };
  document.addEventListener('click', onClick);

  const onChange = (ev) => {
    const input = ev.target;
    if (!input.matches?.(`input[data-bind="${CID_INPUT}"]`)) return;
    const dsc = input.closest('pesquisa-cid').querySelector('input[data-bind="value: DscCid"]');
    if (VALID_CID.test(input.value)) {
      dsc.value = 'DESCRICAO SINTETICA';
    } else if (input.value) {
      input.value = '';
      dsc.value = '';
      addDialog({ title: 'Atenção!', message: 'Código CID inválido.' });
    }
  };
  document.addEventListener('change', onChange);
  const onQuantity = (ev) => {
    if (rejectQuantity && ev.target.matches?.('input.quantidade, input.quantidadeExterno')) ev.target.value = '';
  };
  document.addEventListener('blur', onQuantity, true);

  /** Ponte falsa: grava no dxSelectBox e reage como a página (vias, tipo de controle, avisos). */
  const bridge = {
    calls: [],
    async request(type, payload) {
      bridge.calls.push({ type, payload });
      if (type !== 'setFieldValue') throw new Error(`Comando desconhecido: ${type}`);
      const target = document.querySelector(payload.selector);
      const widget = target?.closest('.dx-widget');
      const inst = widget && window.DevExpress.ui.dxSelectBox.getInstance(widget);
      if (!inst) throw new Error('widget não encontrado');
      const row = widget.closest('tr');
      if (row.closest('#PrescricaoMedicamento_GridFarmaciaBasica')) {
        const med = BASIC_PHARMACY[payload.value];
        if (!med) throw new Error(`Opção "${payload.value}" não existe em ".comboMedicamento"`);
        inst.option('value', payload.value);
        row.querySelector('.comboMedicamento input[type=text]').value = displayed[payload.value] ?? med.dsc;
        row.setAttribute('data-indtipocontrole', String(controlTypes[payload.value] ?? med.ctl));
        row.querySelector('select.comboViaAdm').innerHTML = viaOptions();
        if (medWarning) addDialog({ title: 'Aviso!', message: medWarning, error: true });
      } else {
        inst.option('value', payload.value);
        row.querySelector('.comboMedicamento input[type=text]').value = String(payload.value).toUpperCase();
        if (justificationOnChoose) content.appendChild(justificativaModal());
      }
      return { strategy: 'devextreme' };
    },
  };

  return {
    bridge,
    log,
    uninstall() {
      timers.forEach(clearTimeout);
      document.removeEventListener('click', onClick);
      document.removeEventListener('change', onChange);
      document.removeEventListener('blur', onQuantity, true);
      dx.uninstall();
      document.body.innerHTML = '';
    },
  };
}
