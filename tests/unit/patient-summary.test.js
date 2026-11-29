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
  medicalRecord: '782657',
  address: Object.freeze({ street: 'RUA SINTETICA', number: '100', complement: 'AP 1', district: 'BAIRRO TESTE', city: 'CIDADE TESTE / SP', formatted: 'RUA SINTETICA, 100 AP 1 - BAIRRO TESTE - CIDADE TESTE / SP' }),
  phones: Object.freeze({ cell: '11900000000', landline: '1130000000', home: null }),
  entry: Object.freeze({ date: '29/11/2026', time: '15:34' }),
  cid: Object.freeze({ code: 'X000', description: 'DESCRICAO TESTE' }),
});

const rowsByKey = (patient) => Object.fromEntries(buildSummary(patient).map((row) => [row.key, row]));

describe('buildSummary', () => {
  it('tem exatamente as seis linhas da issue, nesta ordem', () => {
    expect(buildSummary(PATIENT).map((row) => row.key)).toEqual(['name', 'ageBirth', 'sex', 'susCard', 'cid', 'entry']);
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
