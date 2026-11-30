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

O valor explícito evita herdar `MONGO_URL` local ou de `.env`; substitua-o apenas para usar intencionalmente outro MongoDB acessível pelo container. O Compose repassa `CORS_ALLOWED_ORIGINS` e `TRUSTED_PROXIES` do ambiente ou `.env`, ambos vazios por padrão: nenhuma origem CORS é autorizada e nenhum proxy é confiável. Configure-os conforme a implantação. O Compose usa Node 22, não publica o MongoDB no host e preserva `./data`. O MongoDB do Compose não tem autenticação: use-o apenas em ambiente isolado, nunca em produção sem configuração segura.

## Jornada da API

As rotas usam JSON e prefixo `/api`. Os exemplos ilustram os contratos do código e dos testes: IDs e tokens são ilustrativos e devem ser substituídos pelos retornados pela sua instalação.

1. **Cadastre uma conta** com `POST /api/signup`:

   ```json
   {"name":"Ana","email":"ana@example.com","password":"senha-exemplo","passwordConfirmation":"senha-exemplo"}
   ```

   Resposta `200`: `{"accessToken":"<token>"}`. Novas senhas devem ter ao menos 8 pontos de código Unicode e no máximo 72 bytes UTF-8, sem serem compostas apenas de espaços. A confirmação deve ser igual. Para entrar depois, use `POST /api/login` com `{"email":"ana@example.com","password":"senha-exemplo"}`; a resposta também contém `accessToken`. O token expira em uma hora e o login substitui o token anterior.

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

## OpenAPI, demonstração e CORS

O contrato independente [OpenAPI 3.0](docs/openapi.json) descreve as rotas; ele não é servido automaticamente pela API. O [guia de demonstração](docs/demonstracao.md) explica como usar uma UI local confiável e preparar uma conta administradora de demonstração. Não envie tokens ou credenciais reais a ferramentas online. O teste de contrato exercita respostas HTTP com Supertest e MongoDB isolado, mas não cobre todos os cenários nem valida uma interface Swagger.

Para uso no navegador, configure na API uma lista separada por vírgulas, por exemplo `export CORS_ALLOWED_ORIGINS='http://localhost:8080,http://localhost:3000'`. A comparação é exata, incluindo esquema e porta; sem lista não há origem autorizada. Preflights autorizados recebem `204`; preflights com origem, método ou cabeçalho não permitido recebem `403`. Outras requisições de origem não autorizada seguem sem o cabeçalho de autorização CORS. São aceitos `Content-Type`, `Authorization` e `X-Access-Token`; não há suporte a credenciais CORS. CORS controla acesso do navegador, não autentica clientes nem substitui TLS ou autorização.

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

O login limita por processo a 10 requisições em uma janela fixa de 15 minutos por IPv4 ou prefixo IPv6 /64, inclusive sucessos e entradas inválidas; IPv6 mapeado compartilha a cota do IPv4 correspondente. Exceder retorna `429` e `Retry-After` em segundos. O limite é apenas em memória, reinicia com o processo, não é compartilhado entre instâncias e comporta 10.000 entradas. Com a tabela cheia, novos endereços recebem `429` até a limpeza liberar espaço (fail closed); os já registrados continuam sujeitos à própria cota. Isso evita o bypass, mas a saturação pode indisponibilizar o login para clientes legítimos. NAT e clientes no mesmo /64 compartilham cota; ataques distribuídos por IPs ou prefixos distintos ainda podem contorná-la. Use controles externos, observabilidade e testes de carga.

Por padrão `TRUSTED_PROXIES` vazio desativa `trust proxy`: usa-se o IP da conexão direta, e clientes atrás do mesmo proxy podem compartilhar a cota. Atrás de proxy, defina `TRUSTED_PROXIES` como lista separada por vírgulas dos IPs ou CIDRs específicos dos proxies confiáveis; valores inválidos, booleanos, contagens de saltos e CIDRs `/0` impedem a inicialização. Restrinja o acesso direto à API e assegure que o proxy de borda remova ou reescreva cabeçalhos de encaminhamento enviados pelo cliente. Uma lista ampla demais permite falsificação; uma lista incompleta pode agrupar clientes. Valide o IP resolvido na implantação; consulte [segurança do login](docs/seguranca-login.md).

Senhas legadas fracas, apenas com espaços ou com mais de 72 bytes continuam aceitas no login para compatibilidade; bcrypt considera apenas os primeiros 72 bytes. Planeje redefinição segura dessas senhas. Tokens antigos sem expiração podem ser aceitos enquanto o segredo antigo continuar em uso: faça rotação do segredo ao atualizar. A aplicação requer revisão adicional de segurança, TLS e configuração adequada antes de produção.
