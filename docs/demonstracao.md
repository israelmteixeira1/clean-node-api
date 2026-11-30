# Demonstração local

## Documentação interativa

`docs/openapi.json` é um contrato OpenAPI 3.0 independente, sem novas dependências nem alteração no servidor. Para experimentá-lo, use uma instalação **local e confiável** do Swagger UI ou de outro cliente OpenAPI. Por exemplo, com Docker disponível, na raiz do projeto:

```sh
docker run --rm -p 127.0.0.1:8080:8080 \
  -e SWAGGER_JSON=/spec/openapi.json \
  -v "$(pwd)/docs/openapi.json:/spec/openapi.json:ro" \
  swaggerapi/swagger-ui:v5.17.14
```

Abra `http://localhost:8080`; inicie a API separadamente em `localhost:5050` com seu MongoDB e `JWT_SECRET` configurados. Ajuste o servidor no arquivo se a API usar outro endereço. Se a versão da API exigir lista de origens CORS, configure `CORS_ALLOWED_ORIGINS=http://localhost:8080` no processo da API; o acesso interativo pelo navegador depende dessa permissão. O exemplo baixa uma imagem externa; em ambiente com exigências de supply chain, use uma imagem previamente auditada e fixada por digest. Não exponha a UI ou a API publicamente: a UI não autentica quem a abre. Prefira um ambiente de demonstração isolado, dados descartáveis e HTTPS se houver tráfego fora da máquina.

No Swagger UI, execute cadastro ou login, copie somente o valor `accessToken` da resposta para **Authorize** (campo `x-access-token`, sem prefixo Bearer) e use **Try it out**. Não salve tokens em arquivos, capturas de tela ou repositório, e não use editores online de terceiros com credenciais reais. Cadastro comum não cria administrador. `POST /surveys` exige administrador; demais operações de enquetes exigem conta autenticada. Ao terminar, feche a UI e encerre o container.

## Preparar um administrador sem credencial padrão

Use exclusivamente um banco de demonstração isolado, previamente identificado e com backup; nunca execute em produção. Cadastre uma conta comum pela API com senha forte e única escolhida pelo operador, sem copiá-la para comandos, histórico ou arquivos. Não compartilhe o token. A aplicação não possui rota de promoção: a promoção abaixo é uma operação administrativa direta e requer acesso autorizado ao MongoDB. O login deve ser feito após a promoção.

No `mongosh` conectado ao banco de demonstração correto, confirme `db.getName()` e localize a conta por seu email exato, fornecido pelo operador (a comparação de email depende da collation da coleção). Confira o `_id` e o email retornados antes de continuar:

```javascript
db.getName()
db.accounts.find({ email: '<EMAIL_DA_CONTA_CRIADA>' }, { email: 1, role: 1 })
```

Somente se houver exatamente uma conta esperada e ela **não tiver campo `role`**, substitua o ID pelo `_id` confirmado. O filtro evita sobrescrever uma função já existente; nenhuma senha é criada ou alterada:

```javascript
const demoId = ObjectId('<ID_CONFIRMADO>')
db.accounts.updateOne({ _id: demoId, role: { $exists: false } }, { $set: { role: 'admin' } })
db.accounts.findOne({ _id: demoId }, { email: 1, role: 1 })
```

Verifique `matchedCount: 1`, `modifiedCount: 1` e `role: 'admin'`; caso contrário pare e investigue. Faça login e use o novo token para testar. Ao concluir, remova a promoção apenas se ainda for a mesma conta e o papel continuar `admin`:

```javascript
db.accounts.updateOne({ _id: demoId, role: 'admin' }, { $unset: { role: '' } })
db.accounts.findOne({ _id: demoId }, { email: 1, role: 1 })
```

Verifique o resultado; invalide a sessão conforme o procedimento do ambiente e descarte os dados de demonstração de forma apropriada. Remover o papel impede o acesso administrativo, mas não exclui a conta nem invalida automaticamente o token.
