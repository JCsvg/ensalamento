# Campus: Software de Ensalamento

[**Abrir demo**](https://jcsvg.github.io/ensalamento/) · Grade semanal, comparação de cenários e pré-requisitos

Consulte a semana de uma sala, procure espaços livres e resolva mudanças de sala sem sobrepor duas aulas.

FastAPI, Python 3.14.8, SQLAlchemy, Alembic, React 19, TypeScript, TanStack Query e PostgreSQL 17.

[![Campus · Simulador de grade semanal](docs/demo.png)](https://jcsvg.github.io/ensalamento/)

[Tela inicial da versão local](docs/inicio.png)

## Simulador de grade

A demo gera a grade no navegador para Ciência da Computação e Sistemas de Informação, com turmas, docentes e salas fictícios.

- **Mover**, em cada aula, marca os horários válidos, oferece troca quando uma só aula impede e explica cada bloqueio. A regra está em [moves.ts](web/moves.ts).
- A grade fica salva no navegador, por curso. **Copiar link** leva grade e configuração no próprio endereço, e quem abre decide se guarda.
- A impressão sai em uma página A4 paisagem com o nome do curso.

## Execução com Docker

Use Docker Compose e OpenSSL. Na raiz do clone, rode uma vez `sh configure` para gerar o arquivo local `.env` com valores aleatórios. O script preserva um arquivo existente.

```bash
git clone https://github.com/JCsvg/ensalamento.git
cd ensalamento
sh configure
docker compose up --build
```

Abra [localhost:8102](http://localhost:8102). Aguarde as migrações e os dados iniciais. Para parar sem perder dados, rode `docker compose down`.

A senha inicial dos perfis está em `DEMO_PASSWORD` no arquivo local. Consulte os e-mails no [Mailpit](http://localhost:8202). Nenhuma mensagem sai para a internet.

## Guia de uso e leitura do código

### Roteiro de consulta

1. A sala B-201 abre com aulas do semestre. No celular, deslize a lista de salas na horizontal. Na grade, use as setas para mudar o foco e Enter para abrir os detalhes. Em **Salas livres**, pesquise por data ou por dia da semana no período 1.
2. Entre como `professor@campus.test`, abra **Agenda**, escolha uma aula e solicite uma mudança. Use a sala 2 para testar uma alternativa.
3. Abra uma janela privada como `coordenacao@campus.test`. Em **Pedidos**, aprove a mudança. A grade original libera o horário e a nova sala recebe a aula. Confira o e-mail no Mailpit.
4. Entre como `admin@campus.test` para gerenciar contas, blocos, salas, períodos e feriados. Os dados iniciais usam departamento 1, professor 3 e turmas de 1 a 6. O perfil `visitante@campus.test` coordena o segundo departamento e permite testar uma recusa 403.

### Como uma turma vira uma grade

[POST /sections/{id}/slots](api/main.py) recebe dia da semana (1 para segunda, 6 para sábado), horário e sala. [recurrences](api/calendar_service.py) percorre o semestre de sete em sete dias e pula os feriados. Cada data gera uma ocupação. Um evento é uma ocupação sem horário semanal.

Na [migração](api/migrations/versions/001_calendar.py), duas restrições GiST comparam intervalos semiabertos. Uma aula das 8h às 10h permite outra às 10h. Uma às 9h30 falha se a sala ou o professor já estiver ocupado. A consulta prévia identifica as datas em conflito. Os bloqueios seguem uma ordem fixa e o banco protege também gravações externas.

A troca de sala pode afetar uma data, as próximas ou a série. Os registros de auditoria guardam os valores anteriores e novos. Uma falha desfaz a operação inteira. Apenas o commit libera os avisos por e-mail. Para preservar os vínculos, a aplicação bloqueia alterações estruturais de turmas que já possuem horários.

### Contrato e testes

Abra [Swagger local](http://localhost:8102/docs) ou consulte o [OpenAPI](docs/openapi.json). Para buscar uma grade use `GET /api/v1/rooms/1/schedule?week=2026-W51`, trocando pela semana desejada. Horários trafegam com fuso e aparecem em America/Sao_Paulo.

O [cliente](web/api.ts) mantém o JWT de 15 minutos em memória e compartilha uma renovação entre requisições concorrentes. O cookie HttpOnly gira a cada uso. Reutilizar um token antigo revoga a família. HTTP local desativa Secure, que deve voltar a true em HTTPS.

[Grade](web/Grade.tsx) · [Testes PostgreSQL](api/test_calendar.py) · [Teste de teclado](web/Grade.test.tsx)

`mise run contract` atualiza o OpenAPI e os tipos em TypeScript. Revise os dois arquivos no mesmo commit. Os testes exercitam 30 disputas de criação e 30 de mudança, além de tentar gravar sobreposições diretamente no banco.

![Detalhes da aula de Algoritmos](docs/detalhe.png)

<details><summary>Versão para celular</summary>

<img src="docs/mobile.png" width="320" alt="Aulas da semana em 360 pixels">

</details>

## Desenvolvimento local

Use o mesmo `.env`. Pare a execução completa antes de iniciar o modo local. O mise lê as versões em [mise.toml](mise.toml). O banco de desenvolvimento fica em localhost:58502. A interface local usa [localhost:5173](http://localhost:5173).

```bash
mise trust
mise install
mise run setup
mise run dev
```

Em outro terminal, execute `mise run lint` e `mise run test`. Para isolar uma falha, rode `mise run backend` ou `mise run frontend`. Os testes de banco usam uma base separada com sufixo `_test`. A tarefa `mise run db:reset` apaga o volume deste projeto e recria os exemplos.

## Como revisar mudanças

Abra uma issue com o comportamento esperado. Crie uma branch como `feat/3-filtro` ou `fix/4-validacao`. Separe os commits por intenção, por exemplo `test: cobre entrada inválida` e `fix: valida os dados antes de salvar`. Abra um pull request para `main`, vincule a issue com `Closes #3` e confira o diff.

Considere a mudança pronta quando o fluxo principal e o caso de erro passarem, a documentação refletir a interface e as verificações do [CI](.github/workflows/ci.yml) estiverem verdes.

Implementação de referência para estudo, desenvolvida com assistência de IA.
