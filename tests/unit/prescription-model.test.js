import { describe, it, expect } from 'vitest';
import { BASIC_PHARMACY, findBasicItem } from '../../src/core/prescription/pharmacy.js';
import {
  KITS_MAX, KIT_ITEMS_MAX, MEDICATIONS_MAX, validatePrescription,
} from '../../src/core/prescription/model.js';
import { EXAMPLE_KITS, EXAMPLE_MEDICATIONS } from '../../src/core/prescription/examples.js';

const local = (over = {}) => ({
  id: 'dipirona-ev', label: 'Dipirona EV', mode: 'local', code: 9697,
  name: 'DIPIRONA SODICA 500 MG/ML SOLUCAO INJETAVEL AMP. 2ML', route: 'EV', quantity: 1,
  dosage: 'APLICAR 1 AMPOLA EV AGORA', ...over,
});
const home = (over = {}) => ({
  id: 'dipirona-casa', label: 'Dipirona VO (casa)', mode: 'home', code: 0,
  name: 'DIPIRONA SODICA 500 MG COMPRIMIDO', route: 'VO', quantity: 12,
  dosage: 'TOMAR 1 COMPRIMIDO DE 6/6 HORAS SE DOR OU FEBRE', ...over,
});
const valid = (medications, kits = []) => validatePrescription({ medications, kits });
const messages = (errors) => errors.map((e) => e.message).join(' | ');

describe('lista da Farmácia Básica (lida do SGHx)', () => {
  it('tem os 238 itens com código único, nome exato e tipo de controle conhecido', () => {
    expect(BASIC_PHARMACY).toHaveLength(238);
    expect(new Set(BASIC_PHARMACY.map((i) => i.code)).size).toBe(238);
    for (const item of BASIC_PHARMACY) {
      expect(Object.keys(item).sort()).toEqual(['code', 'controlType', 'name']);
      expect([1, 2, 5, 6]).toContain(item.controlType);
    }
    expect(Object.isFrozen(BASIC_PHARMACY[0])).toBe(true);
  });

  it('guarda o nome como o SGHx mostra, com os espaços originais', () => {
    expect(findBasicItem(3626).name).toBe('METOCLOPRAMIDA10 MG');
    expect(findBasicItem(137).name).toBe('AMIODARONA  200 MG');
    expect(findBasicItem(3641).name).toBe('PREDNISONA 20 MG ');
    expect(findBasicItem(1)).toBeNull();
  });
});

describe('validatePrescription: medicamentos', () => {
  it('aceita um item de uso local com o nome exato do SGHx e um domiciliar', () => {
    expect(valid([local(), home()])).toEqual([]);
  });

  it('uso local: código fora da Farmácia Básica é recusado', () => {
    expect(messages(valid([local({ code: 1 })]))).toMatch(/não está na Farmácia Básica/);
  });

  it('uso local: nome diferente do SGHx (mesmo só em espaço ou caixa) é recusado', () => {
    expect(messages(valid([local({ name: 'DIPIRONA SODICA 500 MG/ML SOLUCAO INJETAVEL AMP 2ML' })]))).toMatch(/nome exato/);
    expect(messages(valid([local({ code: 3626, name: 'METOCLOPRAMIDA 10 MG' })]))).toMatch(/METOCLOPRAMIDA10 MG/);
  });

  it('domiciliar: sem código (0) e com nome de 3 a 120 caracteres', () => {
    expect(messages(valid([home({ code: 9303 })]))).toMatch(/domiciliar não usa código/);
    expect(messages(valid([home({ name: 'AB' })]))).toMatch(/Nome/);
    expect(messages(valid([home({ name: 'A'.repeat(121) })]))).toMatch(/Nome/);
  });

  it.each([
    ['via desconhecida', { route: 'RETAL' }, /Via/],
    ['quantidade zero', { quantity: 0 }, /Quantidade/],
    ['quantidade fracionada', { quantity: 1.5 }, /Quantidade/],
    ['quantidade acima da máscara do SGHx', { quantity: 100000 }, /Quantidade/],
    ['posologia vazia', { dosage: '  ' }, /Posologia/],
    ['posologia só com o ponto padrão do SGHx', { dosage: ' . ' }, /Posologia/],
    ['posologia longa demais', { dosage: 'A'.repeat(1025) }, /Posologia/],
    ['posologia em minúsculas', { dosage: 'tomar 1 comprimido' }, /maiúsculas/],
    ['rótulo vazio', { label: ' ' }, /Rótulo/],
    ['rótulo longo', { label: 'A'.repeat(41) }, /Rótulo/],
    ['destino desconhecido', { mode: 'central' }, /Destino/],
    ['id fora do padrão', { id: 'Dipirona EV' }, /Identificador/],
    ['texto com quebra de linha', { label: 'Dipirona\nEV' }, /caracteres/],
    ['separador de linha Unicode', { dosage: 'TOMAR\u2028AGORA' }, /caracteres/],
    ['caractere invisível', { label: 'Dipi\u200brona' }, /caracteres/],
    ['inversão de direção do texto', { dosage: '\u202eAROGA' }, /caracteres/],
    ['espaço sobrando nas pontas', { label: ' Dipirona ' }, /espaço/],
  ])('recusa %s', (_caso, over, expected) => {
    expect(messages(valid([home(over)]))).toMatch(expected);
  });

  it('recusa campo a mais ou faltando (nada além do previsto vai para o storage)', () => {
    expect(messages(valid([{ ...home(), paciente: 'x' }]))).toMatch(/campos/);
    const { dosage, ...semPosologia } = home();
    expect(messages(valid([semPosologia]))).toMatch(/campos/);
  });

  it('recusa identificador repetido e lista grande demais', () => {
    expect(messages(valid([home(), home()]))).toMatch(/repetido/);
    const many = Array.from({ length: MEDICATIONS_MAX + 1 }, (_, i) => home({ id: `m${i}` }));
    expect(messages(valid(many))).toMatch(new RegExp(`${MEDICATIONS_MAX}`));
  });

  it('recusa o mesmo medicamento duas vezes com ids diferentes (código no uso local, nome no domiciliar)', () => {
    expect(messages(valid([local(), local({ id: 'outra-dipirona' })]))).toMatch(/já está na lista/);
    expect(messages(valid([home(), home({ id: 'outra-dipirona' })]))).toMatch(/já está na lista/);
    expect(valid([local(), home({ name: local().name })])).toEqual([]);
  });

  it('o erro aponta o caminho do item', () => {
    const [error] = valid([home(), home({ id: 'outro', quantity: 0 })]);
    expect(error.path).toBe('prescription.medications.1.quantity');
  });
});

describe('validatePrescription: kits', () => {
  const kit = (over = {}) => ({ id: 'dor', label: 'Dor', items: ['dipirona-ev', 'dipirona-casa'], ...over });

  it('aceita um kit que aponta para medicamentos da lista', () => {
    expect(valid([local(), home()], [kit()])).toEqual([]);
  });

  it('recusa item que não existe, item repetido, kit vazio e kit grande demais', () => {
    expect(messages(valid([local()], [kit()]))).toMatch(/dipirona-casa/);
    expect(messages(valid([local()], [kit({ items: ['dipirona-ev', 'dipirona-ev'] })]))).toMatch(/repetido/);
    expect(messages(valid([local()], [kit({ items: [] })]))).toMatch(/ao menos um/);
    const items = Array.from({ length: KIT_ITEMS_MAX + 1 }, (_, i) => `m${i}`);
    const meds = items.map((id) => home({ id }));
    expect(messages(valid(meds, [kit({ items })]))).toMatch(new RegExp(`${KIT_ITEMS_MAX}`));
  });

  it('recusa kit com id repetido, rótulo vazio ou campo a mais, e kits demais', () => {
    expect(messages(valid([local(), home()], [kit(), kit()]))).toMatch(/repetido/);
    expect(messages(valid([local(), home()], [kit({ label: '' })]))).toMatch(/Rótulo/);
    expect(messages(valid([local(), home()], [{ ...kit(), cor: 'azul' }]))).toMatch(/campos/);
    const kits = Array.from({ length: KITS_MAX + 1 }, (_, i) => kit({ id: `k${i}` }));
    expect(messages(valid([local(), home()], kits))).toMatch(new RegExp(`${KITS_MAX}`));
  });

  it('valor que não é lista de objetos vira erro, não exceção', () => {
    expect(messages(validatePrescription({ medications: 'x', kits: [] }))).toMatch(/lista/);
    expect(messages(validatePrescription({ medications: [null], kits: [] }))).toMatch(/campos/);
  });
});

describe('exemplos (padrão até o médico montar a lista dele)', () => {
  it('5 medicamentos de exemplo válidos: 3 de uso local e 2 domiciliares', () => {
    expect(valid(EXAMPLE_MEDICATIONS, EXAMPLE_KITS)).toEqual([]);
    expect(EXAMPLE_MEDICATIONS).toHaveLength(5);
    expect(EXAMPLE_MEDICATIONS.filter((m) => m.mode === 'local')).toHaveLength(3);
    expect(EXAMPLE_MEDICATIONS.filter((m) => m.mode === 'home')).toHaveLength(2);
  });

  it('todo item de uso local de exemplo tem o nome exato do SGHx', () => {
    for (const med of EXAMPLE_MEDICATIONS.filter((m) => m.mode === 'local')) {
      expect(findBasicItem(med.code)?.name).toBe(med.name);
    }
  });

  it('tem kits de exemplo que só armam itens da lista', () => {
    expect(EXAMPLE_KITS.length).toBeGreaterThan(0);
    expect(Object.isFrozen(EXAMPLE_KITS)).toBe(true);
  });
});
