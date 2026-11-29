import { describe, it, expect } from 'vitest';
import { buildSummary } from '../../src/features/patient-data/summary.js';

/*
 * buildSummary(paciente) → lista congelada de { key, label, value } para o painel, só com o que a #16
 * pede: nome, idade/nascimento, sexo, Cartão SUS, CID e entrada. Mãe, endereço, telefones e CPF ficam
 * na sessão e nunca entram no resumo.
 */
const PATIENT = Object.freeze({
  userCode: 782657,
  attendanceNumber: 1001,
  attendanceSeq: 3,
  name: 'PACIENTE SINTETICO',
  socialName: 'NOME SOCIAL SINTETICO',
  motherName: 'MAE SINTETICA',
  birthDate: '17/05/1990',
  age: 36,
  sex: 'M',
  susCard: '700000000000001',
  cpf: '00000000019',
  address: Object.freeze({ street: 'RUA SINTETICA', number: '100', complement: 'AP 1', district: 'BAIRRO TESTE', city: 'CIDADE TESTE / SP', formatted: 'RUA SINTETICA, 100 AP 1 - BAIRRO TESTE - CIDADE TESTE / SP' }),
  phones: Object.freeze({ cell: '11900000000', landline: '1130000000', home: null }),
  entry: Object.freeze({ date: '29/11/2026', time: '15:34' }),
  cid: Object.freeze({ code: 'X000', description: 'DESCRICAO TESTE' }),
  vitals: Object.freeze({
    bloodPressure: Object.freeze({ systolic: 120, diastolic: 80 }),
    temperature: 36.5,
    heartRate: 88,
    respiratoryRate: 18,
    oxygenSaturation: 97,
    glucose: 95,
    weightKg: 22,
    heightM: 1.1,
  }),
});

const rowsByKey = (patient) => Object.fromEntries(buildSummary(patient).map((row) => [row.key, row]));

describe('buildSummary', () => {
  it('tem as linhas da issue mais o peso, nesta ordem', () => {
    expect(buildSummary(PATIENT).map((row) => row.key)).toEqual(['name', 'ageBirth', 'sex', 'weight', 'susCard', 'cid', 'entry']);
  });

  it('cada linha tem rótulo e valor em texto, e a lista é congelada', () => {
    const rows = buildSummary(PATIENT);
    expect(Object.isFrozen(rows)).toBe(true);
    for (const row of rows) {
      expect(row.label).toEqual(expect.any(String));
      expect(row.value).toEqual(expect.any(String));
    }
  });

  it('formata cada campo para leitura', () => {
    const rows = rowsByKey(PATIENT);
    expect(rows.name.value).toBe('PACIENTE SINTETICO');
    expect(rows.ageBirth.value).toBe('36 anos · 17/05/1990');
    expect(rows.sex.value).toBe('Masculino');
    expect(rows.weight.value).toBe('22 kg');
    expect(rows.susCard.value).toBe('700000000000001');
    expect(rows.cid.value).toContain('DESCRICAO TESTE');
    expect(rows.entry.value).toBe('29/11/2026 15:34');
  });

  it('sexo F vira Feminino', () => {
    expect(rowsByKey({ ...PATIENT, sex: 'F' }).sex.value).toBe('Feminino');
  });

  it('CID ainda não informado aparece como tal', () => {
    expect(rowsByKey({ ...PATIENT, cid: null }).cid.value).toMatch(/ainda não informado/i);
  });

  it('entrada desconhecida aparece como não informada', () => {
    expect(rowsByKey({ ...PATIENT, entry: null }).entry.value).toMatch(/^(—|não informad)/i);
  });

  it('mostra o peso com vírgula e "—" sem peso', () => {
    expect(rowsByKey({ ...PATIENT, vitals: { ...PATIENT.vitals, weightKg: 7.5 } }).weight.value).toBe('7,5 kg');
    expect(rowsByKey({ ...PATIENT, vitals: { ...PATIENT.vitals, weightKg: null } }).weight.value).toBe('—');
    expect(rowsByKey({ ...PATIENT, vitals: undefined }).weight.value).toBe('—');
  });

  it('mostra o peso com no máximo 1 casa, com vírgula', () => {
    const peso = (weightKg) => rowsByKey({ ...PATIENT, vitals: { ...PATIENT.vitals, weightKg } }).weight.value;
    expect(peso(7.6)).toBe('7,6 kg');
    expect(peso(22)).toBe('22 kg');
    expect(peso(7.55)).toBe('7,6 kg');
    expect(peso(12.34)).toBe('12,3 kg');
  });

  it('o peso guardado com 3 casas aparece arredondado a 1 casa só na exibição', () => {
    const peso = (weightKg) => rowsByKey({ ...PATIENT, vitals: { ...PATIENT.vitals, weightKg } }).weight.value;
    expect(peso(3.455)).toBe('3,5 kg');
    expect(peso(0.85)).toBe('0,9 kg');
    expect(peso(22.0)).toBe('22 kg');
    expect(PATIENT.vitals.weightKg).toBe(22); // o dado da sessão não é tocado
  });

  it('não mostra os demais sinais vitais', () => {
    const text = JSON.stringify(buildSummary(PATIENT));
    for (const hidden of ['120', '36,5', '36.5', '88', '97', '1,1 m']) expect(text).not.toContain(hidden);
  });

  it('não vaza mãe, endereço, telefones, CPF nem prontuário', () => {
    const text = JSON.stringify(buildSummary(PATIENT));
    for (const secret of ['MAE SINTETICA', 'RUA SINTETICA', 'BAIRRO TESTE', '11900000000', '1130000000', '00000000019', 'NOME SOCIAL']) {
      expect(text).not.toContain(secret);
    }
  });

  it('não altera o paciente recebido', () => {
    const before = JSON.stringify(PATIENT);
    buildSummary(PATIENT);
    expect(JSON.stringify(PATIENT)).toBe(before);
  });
});

describe('buildSummary: falha ao ler o Histórico', () => {
  const sem = { ...PATIENT, entry: null };
  const entryOf = (patient, options) => Object.fromEntries(buildSummary(patient, options).map((row) => [row.key, row])).entry.value;

  it('entrada nula e sem falha: "—" (paciente sem acolhimento)', () => {
    expect(entryOf(sem)).toBe('—');
    expect(entryOf(sem, { entryFailed: false })).toBe('—');
  });

  it('entrada nula com falha da leitura: diz que não foi possível ler o Histórico', () => {
    expect(entryOf(sem, { entryFailed: true })).toBe('não foi possível ler o Histórico');
  });

  it('com entrada, a falha não muda nada', () => {
    expect(entryOf(PATIENT, { entryFailed: true })).toBe('29/11/2026 15:34');
  });
});
