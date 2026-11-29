# Dados do paciente (`src/features/patient-data`)

Issue #16 · fontes mapeadas na skill `sghx` (`referencia/MAPA.md` §13–17) · sessão em [storage.md](storage.md).

Ao abrir a consulta, a extensão lê os dados do paciente que já estão na tela, guarda **só na sessão do
atendimento** (`session.set('paciente', …)`) e mostra um resumo no painel. As outras funcionalidades (atestado,
prescrição, procedimentos) e os outros sites (SIRESP…) leem esse objeto em vez de repetir a leitura.
Somente leitura: não clica nem escreve na página. Nada vai para `local`/`sync`, console ou rede externa.

## Fontes (tudo dentro do `#Consulta_Modal`)

| Dado | Fonte |
|---|---|
| Nome, nome social, mãe, nascimento, sexo, Cartão SUS, CPF, endereço, telefones | `.PainelDadosUsuario[data-model]` |
| Nº do atendimento e do item | `#Consulta_Container[data-model]` |
| CID (código e descrição) | aba Avaliação, fieldset "Diagnóstico Principal", inputs achados pelo texto do `label` (`CID10`, `Categoria/SubCategoria`) |
| Sinais vitais e peso | aba Objetivo, inputs achados pelo texto do `label` (existem no DOM mesmo com a aba oculta) |
| Entrada (data e hora) | **acolhimento mais recente do Histórico**, lido em segundo plano (`CompartilhadoHistoricoUsuario/BuscaGridIndice`, 30 dias) |

Os `data-model` vêm da página: o parse é defensivo (JSON inválido ou campo fora do formato vira `null`, nunca lança).

## O objeto `paciente`

```js
{
  userCode, attendanceNumber, attendanceSeq,        // números
  name, socialName, motherName,                     // socialName é null quando igual ao nome
  birthDate,                                        // 'dd/mm/aaaa'
  age, ageText, sex,                                // sex: 'M' | 'F'
  susCard, cpf,                                     // só dígitos
  address: { street, number, complement, district, city, formatted },
  phones: { cell, landline, home },                 // só dígitos
  cid: { code, description } | null,
  entry: { date: 'dd/mm/aaaa', time: 'hh:mm' } | null,
  vitals: { bloodPressure: { systolic, diastolic } | null, temperature, heartRate,
            respiratoryRate, oxygenSaturation, weightKg, heightM, glucose }   // números ou null
}
```

Campo ausente é `null`. O objeto é congelado. **UBS de referência não existe no SGHx** (o cadastro mostra só o estabelecimento
responsável pelo cadastro, que é a própria UPA) e o **CEP** só aparece no modal de cadastro (`#CadUsuario_NumCep`),
que esta fase não abre: os dois ficam fora do objeto.

## Regras

- **Nome:** `validateName` rejeita vazio e rótulos do sistema (`SYSTEM_LABELS`). Nome inválido: nada é gravado e o
  painel avisa.
- **Identidade:** só vale com `userCode` e `attendanceNumber` inteiros e positivos. Ao **trocar de paciente** (ou
  se a leitura ficar inválida depois de um paciente válido), a chave `paciente` antiga é apagada **antes** de
  qualquer gravação, e a troca chama `session.start()` (o `#Consulta_Modal` pode ser reaproveitado, ver
  storage.md › Limites conhecidos). A gravação usa `expectId`.
- **CID:** vazio até o médico salvar o diagnóstico (`cid: null`). Guarda o código e só o trecho da descrição
  **depois da última ` / `** (sem barra, o texto inteiro). A feature relê a cada 1 s, então o CID aparece sozinho
  depois do Salvar.
- **Entrada:** acolhimento mais recente do **mesmo atendimento**; sem ele, o mais recente dos últimos 30 dias (pode
  ser de uma visita anterior: o atestado deve avisar quando a diferença passar de 1 dia, #29). Uma tentativa por
  paciente, até 2 com 5 s de intervalo; se falhar, `entry` fica `null` e o painel diz que não foi possível ler o
  Histórico. Só as linhas de acolhimento já extraídas atravessam a ponte, nunca o HTML.
- **Sinais vitais:** valor vazio, inválido ou fora da faixa plausível vira `null`. A pressão exige sistólica ≥
  diastólica. `weightKg` é guardado com a precisão da tela (até 3 casas); `temperature` é arredondada a 1 casa.
- **Dose pediátrica:** o peso não é conferido contra a idade aqui; a confirmação da dose é a #76.

## Painel

Seção **Paciente** (tela da consulta) com nome, idade e nascimento, sexo, peso (1 casa, vírgula), Cartão SUS, CID e
entrada. Mãe, endereço, telefones, CPF e os demais sinais ficam só na sessão. Todo texto entra por `textContent`.

## Quando some

O ciclo de vida da sessão (#6) apaga o atendimento ao voltar à fila, no logout, ao sair da página ou ao fechar a
aba. Nenhum dado fica em disco.

## Testes

Fixtures sintéticas em `tests/fixtures/paciente-consulta.html` (SUS, CPF e códigos fictícios) e testes
`tests/unit/patient-*.test.js`, `history.test.js` e `bridge-history.test.js`. Um teste estático confere que a
feature não usa `storage.local`/`sync`, `localStorage`, `console`, rede nem HTML dinâmico.
