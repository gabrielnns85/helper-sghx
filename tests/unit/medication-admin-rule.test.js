// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { needsPrescription, resolveControlType } from '../../src/features/medication-admin/prescription-rule.js';
import { procedureFor, PROCEDURES, GENERIC_PROCEDURE } from '../../src/features/medication-admin/procedures.js';

describe('needsPrescription: controlados e antimicrobianos exigem prescrição de Uso Local', () => {
  it.each([
    [5, 'controlado'],
    [6, 'antimicrobiano'],
    [2, 'antimicrobiano'],
  ])('tipo %s → exige (%s)', (type, reason) => {
    expect(needsPrescription(type)).toEqual({ required: true, reason });
  });

  it.each([[1], [null], [undefined]])('tipo %s → não exige', (type) => {
    expect(needsPrescription(type)).toEqual({ required: false, reason: null });
  });

  it('aceita o tipo como texto, como vem do atributo da tela', () => {
    expect(needsPrescription('5')).toEqual({ required: true, reason: 'controlado' });
    expect(needsPrescription('1')).toEqual({ required: false, reason: null });
  });

  it('tipo desconhecido não exige, mas fica marcado como desconhecido', () => {
    expect(needsPrescription(3)).toEqual({ required: false, reason: null, unknown: true });
    expect(needsPrescription('abc')).toEqual({ required: false, reason: null, unknown: true });
  });
});

describe('resolveControlType: a tela manda sobre o texto fixo', () => {
  it('sem valor na tela usa o do texto fixo', () => {
    expect(resolveControlType(5, null)).toEqual({ type: 5, source: 'fixed', mismatch: false });
    expect(resolveControlType(5, '')).toEqual({ type: 5, source: 'fixed', mismatch: false });
  });

  it('com valor na tela usa o da tela', () => {
    expect(resolveControlType(5, '5')).toEqual({ type: 5, source: 'screen', mismatch: false });
  });

  it('marca divergência entre a tela e o texto fixo', () => {
    expect(resolveControlType(1, '6')).toEqual({ type: 6, source: 'screen', mismatch: true });
  });
});

describe('procedureFor: procedimento pela via', () => {
  it.each([
    ['EV', '0301100195'],
    ['IM', '0301100209'],
    ['VO', '0301100217'],
    ['SC', '0301100225'],
  ])('via %s → %s', (route, sigtap) => {
    expect(procedureFor([route]).sigtap).toBe(sigtap);
  });

  it('mesma via repetida continua sendo a da via', () => {
    expect(procedureFor(['IM', 'IM'])).toBe(PROCEDURES.IM);
  });

  it.each([
    ['vias diferentes', ['IM', 'VO']],
    ['nenhuma via', []],
    ['via sem procedimento próprio', ['XX']],
  ])('%s → genérico 0301100012', (_caso, routes) => {
    expect(procedureFor(routes)).toBe(GENERIC_PROCEDURE);
    expect(GENERIC_PROCEDURE.sigtap).toBe('0301100012');
  });

  it('cada procedimento traz a descrição exata da pesquisa do SGHx', () => {
    expect(PROCEDURES.IM.description).toBe('ADMINISTRACAO DE MEDICAMENTOS POR VIA INTRAMUSCULAR');
    expect(PROCEDURES.SC.description).toBe('ADMINISTRACAO DE MEDICAMENTOS POR VIA SUBCUTANEA (SC)');
    expect(GENERIC_PROCEDURE.description).toBe('ADMINISTRACAO DE MEDICAMENTOS NA ATENCAO ESPECIALIZADA.');
    expect(Object.isFrozen(PROCEDURES)).toBe(true);
  });
});
