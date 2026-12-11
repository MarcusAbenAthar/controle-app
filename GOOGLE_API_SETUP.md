# Google API no controle-app — passo a passo

O código já está pronto: busca de empresa pelo nome (ex.: “Henkel”),
KM, tempo com trânsito e pedágio estimado ida + volta. Falta só a sua
conta Google e publicar a função no Supabase. **A chave nunca vai no
código do app nem no chat** — ela fica só como segredo no Supabase.

Enquanto isso não for feito, o app continua funcionando com a busca
gratuita atual (endereço pela rua, pedágio manual).

## 1. Google Cloud

1. Acesse o Google Cloud Console e crie um projeto, ex.: `controle-app`.
2. Ative o **faturamento** do projeto (cartão). Sem isso as APIs não
   respondem, mesmo dentro da faixa gratuita.
3. Em **APIs e serviços → Biblioteca**, habilite:
   - **Places API (New)**
   - **Routes API**
4. Em **APIs e serviços → Credenciais**, crie uma **chave de API** e
   restrinja a chave a essas duas APIs (restrição de API). Não precisa
   de restrição de site/IP, porque quem chama é o servidor (Supabase),
   não o navegador.
5. Em **Faturamento → Orçamentos e alertas**, crie um alerta baixo
   (ex.: R$ 10) para ser avisado se algo sair do esperado.
6. Opcional, recomendado: em **APIs e serviços → Quotas**, coloque um
   limite diário confortável nas duas APIs, para travar qualquer abuso.

## 2. Supabase

1. No painel do Supabase do projeto, abra **Edge Functions → Secrets**
   (ou **Project Settings → Edge Functions**) e cadastre:
   - Nome: `GOOGLE_MAPS_API_KEY`
   - Valor: a chave criada no passo 1.4
2. Publique a função que já está neste repositório
   (`supabase/functions/google-maps/`):
   - Pelo painel: **Edge Functions → Deploy a new function**, nome
     `google-maps`, colando o conteúdo de `index.ts` e `normalize.ts`; ou
   - Pela CLI, na pasta do projeto:
     `supabase functions deploy google-maps`
     (e o segredo também pode ir por CLI:
     `supabase secrets set GOOGLE_MAPS_API_KEY=SUA_CHAVE` — rode isso só
     no seu terminal, sem colar a chave em chat nenhum.)

## 3. Teste

1. Feche e abra o app, faça login e vá na aba **Orçamento**.
2. No destino, digite **Henkel** — deve aparecer “Henkel LTDA” com o
   endereço de Jundiaí para selecionar.
3. Selecione início e destino: KM, tempo e o campo **Pedágios** devem
   preencher sozinhos, com ida e volta separados na mensagem abaixo do
   botão. O pedágio é **estimativa** e continua editável.
4. Não coloque o pedágio de volta no **Valor adicional**: ele já entra
   somado no campo Pedágios.

## Custos

Places (autocomplete/detalhes) e Routes (rota com pedágio) têm faixas
gratuitas mensais por tipo de chamada, na ordem de milhares de
chamadas por mês. Para o uso de um motorista orçando viagens, a
tendência é ficar dentro do gratuito — mas isso **não é garantia**:
o faturamento precisa estar ativo, as faixas podem mudar e uso acima
delas é cobrado. Confira os valores atuais no console do Google Cloud
e mantenha o alerta de orçamento do passo 1.5.
