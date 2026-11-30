// Lista de exemplo da prescrição (#24): padrão até o médico montar a dele na página de configuração.
// Uso local: nome exato da Farmácia Básica do SGHx (pharmacy.js). Todos padronizados na REMUME-SMS/SP 2026
// (skill remume-sp): dipirona inj. e metoclopramida inj. na Caixa de Emergência (p. 65–66), cetoprofeno IV
// na lista básica (p. 19); dipirona e metoclopramida comprimido na lista básica para dispensação (p. 17, 51).
// Doses de EXEMPLO para teste: o médico confere e ajusta antes de usar.
import { deepFreeze } from '../storage/values.js';

export const EXAMPLE_MEDICATIONS = deepFreeze([
  {
    id: 'dipirona-ev', label: 'Dipirona EV', mode: 'local', code: 9697,
    name: 'DIPIRONA SODICA 500 MG/ML SOLUCAO INJETAVEL AMP. 2ML', route: 'EV', quantity: 2,
    dosage: 'APLICAR 2 AMPOLAS (1 G) EV DILUÍDAS EM 10 ML DE ÁGUA DESTILADA AGORA',
  },
  {
    id: 'metoclopramida-ev', label: 'Metoclopramida EV', mode: 'local', code: 9689,
    name: 'METOCLOPRAMIDA 5 MG/ML SOLUCAO INJETAVEL AMP. 2ML', route: 'EV', quantity: 1,
    dosage: 'APLICAR 1 AMPOLA (10 MG) EV LENTO AGORA',
  },
  {
    id: 'cetoprofeno-ev', label: 'Cetoprofeno EV', mode: 'local', code: 9693,
    name: 'CETOPROFENO 100 MG PO PARA SOLUCAO INJETAVEL FRASCO AMPOLA I.V', route: 'EV', quantity: 1,
    dosage: 'APLICAR 100 MG EV DILUÍDO EM 100 ML DE SF 0,9% AGORA',
  },
  {
    id: 'dipirona-casa', label: 'Dipirona VO (casa)', mode: 'home', code: 0,
    name: 'DIPIRONA SODICA 500 MG COMPRIMIDO', route: 'VO', quantity: 12,
    dosage: 'TOMAR 1 COMPRIMIDO DE 6/6 HORAS SE DOR OU FEBRE',
  },
  {
    id: 'metoclopramida-casa', label: 'Metoclopramida VO (casa)', mode: 'home', code: 0,
    name: 'METOCLOPRAMIDA CLORIDRATO 10 MG COMPRIMIDO', route: 'VO', quantity: 9,
    dosage: 'TOMAR 1 COMPRIMIDO DE 8/8 HORAS SE NÁUSEA OU VÔMITO',
  },
]);

export const EXAMPLE_KITS = deepFreeze([
  { id: 'dor', label: 'Dor', items: ['dipirona-ev', 'cetoprofeno-ev', 'dipirona-casa'] },
  { id: 'nausea', label: 'Náusea', items: ['metoclopramida-ev', 'metoclopramida-casa'] },
]);
