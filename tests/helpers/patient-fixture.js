import { loadFixture } from './load-fixture.js';

/** Valores com cara de dado pessoal: fora do HTML (a trava de privacidade os recusaria), só aqui, inventados. */
export const FAKE_SUS = 700000000000001;
export const FAKE_CPF = '00000000019 ';

const PAINEL = '.PainelDadosUsuario';
const CONTAINER = '#Consulta_Container';

function patchModel(selector, patch) {
  const el = document.querySelector(selector);
  const model = JSON.parse(el.getAttribute('data-model'));
  const next = { ...model, ...patch, ...(patch.Atendimento ? { Atendimento: { ...model.Atendimento, ...patch.Atendimento } } : {}) };
  el.setAttribute('data-model', JSON.stringify(next));
}

const principalFieldset = () =>
  [...document.querySelectorAll('#Consulta_Modal legend')].find((l) => l.textContent.trim() === 'Diagnóstico Principal').closest('fieldset');

const cidInput = (label) =>
  [...principalFieldset().querySelectorAll('label')].find((l) => l.textContent.trim() === label).closest('div').querySelector('input');

/** Preenche (ou limpa, com '') o input de um sinal vital da aba Objetivo, achado pelo texto do label. */
export function setVital(label, value) {
  const found = [...document.querySelectorAll('#Consulta_Modal label')].find((l) => l.textContent.trim() === label);
  found.closest('div').querySelector('input').value = value;
}

/** Remove o bloco de um sinal vital (label e input), como se a tela não o tivesse. */
export function removeVital(label) {
  const found = [...document.querySelectorAll('#Consulta_Modal label')].find((l) => l.textContent.trim() === label);
  found.closest('div').remove();
}

/** Muda o `data-model` do painel do paciente (como o Knockout faria ao trocar de paciente). */
export const patchPainel = (patch) => patchModel(PAINEL, patch);
/** Muda o `data-model` do #Consulta_Container; `Atendimento` é mesclado. */
export const patchContainer = (patch) => patchModel(CONTAINER, patch);

/** Preenche (ou limpa, com '') o Diagnóstico Principal da aba Avaliação, como depois de salvar o CID. */
export function setCid(code, description) {
  cidInput('CID10').value = code;
  cidInput('Categoria/SubCategoria').value = description;
}

/**
 * Carrega tests/fixtures/paciente-consulta.html já com Cartão SUS e CPF sintéticos.
 * `painel`, `container` e `cid` ({ code, description }) ajustam a variante do teste.
 */
export function loadPatientFixture({ painel = {}, container = {}, cid } = {}) {
  loadFixture('paciente-consulta');
  patchPainel({ NumCartaoNacional: FAKE_SUS, NumCpf: FAKE_CPF, ...painel });
  patchContainer(container);
  if (cid) setCid(cid.code, cid.description);
  return document.body;
}
