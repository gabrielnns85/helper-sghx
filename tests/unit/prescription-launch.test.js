import { describe, it, expect, afterEach } from 'vitest';
import { installFakeSghx } from '../helpers/fake-sghx-medication.js';
import { launchPrescription } from '../../src/features/prescription/launch.js';

const FAST = 400;
const DIPIRONA_EV = Object.freeze({
  id: 'dipirona-ev', label: 'Dipirona EV', mode: 'local', code: 9697,
  name: 'DIPIRONA SODICA 500 MG/ML SOLUCAO INJETAVEL AMP. 2ML', route: 'EV', quantity: 1, dosage: 'APLICAR 1 AMPOLA EV AGORA',
});
const METOCLO_EV = Object.freeze({
  id: 'metoclopramida-ev', label: 'Metoclopramida EV', mode: 'local', code: 9689,
  name: 'METOCLOPRAMIDA 5 MG/ML SOLUCAO INJETAVEL AMP. 2ML', route: 'EV', quantity: 1, dosage: 'APLICAR 1 AMPOLA EV AGORA',
});
const TRAMADOL = Object.freeze({
  id: 'tramadol', label: 'Tramadol', mode: 'local', code: 9809,
  name: 'TRAMADOL CLORIDRATO 50MG/ML 2ML', route: 'EV', quantity: 1, dosage: 'APLICAR 1 AMPOLA EV AGORA',
});
const DIPIRONA_CASA = Object.freeze({
  id: 'dipirona-casa', label: 'Dipirona VO (casa)', mode: 'home', code: 0,
  name: 'DIPIRONA SODICA 500 MG COMPRIMIDO', route: 'VO', quantity: 12, dosage: 'TOMAR 1 COMPRIMIDO DE 6/6 HORAS SE DOR',
});

let fake;
afterEach(() => fake?.uninstall());

const run = (meds, extra = {}) => launchPrescription(meds, { bridge: fake.bridge, root: document, timeout: FAST, ...extra });
const basicRows = () => [...document.querySelectorAll('#PrescricaoMedicamento_GridFarmaciaBasica tr')];
const externalRows = () => [...document.querySelectorAll('#PrescricaoMedicamento_GridFarmaciaExterna tr')];
const statuses = (out) => out.results.map((r) => `${r.id}:${r.status}`);

describe('launchPrescription: lança tudo o que foi armado', () => {
  it('abre a Prescrição pela conduta e insere uso local e domiciliar com posologia', async () => {
    fake = installFakeSghx();

    const out = await run([DIPIRONA_EV, METOCLO_EV, DIPIRONA_CASA]);

    expect(fake.log.conduta).toEqual(['Prescrição']);
    expect(statuses(out)).toEqual(['dipirona-ev:ok', 'metoclopramida-ev:ok', 'dipirona-casa:ok']);
    expect(basicRows()).toHaveLength(2);
    expect(basicRows().every((r) => r.querySelector('input.usoLocal').checked)).toBe(true);
    expect(basicRows()[1].getAttribute('data-dsc-posologia-original')).toBe('APLICAR 1 AMPOLA EV AGORA');
    expect(externalRows()).toHaveLength(1);
    expect(externalRows()[0].getAttribute('data-dsc-posologia-original-externo')).toBe('TOMAR 1 COMPRIMIDO DE 6/6 HORAS SE DOR');
    expect(out.stopped).toBe(false);
  });

  it('nunca salva', async () => {
    fake = installFakeSghx();
    await run([DIPIRONA_EV, DIPIRONA_CASA]);
    expect(fake.log.saves).toEqual([]);
  });

  it('não duplica: medicamento que já está na grade é pulado e os outros seguem', async () => {
    fake = installFakeSghx();
    await run([DIPIRONA_EV, DIPIRONA_CASA]);

    const out = await run([DIPIRONA_EV, METOCLO_EV, DIPIRONA_CASA]);

    expect(statuses(out)).toEqual(['dipirona-ev:skipped', 'metoclopramida-ev:ok', 'dipirona-casa:skipped']);
    expect(basicRows()).toHaveLength(2);
    expect(externalRows()).toHaveLength(1);
  });

  it('linha do mesmo medicamento já na grade mas incompleta (sem posologia): erro, nunca "pulado"', async () => {
    fake = installFakeSghx();
    await run([DIPIRONA_EV]);
    basicRows()[0].removeAttribute('data-dsc-posologia-original');

    const out = await run([DIPIRONA_EV, DIPIRONA_CASA]);

    expect(statuses(out)).toEqual(['dipirona-ev:error', 'dipirona-casa:pending']);
    expect(out.results[0].message).toMatch(/incompleta/);
  });

  it('para no primeiro erro e marca o resto como não lançado', async () => {
    fake = installFakeSghx({ displayed: { 9689: 'OUTRO MEDICAMENTO' } });

    const out = await run([DIPIRONA_EV, METOCLO_EV, DIPIRONA_CASA]);

    expect(statuses(out)).toEqual(['dipirona-ev:ok', 'metoclopramida-ev:error', 'dipirona-casa:pending']);
    expect(out.results[1].message).toMatch(/diferente do pedido/);
    expect(out.stopped).toBe(true);
    expect(externalRows()).toHaveLength(0);
  });

  it('Prescrição que não abre (aviso do SGHx): tudo fica não lançado, com o motivo', async () => {
    fake = installFakeSghx({ condutasDisabled: true });

    const out = await run([DIPIRONA_EV]);

    expect(out.stopped).toBe(true);
    expect(out.error).toMatch(/Condutas desativadas/);
    expect(statuses(out)).toEqual(['dipirona-ev:pending']);
  });

  it('controlado (tipo 5 na tela): lança e avisa da receita de controle especial', async () => {
    fake = installFakeSghx();
    const out = await run([TRAMADOL]);
    expect(out.results[0]).toMatchObject({ status: 'ok', note: expect.stringMatching(/controlado/) });
  });

  it('avisa o andamento item a item', async () => {
    fake = installFakeSghx();
    const seen = [];
    await run([DIPIRONA_EV, DIPIRONA_CASA], { onProgress: (results) => seen.push(results.map((r) => r.status).join(',')) });
    expect(seen.at(0)).toBe('running,pending');
    expect(seen.at(-1)).toBe('ok,ok');
  });

  it('lista vazia não abre nada', async () => {
    fake = installFakeSghx();
    const out = await run([]);
    expect(out.results).toEqual([]);
    expect(fake.log.conduta).toEqual([]);
  });
});
