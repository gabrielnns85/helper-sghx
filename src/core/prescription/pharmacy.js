// Lista da Farmácia Básica da Prescrição, lida do SGHx da UPA Jaçanã (skill sghx, MAPA.md §20; issue #24).
// É a fonte do nome EXATO de cada medicamento de uso local: o SGHx mostra o nome com espaços e grafias
// próprios ("METOCLOPRAMIDA10 MG", "AMIODARONA  200 MG"), e a extensão confere o nome exibido na linha.
// Sem saldo e sem dado de paciente. Medicamento novo no SGHx = ler a lista de novo e atualizar o JSON.
import data from './farmacia-basica.json';
import { deepFreeze } from '../storage/values.js';

/** @typedef {{ code: number, name: string, controlType: number }} BasicPharmacyItem */

/** @type {ReadonlyArray<Readonly<BasicPharmacyItem>>} */
export const BASIC_PHARMACY = deepFreeze(data.itens.map(({ code, name, controlType }) => ({ code, name, controlType })));

const BY_CODE = new Map(BASIC_PHARMACY.map((item) => [item.code, item]));

/**
 * @param {number} code CodMedicamento
 * @returns {Readonly<BasicPharmacyItem> | null}
 */
export const findBasicItem = (code) => BY_CODE.get(code) ?? null;
