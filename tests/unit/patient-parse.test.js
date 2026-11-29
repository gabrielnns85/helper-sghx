import { describe, it, expect, afterEach } from 'vitest';
import { clearFixture } from '../helpers/load-fixture.js';
import { FAKE_CPF, FAKE_SUS, loadPatientFixture } from '../helpers/patient-fixture.js';
import { parsePatient } from '../../src/features/patient-data/parse.js';

/*
 * parsePatient(root) lê as telas do atendimento (painel do paciente, #Consulta_Container e aba Avaliação)
 * e devolve o paciente congelado, ou null quando não dá para confiar nos dados (sem painel, sem
 * atendimento ou nome inválido). Só lê: não altera o DOM.
 */
afterEach(clearFixture);

const read = (options) => {
  loadPatientFixture(options);
  return parsePatient(document);
};

describe('parsePatient: identificação', () => {
  it('extrai todos os campos da consulta completa', () => {
    expect(read()).toEqual({
      userCode: 782657,
      attendanceNumber: 1001,
      attendanceSeq: 3,
      name: 'PACIENTE SINTETICO',
      socialName: 'NOME SOCIAL SINTETICO',
      motherName: 'MAE SINTETICA',
      birthDate: '17/05/1990',
      age: 36,
      ageText: '36 anos',
      sex: 'M',
      susCard: String(FAKE_SUS),
      cpf: FAKE_CPF.trim(),
      medicalRecord: '782657',
      address: {
        street: 'RUA SINTETICA',
        number: '100',
        complement: 'AP 1',
        district: 'BAIRRO TESTE',
        city: 'CIDADE TESTE / SP',
        formatted: 'RUA SINTETICA, 100 AP 1 - BAIRRO TESTE - CIDADE TESTE / SP',
      },
      phones: { cell: '11900000000', landline: '1130000000', home: null },
      entry: { date: '29/11/2026', time: '15:34' },
      cid: { code: 'X000', description: 'DESCRICAO TESTE' },
    });
  });

  it('guarda a data de nascimento sem a hora (dd/mm/aaaa)', () => {
    expect(read({ painel: { DtNascimento: '03/01/2001 13:45:59' } }).birthDate).toBe('03/01/2001');
  });

  it('usa o sexo do painel e, sem ele, o do atendimento', () => {
    expect(read({ painel: { TpSexo: 'F' } }).sex).toBe('F');
    expect(read({ painel: { TpSexo: '' }, container: { Atendimento: { TipoSexo: 'F' } } }).sex).toBe('F');
  });

  it('converte o Cartão SUS (número no data-model) em texto e tira os espaços do CPF', () => {
    const patient = read();
    expect(patient.susCard).toBe('700000000000001');
    expect(patient.cpf).toBe('00000000019');
  });

  it('deixa o nome social e a mãe como null quando vêm vazios', () => {
    const patient = read({ painel: { NomOficialSocial: '', NomMae: null } });
    expect(patient.socialName).toBeNull();
    expect(patient.motherName).toBeNull();
  });
});

describe('parsePatient: telefones', () => {
  it('tira o rótulo, os espaços e a pontuação, deixando só os dígitos', () => {
    const patient = read({
      painel: { TelefonesUsuarioCel: 'CEL:(11)900000000 ', TelefonesUsuarioTel: ' TEL:(11)30000000', TelefonesUsuarioTelDom: 'DOM:(11)20000000  ' },
    });
    expect(patient.phones).toEqual({ cell: '11900000000', landline: '1130000000', home: '1120000000' });
  });

  it('telefone vazio ou só com espaço vira null', () => {
    const patient = read({ painel: { TelefonesUsuarioCel: ' ', TelefonesUsuarioTel: '', TelefonesUsuarioTelDom: null } });
    expect(patient.phones).toEqual({ cell: null, landline: null, home: null });
  });
});

describe('parsePatient: data e hora de entrada', () => {
  it('junta a hora de Hr.Entrada com a data de DataInicioConsulta', () => {
    expect(read().entry).toEqual({ date: '29/11/2026', time: '15:34' });
  });

  it('entrada antes da meia-noite e consulta depois: a data é a do dia anterior', () => {
    const entrada = read({
      container: {
        DataInicioConsulta: '30/11/2026 00:10:00',
        Atendimento: { NomUsuario: 'PACIENTE SINTETICO - 36 ANO(S) - Hr.Entrada: 23:50 - Espera: 00:20:00' },
      },
    }).entry;
    expect(entrada).toEqual({ date: '29/11/2026', time: '23:50' });
  });

  it('a virada de mês também volta um dia', () => {
    const entrada = read({
      container: {
        DataInicioConsulta: '01/12/2026 00:05:00',
        Atendimento: { NomUsuario: 'PACIENTE SINTETICO - 36 ANO(S) - Hr.Entrada: 23:59 - Espera: 00:06:00' },
      },
    }).entry;
    expect(entrada).toEqual({ date: '30/11/2026', time: '23:59' });
  });

  it('sem Hr.Entrada no nome do atendimento, a entrada é null', () => {
    const patient = read({ container: { Atendimento: { NomUsuario: 'PACIENTE SINTETICO - 36 ANO(S) - Atendido por MEDICO TESTE' } } });
    expect(patient.entry).toBeNull();
  });
});

describe('parsePatient: CID do Diagnóstico Principal (aba Avaliação)', () => {
  it('guarda o código e só o trecho depois da barra', () => {
    expect(read().cid).toEqual({ code: 'X000', description: 'DESCRICAO TESTE' });
  });

  it('com mais de uma barra, vale o trecho depois da última', () => {
    const cid = read({ cid: { code: 'X000', description: 'CATEGORIA / SUBCATEGORIA / DESCRICAO FINAL' } }).cid;
    expect(cid.description).toBe('DESCRICAO FINAL');
  });

  it('sem barra, guarda o texto inteiro', () => {
    expect(read({ cid: { code: 'X000', description: 'DESCRICAO SEM BARRA' } }).cid.description).toBe('DESCRICAO SEM BARRA');
  });

  it('ignora espaços nas pontas', () => {
    expect(read({ cid: { code: ' X000 ', description: '  CATEGORIA TESTE /  DESCRICAO TESTE  ' } }).cid).toEqual({
      code: 'X000',
      description: 'DESCRICAO TESTE',
    });
  });

  it('antes de salvar o CID (campos vazios) o cid é null', () => {
    expect(read({ cid: { code: '', description: '' } }).cid).toBeNull();
  });

  it('só com o código, guarda a descrição como null', () => {
    expect(read({ cid: { code: 'X000', description: '' } }).cid).toEqual({ code: 'X000', description: null });
  });

  it('lê só o Diagnóstico Principal: ignora secundários e oncológico', () => {
    const { cid } = read();
    expect(JSON.stringify(cid)).not.toMatch(/OUTRA|Y999/);
  });

  it('sem o fieldset do Diagnóstico Principal na tela, o cid é null', () => {
    loadPatientFixture();
    const legend = [...document.querySelectorAll('legend')].find((l) => l.textContent.trim() === 'Diagnóstico Principal');
    legend.closest('fieldset').remove();
    expect(parsePatient(document).cid).toBeNull();
  });
});

describe('parsePatient: telas incompletas (campo que não existe fica null, nunca lança)', () => {
  it('sem o painel do paciente, os dados da pessoa ficam null', () => {
    loadPatientFixture();
    document.querySelector('.PainelDadosUsuario').remove();
    expect(parsePatient(document)).toMatchObject({ name: null, susCard: null, birthDate: null, motherName: null });
  });

  it('sem o #Consulta_Container, atendimento e entrada ficam null', () => {
    loadPatientFixture();
    document.querySelector('#Consulta_Container').remove();
    expect(parsePatient(document)).toMatchObject({ attendanceNumber: null, attendanceSeq: null, entry: null, cid: null });
  });

  it('data-model com JSON inválido não lança e deixa o nome null', () => {
    loadPatientFixture();
    document.querySelector('.PainelDadosUsuario').setAttribute('data-model', '{quebrado');
    expect(parsePatient(document).name).toBeNull();
  });

  it('em tela sem consulta (fila) tudo fica null', () => {
    document.body.innerHTML = '<select id="Fila_CodAgrupamento"></select>';
    expect(parsePatient(document)).toMatchObject({ name: null, userCode: null, entry: null, cid: null });
  });

  it('o nome lido vem como está na tela, a validação é de validatePatient (ver patient-validate)', () => {
    expect(read({ painel: { NomUsuario: 'Paciente' } }).name).toBe('Paciente');
  });
});

describe('parsePatient: imutabilidade e somente leitura', () => {
  it('devolve o paciente e os objetos internos congelados', () => {
    const patient = read();
    for (const value of [patient, patient.address, patient.phones, patient.entry, patient.cid]) {
      expect(Object.isFrozen(value)).toBe(true);
    }
  });

  it('não altera o DOM nem os data-model', () => {
    loadPatientFixture();
    const before = document.body.innerHTML;
    parsePatient(document);
    expect(document.body.innerHTML).toBe(before);
  });

  it('duas leituras seguidas dão objetos iguais e independentes', () => {
    loadPatientFixture();
    const a = parsePatient(document);
    const b = parsePatient(document);
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
  });
});
