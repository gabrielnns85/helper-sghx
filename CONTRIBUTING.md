# Como contribuir

## Fluxo obrigatório de toda issue (TDD)

Toda funcionalidade, correção ou refatoração segue **esta ordem**, sem pular etapas:

1. **Testes unitários primeiro** — escreva os testes que descrevem os critérios de aceite da issue. Eles devem **falhar** (vermelho). Use fixtures HTML **anonimizadas** em `tests/fixtures/` para simular as telas do SGHx.
2. **Código** — implemente o mínimo para os testes passarem (verde). Refatore mantendo verde.
3. **Implementação/integração** — ligue o código à extensão (painel, configuração, detecção de tela) e teste manualmente no site real com `npm run chrome` (Chrome for Testing com a extensão carregada e perfil próprio da worktree; ver README). Nunca use o Chrome ou o perfil pessoal do médico.
4. **Pull Request** — só com tudo funcionando (testes verdes no CI + teste manual ok) abra o PR com `Closes #N` para avaliação. Nada vai para `main` sem PR revisado.

### Com Claude Code: usar o ECC

Quem trabalha com Claude Code usa o plugin **ECC** (`ecc@ecc`) como padrão, **no lugar dos fluxos nativos do Claude Code**. Cada etapa acima tem o seu correspondente no ECC:

| Etapa | ECC |
|---|---|
| Análise da issue | `/ecc:issue-review <número>` |
| Plano (antes de qualquer código, com aprovação) | `/ecc:plan` |
| 1–2. Testes → código | skill `tdd-workflow` (agente `tdd-guide`) |
| Build/testes quebrados | `/ecc:build-fix` |
| Revisão antes do PR | `/ecc:code-review`, `security-reviewer`, `healthcare-reviewer` |
| Conferência final | skill `verification-loop` |

A lista completa de agentes por situação está no `CLAUDE.md`. Instalação: `/plugin marketplace add https://github.com/affaan-m/ECC` e `/plugin install ecc@ecc`.

## Definição de pronto (DoD)

- [ ] Testes unitários cobrindo os critérios de aceite, escritos antes do código
- [ ] `npm run lint` e `npm run test:coverage` verdes localmente e no CI (cobertura mínima de 80%)
- [ ] Testado manualmente no SGHx (ou ambiente equivalente)
- [ ] Ações que **salvam** no prontuário exigem confirmação explícita do médico (salvo configuração explícita em contrário)
- [ ] Nenhum dado real de paciente ou credencial no código, fixtures, prints, commits ou issues
- [ ] CHANGELOG / versão do `manifest.json` atualizados quando aplicável

## Organização das issues

- **Épico** (`type:epic`): agrupa uma funcionalidade; as fases são **sub-issues**.
- **Fases** padrão de uma funcionalidade:
  - **F1 — MVP com texto fixo**: comportamento fixo no código, sem opções.
  - **F2 — Lista de possibilidades**: o médico escolhe entre opções pré-definidas.
  - **F3 — Configuração**: opções editáveis na página de configuração.
  - **F4 — Botões de atalho**: múltiplos botões rápidos no painel.
- **Contrato de funcionalidade:** opções de uma funcionalidade vão para a página de configuração (padrão em
  `defaults.js`, regras em `settings-rules.js`, seção `data-setting` em `src/options/options.html`); toda automação
  tem liga/desliga começando desligado; ação ou estado visível vira seção no painel (#7). Detalhes e checklist em
  [docs/funcionalidades.md](docs/funcionalidades.md).
- Cada fase é uma issue = um PR. Uma issue só entra em `status:ready` quando suas dependências estão fechadas.
- Prioridade: `priority:P0` → milestone **MVP**; `P1` → **Pós-MVP**; `P2` → **Futuro**.

## Branches e commits

- Branch por issue: `feat/<n>-descricao`, `fix/<n>-descricao`, `chore/<n>-descricao`.
- Commits no padrão Conventional Commits (`feat:`, `fix:`, `test:`, `chore:`, `docs:`, `refactor:`).

## Fonte de referência do SGHx: skill `sghx`

**Não usar o código legado** (*PEP Form Bot*, em `legacy/`, fora do git): ele está desatualizado e não deve ser copiado nem consultado como referência de implementação.

A referência oficial de telas, seletores, view-models KnockoutJS, endpoints, enums e catálogos é a **skill `sghx`** (`~/.claude/skills/sghx`):

- `SKILL.md`: regras de segurança e mapa rápido
- `referencia/MAPA.md`: login, fila, consulta/SOAP, Ferramentas do SOAP, atestado, procedimentos, lateralidade de RX
- `referencia/mapa.json`, `catalogo_procedimentos.csv`, `medicamentos_catalogo.csv`, `PLO_MEDICAMENTOS.md`, `LEITO_OBSERVACAO.md`, `CLASSIFICACAO_RISCO.md`
- `news2/news2_sghx.js`: réplica validada do NEWS2

Se uma tela necessária não estiver mapeada na skill, **mapeie primeiro na skill** e só depois implemente na extensão.

Para fixtures de teste, use apenas o paciente de teste da skill ou dados sintéticos/pseudonimizados — nunca HTML com dados reais.
