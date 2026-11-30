# Administração de medicamentos (`src/features/medication-admin`)

Issue #19 (F1, texto fixo) · telas mapeadas na skill `sghx` (`referencia/MAPA.md` §4.3, §4.6, §10, §18–20) ·
prescrição compartilhada em `src/core/prescription` (também usada por #24/#59).

No painel, a seção **Administração de medicação** traz um botão por caso de teste. Ao clicar, a extensão abre as
telas pelas **Ferramentas do SOAP** e preenche. **Quem salva é o médico, tela por tela**: primeiro a Solicitação
de Procedimentos (que fica por cima), depois a Prescrição, quando houver. Funciona na consulta PA e na Sala de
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
| Prescrição domiciliar (teste, #59) | Dipirona 500 mg cp, 6/6 h se dor ou febre, por até 3 dias (externo, sem código) | — | não (vai na aba externo) |

- **Via:** EV, IM, VO ou SC (aceita "IV", "VIA ORAL", "subcutânea"…). **Código** `-` = medicamento externo.
- **Tipo de controle** (`IndTipoControle` do SGHx): 1 comum (vazio = 1), **5 controlado**, **6 e 2 antimicrobianos**.
- Texto mal formado lança `MedicationParseError` com o campo errado (os casos são lidos ao carregar o módulo, então
  um erro aparece nos testes).

## Regras

- **Procedimento pela via** (`procedureFor`): EV 0301100195, IM 0301100209, VO 0301100217, SC 0301100225. Mais de uma
  via (ou via sem procedimento próprio) → genérico **0301100012**. O mesmo SIGTAP aparece em mais de uma linha da
  pesquisa ("AMA - …", "MEDICACAO RAPIDA - FAST TRACK"): a linha é escolhida pelo **SIGTAP e pela descrição exata**.
- **Prescrição** (`needsPrescription`): controlados (5) e antimicrobianos (6, 2) exigem prescrição na **Farmácia
  Básica com Uso Local**. Tipo desconhecido **falha fechado** (erro, nunca "não exige"). Depois de escolher o
  medicamento, a linha da tela traz `data-indtipocontrole`; se divergir do texto fixo, o painel mostra um **erro que
  fica na tela** (`resolveControlType`) e o salvar automático não roda.
  **Limitação da F1:** quando o texto fixo diz "comum", a Prescrição não é aberta e o tipo da tela não é conferido
  (os 5 casos batem com o catálogo). A F2 (#20), com lista de medicamentos, precisa ler o tipo antes de decidir.
- **Prescrição antes do procedimento:** quando exigida, a Prescrição é preenchida **primeiro**. Assim um aviso do
  SGHx (alergia, "já foi prescrito e consta pendente entrega") aparece antes de a solicitação estar pronta.
- **Medicamento conferido:** depois de escolher pelo código, o nome exibido na linha tem de bater com o pedido;
  senão, erro (nunca segue com outro fármaco). A quantidade também é relida depois da máscara.
- **Setor de estoque:** não é alterado (fica o que o SGHx traz, FARMÁCIA CENTRAL), como na prescrição manual.
- **CID-10:** obrigatório para salvar a solicitação. Mantém o que o SGHx trouxe do diagnóstico; senão usa o CID da
  sessão (#16); sem nenhum, preenche o resto e mostra um **erro visível** pedindo o CID.
- **Dados clínicos:** "ADMINISTRAÇÃO DE MEDICAÇÃO: <nome>" (≥ 20 caracteres), **acrescentado** depois do que o
  médico já escreveu (separado por "; "), nunca por cima, e sem repetir.
- **Observação do procedimento:** `<nome> - <posologia>`, onde a enfermagem lê a medicação. Linha reaproveitada com
  outra medicação: **acrescenta**, nunca apaga. Acima de 1024 caracteres é erro (nunca corta).
- **Não duplica:** rodar de novo reaproveita a linha do procedimento ainda editável; na Prescrição, medicamento que
  já está na grade é erro ("já está na Prescrição: confira a linha que já existe").

## Fluxo

0. Se exigir prescrição: passo 5 primeiro.
1. `openConduta(CONDUTA.PROCEDIMENTOS)` → clica na conduta pelo nome (aviso do SGHx no lugar do modal vira erro).
2. Pesquisar Procedimentos → escreve a descrição no "Nome do Procedimento" → Pesquisar (a grade abre **vazia**) →
   marca a linha → Selecionar.
3. Observação da linha (`#ObservacaoProcedimentoModal`; o Salvar dele só leva o texto para a linha).
4. Dados clínicos e CID.
5. Prescrição: `openConduta(CONDUTA.PRESCRICAO)` → `addLocalUseItem`: Inserir (repete o clique enquanto o SGHx liga
   o botão, conferindo antes se a linha já entrou; depois de um reclique espera 1 s e erra se surgiu aviso ou linha
   em branco a mais) → medicamento pelo código (ponte, dxSelectBox) e conferência do
   nome → via → quantidade (relida) → **Uso Local** → posologia (Recomendações; o "." padrão é substituído; o texto
   inteiro é conferido em `data-dsc-posologia-original`, porque a linha mostra a versão abreviada).
6. O painel mostra o andamento etapa por etapa e termina com "Confira e salve…".

## Falhas

Cada etapa tem nome. Qualquer erro vira um **erro visível no painel**: `Administração de medicação: falhou em
"<etapa>". <motivo>`. Pop-ups do SGHx no meio do caminho (alergia, "já foi prescrito e consta pendente entrega",
linha incompleta, condutas desativadas, leito desatualizado…) **não são fechados**: o médico lê. A única exceção é
"Código CID inválido", que a extensão fecha e explica. Nada é salvo, e o resultado diz **o que já ficou preenchido**
("Já ficou preenchido em a Prescrição (pode haver linha incompleta): não salve sem conferir…"). Com o salvar automático ligado, a
mensagem não afirma "nada foi salvo" (diz para conferir o que já foi salvo). A divergência do tipo de controle também
aparece no texto do resultado. Falha ao ler a sessão
aparece como "não consegui ler o CID da sessão".

## Salvar automático (oculto)

`AUTO_SAVE = false` em `save.js`. Não há configuração nem botão: só mudando o código. Ligado, salva a solicitação (por
cima) e depois a prescrição, e não salva quando falta o CID ou quando o tipo de controle diverge. Ainda **não validado no SGHx real** (o Salvar da solicitação
abre a impressão da requisição em seguida). Ligar é decisão da #21 e exige rever a regra de
[funcionalidades.md §4](funcionalidades.md#4-segurança-do-paciente).

## Testes

- `tests/unit/medication-admin-medications.test.js`: parser e casos de teste.
- `tests/unit/medication-admin-rule.test.js`: regra de prescrição e procedimento pela via.
- `tests/unit/medication-admin-procedure.test.js`, `prescription.test.js`, `medication-admin-feature.test.js`: etapas
  e painel contra `tests/helpers/fake-sghx-medication.js`, um simulador sintético das telas montado a partir do
  mapeamento real (inclui a pesquisa que abre vazia, a posologia abreviada na linha e o Inserir que ignora cliques
  enquanto a prescrição carrega).
