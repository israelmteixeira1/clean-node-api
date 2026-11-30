# Unicidade de email de contas

A aplicação cria, ao conectar, um índice único `{ email: 1 }` em `accounts`, antes de aceitar requisições. O índice garante unicidade mesmo entre processos concorrentes; a verificação prévia continua apenas como otimização. Uma colisão desse índice retorna o mesmo erro de email em uso (HTTP 403) do cadastro sequencial; erros de outros índices ou do banco continuam sendo propagados.

## Compatibilidade

Não há normalização nova: o middleware apenas verifica se o texto não é vazio após `trim`, sem modificar o valor; a validação de email e as consultas usam o valor recebido. Com a collation padrão simples, `Case@example.com` e `case@example.com` continuam distintos; login permanece exato. Mudanças para comparação insensível a maiúsculas ou remoção de espaços exigiriam migração, análise de conflitos e alteração coordenada de cadastro e login. Se a coleção tiver collation padrão diferente, consulte suas opções e avalie sua semântica antes do deploy; o índice e as consultas herdam essa collation.

## Antes do deploy: auditoria sem alterações

Faça backup e execute estes comandos **no banco alvo correto**, com acesso somente de leitura. O primeiro identifica grupos duplicados por valor exato para emails escalares (incluindo ausentes/null) e retorna o email agrupado e os IDs correspondentes. Não publique essa saída em logs públicos. Verifique também tipos anormais, pois arrays têm semântica de índice multikey e podem gerar conflitos não detectados pelo agrupamento simples.

```javascript
// No mongosh, selecione primeiro o banco correto. Para a semântica binária padrão:
db.accounts.aggregate([
  { $group: { _id: { $ifNull: ['$email', null] }, ids: { $push: '$_id' }, count: { $sum: 1 } } },
  { $match: { count: { $gt: 1 } } },
  { $sort: { count: -1 } }
], { collation: { locale: 'simple' } })

db.accounts.aggregate([
  { $project: { emailType: { $type: '$email' } } },
  { $match: { emailType: { $ne: 'string' } } },
  { $group: { _id: '$emailType', ids: { $push: '$_id' }, count: { $sum: 1 } } }
])

db.accounts.getIndexes()
db.getCollectionInfos({ name: 'accounts' })
```

Se a coleção usar outra collation, refaça a auditoria com essa collation e verifique possíveis conflitos, inclusive de índices existentes. O índice único não é esparso: mais de um email ausente ou null também impede sua criação. Na presença de duplicatas, tipos inválidos ou incompatibilidade de índice, a inicialização falha e fecha a conexão; nenhum registro é excluído ou mesclado automaticamente. Faça revisão e saneamento por procedimento aprovado pelo responsável pelos dados, preservando backup e vínculos, antes de reiniciar. Se não houver permissão para criar índices, a inicialização também falhará. Não execute comandos destrutivos apenas para forçar o deploy.
