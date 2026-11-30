# Clean Node API

API REST de questionários: uma pessoa administradora cria enquetes, usuários autenticados respondem e consultam a apuração. Projeto em TypeScript organizado em camadas de domínio, casos de uso, apresentação e infraestrutura, com testes unitários e de integração.

## O que faz

- Cadastro e login com senha protegida por bcrypt e token JWT.
- Criação de questionários por admin e listagem paginada para usuários autenticados.
- Uma resposta por pessoa em cada questionário; uma nova escolha substitui a anterior. Apuração por alternativa no MongoDB.
- Validação de entrada e controle de acesso por papel.

**Stack:** Node.js 22–24, TypeScript, Express, MongoDB, bcrypt e JWT. Testes com Jest, Supertest e mongodb-memory-server.

## Executar localmente

Requisitos: Node 22–24, npm e MongoDB em execução. `JWT_SECRET` deve ter pelo menos 32 caracteres; use um valor aleatório e mantenha-o fora do repositório. Trocar o segredo invalida sessões existentes.

```sh
npm ci
export JWT_SECRET="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
export MONGO_URL='mongodb://127.0.0.1:27017/clean-node-api'
npm run build
npm start
```

A API usa `http://localhost:5050/api`; `PORT` é opcional (padrão 5050). Use um banco de desenvolvimento separado de dados importantes.

### Alternativa: Compose

Gere e exporte `JWT_SECRET` como acima; o build é feito no host antes de iniciar os serviços:

```sh
npm ci && npm run build
MONGO_URL='mongodb://mongo:27017/clean-node-api' docker compose up
```

O valor explícito evita herdar `MONGO_URL` local ou de `.env`; substitua-o apenas para usar intencionalmente outro MongoDB acessível pelo container. O Compose usa Node 22, não publica o MongoDB no host e preserva `./data`. O MongoDB do Compose não tem autenticação: use-o apenas em ambiente isolado, nunca em produção sem configuração segura. A execução do Compose não foi verificada nesta apresentação.

## Jornada da API

As rotas usam JSON e prefixo `/api`. Os exemplos ilustram os contratos do código e dos testes: IDs e tokens são ilustrativos e devem ser substituídos pelos retornados pela sua instalação.

1. **Cadastre uma conta** com `POST /api/signup`:

   ```json
   {"name":"Ana","email":"ana@example.com","password":"senha-exemplo","passwordConfirmation":"senha-exemplo"}
   ```

   Resposta `200`: `{"accessToken":"<token>"}`. Para entrar depois, use `POST /api/login` com `{"email":"ana@example.com","password":"senha-exemplo"}`; a resposta também contém `accessToken`. O token expira em uma hora e o login substitui o token anterior.

2. **Crie um questionário como admin**, enviando `x-access-token: <token>` em `POST /api/surveys`; substitua `<token>` pelo token obtido no login da conta administradora:

   ```json
   {"question":"Favorite?","answers":[{"answer":"A"},{"answer":"B"}]}
   ```

   Resposta `204`, sem corpo. São exigidas pelo menos duas alternativas com textos não vazios e distintos.

3. **Liste e escolha um questionário** com `GET /api/surveys?page=1&limit=20`, usando `x-access-token: <token>`. A resposta `200` é um array de questionários, cada um com `id`. `page` começa em 1; `limit` tem padrão 20 e máximo 100.

4. **Responda** com `PUT /api/surveys/<id>/result`, usando o mesmo cabeçalho e corpo `{"answer":"A"}`. Exemplo de resposta `200` após o primeiro voto em uma enquete sem votos:

   ```json
   {"surveyId":"<id>","total":1,"answers":[{"answer":"A","count":1},{"answer":"B","count":0}]}
   ```

   `GET /api/surveys/<id>/result` retorna o mesmo formato. Uma nova resposta da mesma conta substitui a anterior; uma alternativa inválida retorna `400`. A criação exige papel `admin`; listagem e resultados exigem autenticação.

### Administrador de desenvolvimento

Não há endpoint de promoção de administrador. Para desenvolvimento, cadastre uma conta e promova-a diretamente no banco apropriado com `db.accounts.updateOne({email: 'admin@example.com'}, {$set: {role: 'admin'}})` no `mongosh`; faça login novamente. Não exponha acesso administrativo ao banco.

## Testes

```sh
npm test                 # toda a suíte
npm run test:unit
npm run test:integration
npm run build
```

Os testes usam `mongodb-memory-server`, com banco isolado; na primeira execução é necessário baixar o binário MongoDB 7.0.14. Não apontam para `data/` nem para seu banco de desenvolvimento. Testes de erro existentes podem imprimir logs esperados.

## Dados legados e segurança

Na inicialização são criados índices únicos para `accounts.email` e para o par `surveyId`/`accountId` em `surveyResponses`, antes de aceitar requisições. Duplicatas impedem a inicialização: o índice de email não é esparso, portanto múltiplos valores ausentes ou `null` também conflitam. Faça backup e saneie os dados manualmente; nenhum registro é apagado automaticamente. Consulte [unicidade de email e auditoria prévia](docs/account-email-uniqueness.md) para compatibilidade, diagnóstico e migração.

Questionários legados com alternativas de texto idêntico retornam `409` ao consultar ou registrar resultado, sem alterar votos. Faça backup e corrija manualmente as alternativas e eventuais respostas antes de retomá-los; respostas antigas não distinguem alternativas com o mesmo texto.

Faltam proteção de força bruta, política de senhas e testes de carga. A aplicação não deve ser exposta em produção sem revisão adicional de segurança, TLS e configuração de CORS. Tokens antigos sem expiração podem ser aceitos enquanto o segredo antigo continuar em uso: faça rotação do segredo ao atualizar.
