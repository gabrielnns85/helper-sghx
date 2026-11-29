import { describe, it, expect, afterEach } from 'vitest';
import { clearFixture } from '../helpers/load-fixture.js';
import { loadPatientFixture, removeVital, setVital } from '../helpers/patient-fixture.js';
import { readVitals } from '../../src/features/patient-data/vitals.js';

/*
 * readVitals(root) lê os sinais vitais e o peso da aba Objetivo (inputs sem id, achados pelo texto do
 * label) e devolve um objeto congelado com números JS. Vazio, inválido ou implausível → null; nunca lança.
 * A aba Objetivo fica oculta na consulta complementar, mas os inputs continuam no DOM e são lidos.
 */
afterEach(clearFixture);

const ALL_NULL = {
  bloodPressure: null,
  temperature: null,
  heartRate: null,
  respiratoryRate: null,
  oxygenSaturation: null,
  glucose: null,
  weightKg: null,
  heightM: null,
};

const read = () => readVitals(document);

describe('readVitals: conversões', () => {
  it('lê todos os sinais da fixture (aba oculta) como números', () => {
    loadPatientFixture();
    expect(read()).toEqual({
      bloodPressure: { systolic: 120, diastolic: 80 },
      temperature: 36.5,
      heartRate: 88,
      respiratoryRate: 18,
      oxygenSaturation: 97,
      glucose: 95,
      weightKg: 22,
      heightM: 1.1,
    });
  });

  it('inclui a glicemia, mas não a massa corporal', () => {
    loadPatientFixture();
    const keys = Object.keys(read());
    expect(keys).toContain('glucose');
    expect(keys).not.toContain('bodyMass');
    expect(keys.sort()).toEqual(Object.keys(ALL_NULL).sort());
  });

  it('o objeto e a pressão são congelados', () => {
    loadPatientFixture();
    const vitals = read();
    expect(Object.isFrozen(vitals)).toBe(true);
    expect(Object.isFrozen(vitals.bloodPressure)).toBe(true);
  });

  // Peso: precisão da tela (até 3 casas), SEM arredondar; o painel é que mostra com 1 casa.
  it.each([
    ['22,000', 22],
    ['7,5', 7.5],
    ['70,250', 70.25],
    ['7,55', 7.55],
    ['12,34', 12.34],
    ['1,005', 1.005],
    ['1,05', 1.05],
    ['3,455', 3.455],
    ['0,850', 0.85],
    ['22.5', 22.5],
    [' 22,000 ', 22],
  ])('peso "%s" vira %s kg (valor bruto, sem arredondar)', (raw, expected) => {
    loadPatientFixture();
    setVital('Peso (Kg)', raw);
    expect(read().weightKg).toBe(expected);
  });

  it.each([
    ['120/080', { systolic: 120, diastolic: 80 }],
    ['90/60', { systolic: 90, diastolic: 60 }],
    [' 100 / 070 ', { systolic: 100, diastolic: 70 }],
  ])('pressão "%s" vira sistólica/diastólica', (raw, expected) => {
    loadPatientFixture();
    setVital('P.A. (mmHg)', raw);
    expect(read().bloodPressure).toEqual(expected);
  });

  it.each([
    ['37,8', 37.8],
    ['36,45', 36.5],
    ['36,44', 36.4],
    ['36,449', 36.4],
    ['36,5', 36.5],
    ['36,000', 36],
    ['37.25', 37.3],
  ])('temperatura "%s" vira %s °C (1 casa, meio para cima)', (raw, expected) => {
    loadPatientFixture();
    setVital('Temp. (ºC)', raw);
    expect(read().temperature).toBe(expected);
  });

  it('peso: a faixa (0,2–500 kg) vale sobre o valor bruto, sem arredondar', () => {
    loadPatientFixture();
    const peso = (raw) => {
      setVital('Peso (Kg)', raw);
      return read().weightKg;
    };
    expect(peso('0,149')).toBeNull();
    expect(peso('0,150')).toBeNull(); // bruto abaixo de 0,2: arredondar para 0,2 não o salva
    expect(peso('0,200')).toBe(0.2);
    expect(peso('500,000')).toBe(500);
    expect(peso('500,001')).toBeNull();
  });

  it('temperatura: a faixa (25–45 °C) vale sobre o valor bruto e só então arredonda', () => {
    loadPatientFixture();
    const temp = (raw) => {
      setVital('Temp. (ºC)', raw);
      return read().temperature;
    };
    expect(temp('24,94')).toBeNull();
    expect(temp('24,95')).toBeNull(); // bruto abaixo de 25
    expect(temp('25')).toBe(25);
    expect(temp('44,96')).toBe(45); // bruto dentro da faixa, arredondado depois
    expect(temp('45,04')).toBeNull();
  });

  it('só a temperatura arredonda: peso, altura e glicemia mantêm a precisão da tela', () => {
    loadPatientFixture();
    setVital('Peso (Kg)', '3,455');
    setVital('Altura (m)', '1,234');
    setVital('Glicemia Capilar (mg/dL)', '95,55');
    expect(read().weightKg).toBe(3.455);
    expect(read().heightM).toBe(1.234);
    expect(read().glucose).toBe(95.55);
  });

  it('altura "1,234" vira 1.234 m e temperatura com vírgula vira ponto', () => {
    loadPatientFixture();
    setVital('Altura (m)', '1,234');
    setVital('Temp. (ºC)', '37,8');
    expect(read().heightM).toBe(1.234);
    expect(read().temperature).toBe(37.8);
  });
});

describe('readVitals: vazio, inválido e implausível viram null', () => {
  it.each([
    ['Peso (Kg)', 'weightKg', ''],
    ['Peso (Kg)', 'weightKg', '0,000'],
    ['Peso (Kg)', 'weightKg', 'abc'],
    ['Peso (Kg)', 'weightKg', '700,000'],
    ['Altura (m)', 'heightM', '0,000'],
    ['Altura (m)', 'heightM', '9,999'],
    ['Temp. (ºC)', 'temperature', '0'],
    ['Temp. (ºC)', 'temperature', '99,9'],
    ['Freq. Card./Pulso (bpm)', 'heartRate', '0'],
    ['Freq. Card./Pulso (bpm)', 'heartRate', '900'],
    ['Freq. Card./Pulso (bpm)', 'heartRate', 'x'],
    ['Freq. Resp. (mrm)', 'respiratoryRate', ''],
    ['Freq. Resp. (mrm)', 'respiratoryRate', '500'],
    ['Saturação (%O2)', 'oxygenSaturation', '0'],
    ['Saturação (%O2)', 'oxygenSaturation', '150'],
    ['Glicemia Capilar (mg/dL)', 'glucose', ''],
    ['Glicemia Capilar (mg/dL)', 'glucose', '0'],
    ['Glicemia Capilar (mg/dL)', 'glucose', '9'],
    ['Glicemia Capilar (mg/dL)', 'glucose', '1501'],
    ['Glicemia Capilar (mg/dL)', 'glucose', 'abc'],
  ])('%s = "%s" deixa %s null', (label, key, raw) => {
    loadPatientFixture();
    setVital(label, raw);
    expect(read()[key]).toBeNull();
  });

  it.each(['', '/', '120', '120/', '/080', 'a/b', '000/000', '80/120', '400/080', '120/300'])('pressão "%s" vira null', (raw) => {
    loadPatientFixture();
    setVital('P.A. (mmHg)', raw);
    expect(read().bloodPressure).toBeNull();
  });

  it('um campo inválido não derruba os outros', () => {
    loadPatientFixture();
    setVital('Peso (Kg)', 'abc');
    const vitals = read();
    expect(vitals.weightKg).toBeNull();
    expect(vitals.heartRate).toBe(88);
    expect(vitals.bloodPressure).toEqual({ systolic: 120, diastolic: 80 });
  });

  it('label ausente deixa só aquele campo null', () => {
    loadPatientFixture();
    removeVital('Peso (Kg)');
    const vitals = read();
    expect(vitals.weightKg).toBeNull();
    expect(vitals.temperature).toBe(36.5);
  });

  it.each([
    ['95', 95],
    [' 120 ', 120],
    ['10', 10],
    ['1500', 1500],
    ['95,5', 95.5],
  ])('glicemia "%s" vira %s mg/dL', (raw, expected) => {
    loadPatientFixture();
    setVital('Glicemia Capilar (mg/dL)', raw);
    expect(read().glucose).toBe(expected);
  });

  it('sem o campo de glicemia na ficha, glucose é null e o resto segue', () => {
    loadPatientFixture();
    removeVital('Glicemia Capilar (mg/dL)');
    const vitals = read();
    expect(vitals.glucose).toBeNull();
    expect(vitals.weightKg).toBe(22);
    expect(Object.isFrozen(vitals)).toBe(true);
  });

  it('sem a aba Objetivo, todos null (e não lança)', () => {
    loadPatientFixture();
    document.querySelector('#TabPrincipalConsulta_2_conteudo').remove();
    expect(read()).toEqual(ALL_NULL);
  });

  it('página sem nada, todos null', () => {
    document.body.innerHTML = '<div></div>';
    expect(readVitals(document)).toEqual(ALL_NULL);
  });
});

describe('readVitals: leitura pelo texto do label', () => {
  it('acha o campo sem depender de id, de name, nem de acento e caixa do label', () => {
    loadPatientFixture();
    const label = [...document.querySelectorAll('#Consulta_Modal label')].find((l) => l.textContent.trim() === 'Saturação (%O2)');
    label.textContent = 'SATURACAO (%o2)';
    expect(read().oxygenSaturation).toBe(97);
  });

  it('não altera o DOM', () => {
    loadPatientFixture();
    const before = document.body.innerHTML;
    read();
    expect(document.body.innerHTML).toBe(before);
  });
});
