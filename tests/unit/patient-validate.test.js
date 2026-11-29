import { describe, it, expect } from 'vitest';
import { SYSTEM_LABELS, validateName, validatePatient } from '../../src/features/patient-data/validate.js';

/*
 * validateName(nome) → { valid: true, error: null } ou { valid: false, error: '<mensagem em português>' }.
 * Recusa nome vazio e rótulos do sistema (texto de tela que pode ser lido no lugar do nome), sem
 * diferenciar maiúsculas, acentos nem espaços nas pontas. Só recusa o rótulo inteiro: um nome que
 * contém "PACIENTE" no meio é válido.
 */
describe('SYSTEM_LABELS', () => {
  it('é uma lista congelada e não vazia, com os rótulos mais comuns', () => {
    expect(Object.isFrozen(SYSTEM_LABELS)).toBe(true);
    expect(SYSTEM_LABELS.length).toBeGreaterThan(0);
    expect(SYSTEM_LABELS).toEqual(expect.arrayContaining(['PACIENTE', 'NOME']));
  });

  it.each(SYSTEM_LABELS)('rejeita o rótulo "%s"', (label) => {
    expect(validateName(label)).toMatchObject({ valid: false });
  });
});

describe('validateName: rejeita', () => {
  it.each([
    ['rótulo em minúsculas e com espaços', '  paciente  '],
    ['rótulo com acento', 'Usuário'],
    ['Consulta Médica', 'Consulta Médica'],
    ['Nome do Paciente', 'Nome do Paciente'],
    ['string vazia', ''],
    ['só espaços', '   '],
    ['null', null],
    ['undefined', undefined],
    ['número', 782657],
    ['só dígitos', '12345'],
    ['uma letra só', 'A'],
  ])('%s', (_caso, nome) => {
    const result = validateName(nome);
    expect(result.valid).toBe(false);
    expect(result.error).toEqual(expect.any(String));
    expect(result.error.length).toBeGreaterThan(0);
  });
});

describe('validateName: aceita', () => {
  it.each(['PACIENTE SINTETICO', 'Maria Sintetica da Silva', "ANA D'AVILA TESTE", 'JOAO-PEDRO TESTE', 'JOSÉ TESTE'])('"%s"', (nome) => {
    expect(validateName(nome)).toEqual({ valid: true, error: null });
  });

  it('a mensagem de erro não repete o nome recebido', () => {
    expect(validateName('NOME DE TESTE 123').error ?? '').not.toContain('NOME DE TESTE 123');
  });
});

describe('validatePatient: só o nome impede de guardar', () => {
  const base = { name: 'PACIENTE SINTETICO', birthDate: '17/05/1990', susCard: '700000000000001' };

  it('paciente completo é válido e não bloqueia', () => {
    expect(validatePatient(base)).toMatchObject({ valid: true, blocking: false, errors: {} });
  });

  it.each(['Paciente', 'NOME', 'Consulta Médica', '', '   ', null])('nome %j bloqueia', (name) => {
    const result = validatePatient({ ...base, name });
    expect(result.blocking).toBe(true);
    expect(result.errors.name).toEqual(expect.any(String));
  });

  it('Cartão SUS ou nascimento fora do formato são erros, mas não bloqueiam', () => {
    const result = validatePatient({ ...base, susCard: '123', birthDate: '1990-05-17' });
    expect(result.valid).toBe(false);
    expect(result.blocking).toBe(false);
    expect(Object.keys(result.errors).sort()).toEqual(['birthDate', 'susCard']);
  });

  it('o resultado é congelado', () => {
    const result = validatePatient(base);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.errors)).toBe(true);
  });
});
