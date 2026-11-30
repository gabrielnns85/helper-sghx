# helper-sghx

[![CI](https://github.com/gabrielnns85/helper-sghx/actions/workflows/ci.yml/badge.svg)](https://github.com/gabrielnns85/helper-sghx/actions/workflows/ci.yml)

Extensão de navegador (Chrome/Edge, Manifest V3) que auxilia o médico no PEP **SGHx (Fastmedic)** usado nas unidades da SMS-SP: leitura de fila e dados do paciente, preenchimento de SOAP, prescrições, procedimentos, exames, documentos (atestado, CAT, encaminhamento) e integração com laudos do Biomega/Lisnet.

> Projeto experimental, sucessor do *PEP Form Bot & Inspector* (v1.5.9.4). Sem vínculo oficial com a SMS-SP ou a Fastmedic.

## Como trabalhamos

- **Issues** são a fonte da verdade. Use os templates: ✨ Feature, 🐛 Bug, 🔧 Tarefa técnica.
- **Milestone `MVP`** agrupa o que é essencial para a primeira versão utilizável.
- Prioridades: `priority:P0` (MVP) · `priority:P1` (logo após) · `priority:P2` (futuro).
- **TDD obrigatório:** testes unitários → código → integração → PR. Detalhes em [CONTRIBUTING.md](CONTRIBUTING.md).
- Cada PR fecha uma issue (`Closes #N`) e segue o checklist do template.

## Desenvolvimento

Requer Node.js 22.13+ (exigido pelo ESLint 10).

```bash
npm install
npm test                # testes unitários (Vitest + jsdom)
npm run test:coverage   # testes com cobertura; falha abaixo de 80% (linhas, funções, ramos, instruções)
npm run test:watch      # testes em modo watch
npm run lint            # ESLint (erros prováveis)
npm run build       # gera dist/extension/ e dist/helper-sghx-<versão>.zip
npm run dev         # recompila dist/extension/ a cada mudança em src/
npm run chrome      # builda e abre o Chrome for Testing com a extensão carregada
```

### Testar no site real: `npm run chrome`

O Chrome oficial (137+) ignora a flag `--load-extension`, então o padrão do projeto é o **Chrome for Testing**,
que aceita a flag:

```bash
npm run chrome                          # abre o SGHx da UPA Jaçanã
npm run chrome -- https://exemplo.com/  # abre outra URL
npm run chrome -- --port=9340           # escolhe a porta de depuração
```

- **Navegador:** baixado uma vez por máquina em `~/.cache/helper-sghx/chrome` (troque com
  `HELPER_SGHX_CHROME_CACHE`). Não guarda dados de ninguém.
- **Perfil:** `.chrome/profile` dentro da worktree, isolado do seu Chrome pessoal. Guarda cookies e a sessão do SGHx:
  o login persiste entre execuções e some quando a worktree é apagada. `.chrome/` está no `.gitignore`; **nunca
  versione** essa pasta (o repositório é público).
- **Depuração (DevTools/CDP):** aberta em `127.0.0.1`, a partir da porta 9333 (a próxima livre, se outra worktree já
  estiver usando). A porta aparece no terminal e fica em `.chrome/devtools-port`. Agentes podem controlar esse Chrome
  (chrome-devtools, Playwright `connectOverCDP`). Qualquer processo local também pode, inclusive a sessão do SGHx
  logada: feche o navegador quando terminar.
- **Depois de mudar o código:** com o navegador fechado, `npm run chrome` builda e abre de novo. Com ele aberto, o
  comando rebuilda mas a extensão **não recarrega**: use **recarregar** em `chrome://extensions`.
  No Windows o script não detecta o perfil já aberto: nesse caso a porta impressa pode estar errada; feche o navegador
  antes de rodar de novo.

Carregar manualmente (Chrome ou Edge 111+, quando não der para usar o Chrome for Testing): `npm run build`, abra
`chrome://extensions` ou `edge://extensions`, ative o **Modo do desenvolvedor**, clique em **Carregar sem compactação**
e escolha `dist/extension/`. Ao abrir o SGHx, o console da página mostra `[helper-sghx] <versão> carregado`.

**Configurações:** em `chrome://extensions`, abra **Detalhes** do helper-sghx → **Opções da extensão**. Ali ficam a
unidade, o liga/desliga de cada automação, a fila e o intervalo de atualização. Salvar vale na hora nas abas abertas
do SGHx, sem recarregar. A página **Prescrição** (link na seção Prescrição) edita os medicamentos que o painel deixa
armar, a dose de cada um e os kits ([guia](docs/prescription.md)).

O CI (GitHub Actions) roda `npm run lint`, `npm run test:coverage` (80% mínimo) e `npm run build` em todo PR e na `main`, e publica o `.zip` como artefato. A `main` é protegida: só recebe merge por PR com o check `test` verde.

### Estrutura

- `src/manifest.json`: manifest MV3 (SGHx em `*.smsprefeiturasp.com.br` e os sites de apoio de `src/core/sites.js`)
- `src/content.js`: content script do SGHx no mundo isolado (UI, funcionalidades, `chrome.*`)
- `src/background.js`: service worker, dono da sessão do atendimento
- `src/sites/external.js`: content script dos outros sites (imagens, SIRESP, laboratório), com ou sem SGHx aberto
- `src/page-bridge.js`: ponte no mundo `MAIN` da página (Knockout/jQuery). Ver [ADR 0001](docs/adr/0001-mundo-de-execucao.md)
- `src/core/`: infraestrutura compartilhada (protocolo e cliente da ponte)
- `src/core/dom/`: helpers de DOM (preencher campos, aguardar elementos, pop-ups). Ver [guia](docs/dom-helpers.md)
- `src/core/screen/`: detecção da tela ativa (login, fila, consulta, prescrição…) e evento de mudança de tela. Ver [guia](docs/screen-detection.md)
- `src/core/prescription/`: preenchimento das linhas da Prescrição, lista da Farmácia Básica lida do SGHx e regras de medicamentos e kits. Ver [guia](docs/prescription.md)
- `src/core/storage/`: sessão do atendimento (nunca persistida) e configurações do médico. Ver [guia](docs/storage.md) e [ADR 0002](docs/adr/0002-armazenamento-sessao-configuracoes.md)
- `src/options/`: página de opções (configurações do médico)
- `src/features/`: registro das funcionalidades. Ver o [contrato de funcionalidade](docs/funcionalidades.md)
- `src/ui/`: interface (painel)
- `tests/unit/`: testes; `tests/fixtures/`: HTML anonimizado das telas ([como capturar e anonimizar](tests/fixtures/README.md)); `tests/helpers/`: utilitários de teste

## Privacidade (LGPD)

Este repositório é **público**. Nunca commitar, anexar ou colar em issues: dados de paciente (nome, CPF, Cartão SUS, prontuário, endereço), credenciais, ou prints sem tarja. Use dados fictícios em exemplos e testes.
