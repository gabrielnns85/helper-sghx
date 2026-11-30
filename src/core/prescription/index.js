// Prescrição de Medicamentos (conduta 11): Farmácia Básica com Uso Local e medicamento externo.
// Compartilhado entre a administração de medicamentos (#19) e a prescrição (#24/#59). Nunca salva.
export { addLocalUseItem, listedLocalState } from './local.js';
export { addExternalItem, listedExternalState } from './external.js';
export { ROUTES, normalizeRoute } from './routes.js';
