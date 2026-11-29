# Administração de medicamentos (`src/features/medication-admin`)

Issue #19 (F1, texto fixo) · telas mapeadas na skill `sghx` (`referencia/MAPA.md` §4.3, §4.6, §10, §18–20) ·
prescrição compartilhada em `src/core/prescription` (também usada por #24/#59).

No painel, a seção **Administração de medicação** traz um botão por caso de teste. Ao clicar, a extensão abre as
telas pelas **Ferramentas do SOAP** e preenche. **Quem salva é o médico, tela por tela**: primeiro a Prescrição
(que fica por cima, quando houver), depois a Solicitação de Procedimentos. Funciona na consulta PA e na Sala de
Observação (as duas têm o mesmo `#Consulta_Accordion`).

## Casos de teste (F1)

Cada caso é uma linha de texto fixo, lida por `parseMedication`:

```
código | nome | via | quantidade | posologia | tipo de controle
3607   | HALOPERIDOL 5MG/ML SOLUCAO INJETAVEL AMP 1 ML | IM | 1 | APLICAR 1 AMPOLA IM AGORA | 5
```

| Caso | Medicamento (código) | Via → procedimento | Prescrição de Uso Local |
|---|---|---|---|
| Controlado (C1) | Haloperidol 5 mg/mL amp (3607) | IM → 0301100209 | sim |
| Antimicrobiano | Benzilpenicilina benzatina 1.200.000 UI (9164) | IM → 0301100209 | sim |
| IM | Diclofenaco 75 mg amp (163) | IM → 0301100209 | não |
| VO | Dipirona 500 mg cp (9303) | VO → 0301100217 | não |
| SC | Enoxaparina 40 mg seringa (9188) | SC → 0301100225 | não |
| Prescrição domiciliar (teste, #59) | Dipirona 500 mg cp (externo, sem código) | — | não (vai na aba externo) |

- **Via:** EV, IM, VO ou SC (aceita "IV", "VIA ORAL", "subcutânea"…). **Código** `-` = medicamento externo.
- **Tipo de controle** (`IndTipoControle` do SGHx): 1 comum (vazio = 1), **5 controlado**, **6 e 2 antimicrobianos**.
- Texto mal formado lança `MedicationParseError` com o campo errado (os casos são lidos ao carregar o módulo, então
  um erro aparece nos testes).

## Regras

- **Procedimento pela via** (`procedureFor`): EV 0301100195, IM 0301100209, VO 0301100217, SC 0301100225. Mais de uma
  via (ou via sem procedimento próprio) → genérico **0301100012**. O mesmo SIGTAP aparece em mais de uma linha da
  pesquisa ("AMA - …", "MEDICACAO RAPIDA - FAST TRACK"): a linha é escolhida pelo **SIGTAP e pela descrição exata**.
- **Prescrição** (`needsPrescription`): controlados (5) e antimicrobianos (6, 2) exigem prescrição na **Farmácia
  Básica com Uso Local**. Depois de escolher o medicamento, a linha da tela traz `data-indtipocontrole`; se divergir
  do texto fixo, o painel avisa (`resolveControlType`).
- **Setor de estoque:** não é alterado (fica o que o SGHx traz, FARMÁCIA CENTRAL), como na prescrição manual.
- **CID-10:** obrigatório para salvar a solicitação. Mantém o que o SGHx trouxe do diagnóstico; senão usa o CID da
  sessão (#16); sem nenhum, preenche o resto e mostra um **erro visível** pedindo o CID.
- **Dados clínicos:** preenchidos só se estiverem vazios ("ADMINISTRAÇÃO DE MEDICAÇÃO: <nome>", ≥ 20 caracteres).
- **Observação do procedimento:** `<posologia> - <nome>` (máx. 1024), onde a enfermagem lê a medicação.
- **Não duplica:** rodar de novo reaproveita a linha do procedimento ainda editável.

## Fluxo

1. `openConduta(CONDUTA.PROCEDIMENTOS)` → clica na conduta pelo nome (aviso do SGHx no lugar do modal vira erro).
2. Pesquisar Procedimentos → escreve a descrição no "Nome do Procedimento" → Pesquisar (a grade abre **vazia**) →
   marca a linha → Selecionar.
3. Observação da linha (`#ObservacaoProcedimentoModal`; o Salvar dele só leva o texto para a linha).
4. Dados clínicos e CID.
5. Se exigir prescrição: `openConduta(CONDUTA.PRESCRICAO)` → `addLocalUseItem`: Inserir (repete o clique enquanto o
   SGHx liga o botão) → medicamento pelo código (ponte, dxSelectBox) → via → quantidade → **Uso Local** → posologia
   (Recomendações; o "." padrão é substituído; o texto inteiro é conferido em `data-dsc-posologia-original`).
6. O painel mostra o andamento etapa por etapa e termina com "Confira e salve…".

## Falhas

Cada etapa tem nome. Qualquer erro vira um **erro visível no painel**: `Administração de medicação: falhou em
"<etapa>". <motivo>`. Pop-ups do SGHx no meio do caminho (alergia, "já foi prescrito e consta pendente entrega",
linha incompleta, condutas desativadas, leito desatualizado…) **não são fechados**: o médico lê. Nada é salvo.

## Salvar automático (oculto)

`AUTO_SAVE = false` em `save.js`. Não há configuração nem botão: só mudando o código. Ligado, salva a prescrição e
depois a solicitação, e não salva quando falta o CID. Ainda **não validado no SGHx real** (o Salvar da solicitação
abre a impressão da requisição em seguida). Ligar é decisão da #21 e exige rever a regra de
[funcionalidades.md §4](funcionalidades.md#4-segurança-do-paciente).

## Testes

- `tests/unit/medication-admin-medications.test.js`: parser e casos de teste.
- `tests/unit/medication-admin-rule.test.js`: regra de prescrição e procedimento pela via.
- `tests/unit/medication-admin-procedure.test.js`, `prescription.test.js`, `medication-admin-feature.test.js`: etapas
  e painel contra `tests/helpers/fake-sghx-medication.js`, um simulador sintético das telas montado a partir do
  mapeamento real (inclui a pesquisa que abre vazia, a posologia abreviada na linha e o Inserir que ignora cliques
  enquanto a prescrição carrega).
