// Página de Prescrição das opções (#26): ponto de entrada empacotado pelo esbuild.
import { createSettings } from '../core/storage/settings.js';
import { initPrescriptionPage } from './prescription-page.js';

async function main() {
  await initPrescriptionPage({ settings: createSettings(), root: document });
}

main().catch((err) => {
  console.error('[helper-sghx] falha ao abrir a página de Prescrição', err);
  const status = document.querySelector('#status');
  if (status) {
    status.dataset.kind = 'error';
    status.textContent = 'Não foi possível carregar a lista. Recarregue a página.';
  }
});
