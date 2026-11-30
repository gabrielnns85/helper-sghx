# Prescrição com várias medicações

Issues #24, #25, #26 e #27 (épico #23), em `src/features/prescription` e `src/options/prescription*`.

## Como o médico usa

1. Na consulta, na Sala de Observação ou com a Prescrição aberta, a seção **Prescrição** do painel mostra:
   - os **kits**: um clique **arma** os medicamentos do kit e não lança nada;
   - a **busca** e a lista de medicamentos, separada em **Uso local** e **Domiciliar**, com a quantidade e a
     posologia que vão entrar;
   - **Lançar N itens** e **Limpar**.
2. Cada clique num medicamento arma ou desarma. Kits e itens avulsos se somam e não se repetem.
3. **Lançar** abre a Prescrição pelas Ferramentas do SOAP (se ainda não estiver aberta) e insere tudo:
   - **uso local** → aba Farmácia Básica, medicamento pelo código, via, quantidade, **Uso Local marcado** e
     posologia (vai para a farmácia da unidade);
   - **domiciliar** → aba "Medicamentos não pertencentes à Farmácia Básica" (externo), nome em texto livre, via,
     quantidade e posologia (#59).
4. **Nunca salva.** O médico confere e clica em Salvar no SGHx.

O andamento aparece item a item:

| Marca | Significado |
|---|---|
| ✓ | inserido |
| • | já estava na Prescrição (pulado) |
| ✗ | falhou |
| · | não lançado |

Depois de lançar, o que entrou ou foi pulado é desarmado. O que falhou e o que não chegou a ser lançado continuam
armados.

## Regras

- **Ordem:** uso local primeiro, depois domiciliar, cada grupo na ordem da lista.
- **Não duplica:** um medicamento que já está na grade **completo** (com quantidade e posologia), pelo nome exibido,
  é pulado, e o resultado conta quantos já estavam. Uma linha **incompleta** do mesmo medicamento, como a de uma
  rodada que falhou, é erro ("complete ou exclua essa linha"), nunca "já estava".
- **Para no primeiro erro:** o SGHx não aceita outra linha com a anterior incompleta. O resultado diz onde parou e
  que não se deve salvar sem conferir. Se a Prescrição não abrir (por exemplo, "Condutas desativadas…"), nada é
  preenchido.
- **Controlado** (IndTipoControle 5 na tela): entra normalmente, com o aviso para conferir a receita de controle
  especial.
- **Justificativa do externo:** se o SGHx pedir, para e devolve ao médico (`addExternalItem`, #19).
- **CID:** não se aplica. A Prescrição não tem CID; o erro de CID só aparece em exames e RX.
- A parte que preenche cada linha é a mesma da administração de medicamentos (#19): `src/core/prescription/`
  (`addLocalUseItem`, `addExternalItem`, `listedLocalState`, `listedExternalState`).

## Nome exato do SGHx

O uso local escolhe o medicamento pelo **código** e confere o **nome exibido** na linha: um nome diferente para
com erro. Os nomes do SGHx têm grafia própria e não batem com a DCB da REMUME:

- `METOCLOPRAMIDA10 MG`, sem espaço;
- `AMIODARONA  200 MG`, com espaço duplo;
- `PREDNISONA 20 MG `, com espaço no fim.

Por isso:

- `src/core/prescription/farmacia-basica.json` guarda a lista da Farmácia Básica **lida do SGHx** em 29/11/2026:
  238 itens com código, nome exato e IndTipoControle, sem saldo e sem dado de paciente. Leitura descrita na skill
  sghx, MAPA.md §20.
- A regra da configuração só aceita item de uso local cujo código esteja na lista e cujo nome seja **idêntico**
  ao dela. Na página de opções, o médico **escolhe** o medicamento dessa lista e não digita o nome.
- Medicamento novo no estoque do SGHx: ler a lista de novo (mesmo método) e atualizar o JSON.

O domiciliar é texto livre em maiúsculas. O combo do externo hoje mostra a mesma lista da Farmácia Básica, mas
aceita qualquer texto.

## Configuração `prescription`

Os padrões estão em `defaults.js`, as regras em `src/core/prescription/model.js` e o registro em `settings-rules.js`.

```js
prescription: {
  medications: [{ id, label, mode: 'local' | 'home', code, name, route: 'EV' | 'IM' | 'VO' | 'SC', quantity, dosage }],
  kits: [{ id, label, items: [idDoMedicamento] }],
}
```

- **Limites:**
  - até 80 medicamentos e até 20 kits, com até 20 itens cada;
  - rótulo com até 40 caracteres e nome domiciliar de 3 a 120;
  - posologia com até 1024 caracteres, em maiúsculas, sem vazio nem "."; quantidade de 1 a 99999.
- **Campos exatos:** nada além dos campos previstos é aceito, para que nenhum dado de paciente vá para o storage.
- **Texto livre** (rótulo, nome domiciliar e posologia) justificado na #24: é texto de prescrição do médico, sem
  quebra de linha, caracteres invisíveis ou de inversão de direção, nem `<` `>`, e sem espaço nas pontas. É sempre
  exibido por `textContent`.
- **Padrão:** 5 medicamentos de exemplo e 2 kits (`src/core/prescription/examples.js`), todos padronizados na
  REMUME-SMS/SP 2026. As **doses são de exemplo**: o médico monta a lista dele na página.
- **Sem repetição:** o mesmo medicamento não entra duas vezes na lista (pelo código no uso local, pelo nome no
  domiciliar).
- **Lista salva que ficou inválida** (por exemplo, um medicamento mudou na lista do SGHx depois de uma atualização):
  as configurações voltam ao padrão, mas o painel **não oferece os exemplos** no lugar da lista do médico. Ele
  mostra a lista vazia e um erro visível pedindo para corrigir em Configurações › Prescrição. A página de opções
  avisa a mesma coisa. Para isso existe `settings.ignoredKeys()`, que lista as chaves salvas que foram descartadas.
- O painel lê com `settings.get('prescription')` e se atualiza com `settings.subscribe`, sem recarregar. Um item
  armado que sai da lista é desarmado.

## Página Prescrição (opções)

`options/prescription.html` tem link na seção "Prescrição" da página principal. Ela permite:

- **ajustar a dose** de cada medicamento: rótulo, via, quantidade e posologia;
- ordenar e excluir medicamentos. Excluir um medicamento também o tira dos kits;
- **adicionar medicamento:**
  - uso local: busca na lista da Farmácia Básica e escolha;
  - domiciliar: nome livre;
- **kits:** criar, renomear, marcar itens, ordenar e excluir;
- **importar e exportar** em JSON. A importação passa pelas mesmas regras e só grava no Salvar;
- **Salvar** (valida tudo; com erro, nada é gravado) e **Restaurar exemplos** (pede confirmação e só mexe na
  prescrição).

## Testes

| Arquivo | O que cobre |
|---|---|
| `prescription-model.test.js` | lista da Farmácia Básica, regras, exemplos e nome exato |
| `prescription-selection.test.js` | armar, desarmar, kit, limpar e ordem de lançamento |
| `prescription-launch.test.js` | lançar, pular duplicado, parar no erro, controlado e nunca salvar |
| `prescription-feature.test.js` | painel, busca, desarme pós-lançamento e configuração ao vivo |
| `prescription-options.test.js` | página de opções, importar e exportar, restaurar e sincronizar |
