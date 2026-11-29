// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  parseMedication,
  MedicationParseError,
  TEST_MEDICATIONS,
  HOME_PRESCRIPTION_TEST,
} from '../../src/features/medication-admin/medications.js';

const HALOPERIDOL = '3607 | HALOPERIDOL 5MG/ML SOLUCAO INJETAVEL AMP 1 ML | IM | 1 | APLICAR 1 AMPOLA IM AGORA | 5';

describe('parseMedication: texto fixo → medicação', () => {
  it('lê código, nome, via, quantidade, posologia e tipo de controle', () => {
    // Act
    const med = parseMedication(HALOPERIDOL);

    // Assert
    expect(med).toEqual({
      code: 3607,
      name: 'HALOPERIDOL 5MG/ML SOLUCAO INJETAVEL AMP 1 ML',
      route: 'IM',
      quantity: 1,
      dosage: 'APLICAR 1 AMPOLA IM AGORA',
      controlType: 5,
    });
  });

  it('devolve objeto congelado (imutável)', () => {
    expect(Object.isFrozen(parseMedication(HALOPERIDOL))).toBe(true);
  });

  it.each([
    ['IV', 'EV'], ['ev', 'EV'], ['Endovenosa', 'EV'], ['VIA INTRAVENOSA', 'EV'],
    ['intramuscular', 'IM'], ['VIA ORAL', 'VO'], ['oral', 'VO'], ['subcutânea', 'SC'], ['VIA SUBCUTANEA', 'SC'],
  ])('aceita a via "%s" como %s', (text, route) => {
    expect(parseMedication(`163 | DICLOFENACO | ${text} | 1 | APLICAR | 1`).route).toBe(route);
  });

  it('ignora espaços extras e deixa nome e posologia em maiúsculas', () => {
    const med = parseMedication('  9303 |  dipirona   sodica 500 mg |vo|  2 | tomar 2 comprimidos agora  |  ');
    expect(med.name).toBe('DIPIRONA SODICA 500 MG');
    expect(med.dosage).toBe('TOMAR 2 COMPRIMIDOS AGORA');
    expect(med.quantity).toBe(2);
  });

  it('tipo de controle vazio vira 1 (comum)', () => {
    expect(parseMedication('9303 | DIPIRONA | VO | 2 | TOMAR | ').controlType).toBe(1);
  });

  it('código "-" vira null (medicamento externo, sem código da Farmácia Básica)', () => {
    expect(parseMedication('- | DIPIRONA 500MG | VO | 10 | TOMAR 1 CP | ').code).toBeNull();
  });

  it.each([
    ['campos a menos', '3607 | HALOPERIDOL | IM | 1 | APLICAR', /6 campos/],
    ['campos a mais', '3607 | HALOPERIDOL | IM | 1 | APLICAR | 5 | X', /6 campos/],
    ['código não numérico', 'ABC | HALOPERIDOL | IM | 1 | APLICAR | 5', /código/i],
    ['código zero', '0 | HALOPERIDOL | IM | 1 | APLICAR | 5', /código/i],
    ['nome vazio', '3607 |  | IM | 1 | APLICAR | 5', /nome/i],
    ['via desconhecida', '3607 | HALOPERIDOL | RETAL | 1 | APLICAR | 5', /via "RETAL"/i],
    ['quantidade zero', '3607 | HALOPERIDOL | IM | 0 | APLICAR | 5', /quantidade/i],
    ['quantidade fracionada', '3607 | HALOPERIDOL | IM | 1,5 | APLICAR | 5', /quantidade/i],
    ['quantidade acima de 99999', '3607 | HALOPERIDOL | IM | 100000 | APLICAR | 5', /quantidade/i],
    ['posologia vazia', '3607 | HALOPERIDOL | IM | 1 |   | 5', /posologia/i],
    ['posologia só com ponto', '3607 | HALOPERIDOL | IM | 1 | . | 5', /posologia/i],
    ['posologia longa demais', `3607 | HALOPERIDOL | IM | 1 | ${'A'.repeat(1025)} | 5`, /posologia/i],
    ['tipo de controle desconhecido', '3607 | HALOPERIDOL | IM | 1 | APLICAR | 3', /controle/i],
    ['tipo de controle não numérico', '3607 | HALOPERIDOL | IM | 1 | APLICAR | C1', /controle/i],
  ])('recusa %s com mensagem clara', (_caso, text, message) => {
    expect(() => parseMedication(text)).toThrow(MedicationParseError);
    expect(() => parseMedication(text)).toThrow(message);
  });

  it('recusa entrada que não é texto', () => {
    expect(() => parseMedication(null)).toThrow(MedicationParseError);
    expect(() => parseMedication(42)).toThrow(MedicationParseError);
  });
});

describe('TEST_MEDICATIONS: os 5 casos de teste da F1', () => {
  const byId = Object.fromEntries(TEST_MEDICATIONS.map((t) => [t.id, t]));

  it('tem exatamente os casos C1, antimicrobiano, IM, VO e SC', () => {
    expect(TEST_MEDICATIONS.map((t) => t.id)).toEqual(['c1', 'antimicrobiano', 'im', 'vo', 'sc']);
  });

  it('usa os medicamentos escolhidos no catálogo da Farmácia Básica', () => {
    expect(byId.c1.medication).toMatchObject({ code: 3607, route: 'IM', controlType: 5 });
    expect(byId.antimicrobiano.medication).toMatchObject({ code: 9164, route: 'IM', controlType: 6 });
    expect(byId.im.medication).toMatchObject({ code: 163, route: 'IM', controlType: 1 });
    expect(byId.vo.medication).toMatchObject({ code: 9303, route: 'VO', controlType: 1 });
    expect(byId.sc.medication).toMatchObject({ code: 9188, route: 'SC', controlType: 1 });
  });

  it('cada caso tem rótulo para o botão do painel e é imutável', () => {
    for (const t of TEST_MEDICATIONS) {
      expect(t.label).toMatch(/\S/);
      expect(Object.isFrozen(t)).toBe(true);
    }
    expect(Object.isFrozen(TEST_MEDICATIONS)).toBe(true);
  });
});

describe('HOME_PRESCRIPTION_TEST: prescrição domiciliar de teste (#59)', () => {
  it('é um item externo (sem código) por via oral', () => {
    expect(HOME_PRESCRIPTION_TEST.medication).toMatchObject({ code: null, route: 'VO' });
    expect(HOME_PRESCRIPTION_TEST.label).toMatch(/domiciliar/i);
    expect(HOME_PRESCRIPTION_TEST.medication.dosage).toMatch(/POR ATÉ 3 DIAS/);
  });
});
