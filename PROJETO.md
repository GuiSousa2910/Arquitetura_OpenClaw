# Maestro: contexto do projeto

## Problema
Usar uma assinatura de IA por vez faz o trabalho parar quando a cota acaba e gasta modelos caros em tarefas simples.

## Objetivo
O OpenClaw coordena agentes especializados. Cada tipo de tarefa vai para o modelo adequado e mais barato.
Quando uma assinatura chega ao limite de cota, ela vai para o fim da cadeia e outra assume.

## Assinaturas
| Assinatura | Papel | Situação |
|---|---|---|
| Codex (ChatGPT) | Principal | Permanente |
| GitHub Copilot (conta da empresa) | Implementação e tarefas de alto volume | Única conta Copilot; o dono confirmou que a política permite o uso em qualquer projeto |
| Claude | Arquitetura e revisão, pelo programa oficial (Claude CLI como provedor `anthropic/...`) | **Temporária: pode ser cancelada** |

Regra: nenhum agente depende só do Claude. Desligar a assinatura no painel basta para removê-la.
Um quarto provedor entra como um novo item em `slots` no arquivo `~/.openclaw-maestro/maestro.json`.

## Papéis
| Agente | Função |
|---|---|
| main | Planeja e delega; não implementa |
| arquiteto | Arquitetura e decisões difíceis |
| backend | Backend, APIs e dados |
| frontend | Interfaces |
| testes | Testes e reprodução de bugs |
| revisor | Revisão com outra família de modelo |
| rapido | Tarefas triviais |
| fusion | Análise difícil ou segunda opinião com Copilot Fusion, somente leitura |

O effort de cada agente é escolhido no painel. No Fusion, o nível é o próprio modelo (`standard`, `high`, `max`).

## Planejamento, tarefas e projetos
- Quem planeja é escolhido em **Agentes e roteamento**; hoje é o `fusion`. O `main` coordena a execução.
- Cada regra de tarefa pode ter um effort próprio, que vale só para aquela delegação.
- Os projetos ficam na aba **Projetos**: projeto-a, projeto-b, projeto-c e projeto-d, em `C:\Users\usuario-windows\Documents`.
- Tarefa em dois projetos usa um subagente por pasta, em paralelo.
- Atenção: o código lido por um agente é enviado à assinatura do modelo dele, inclusive às contas pessoais.
- Decisão do dono (1º/12/2026): os quatro projetos podem usar todas as assinaturas, sem restrição ao Copilot da empresa.
- Comandos de terminal pedem aprovação no chat. Execuções sem ninguém para aprovar são negadas.

## Copilot: quem é quem
| Nome | O que é | Uso |
|---|---|---|
| `github-copilot/...` | Modelos do Copilot dentro do OpenClaw | Agentes: cota visível, contagem de tokens e troca automática |
| `copilot-fusion/...` | Plugin deste repositório que chama o Copilot CLI no modo Fusion | Agente `fusion` |
| `acp:copilot` | Copilot CLI como programa externo | Não usado |
| Copilot no VS Code | Editor, fora do OpenClaw | Livre |

Todos consomem a mesma assinatura da empresa.

As cadeias de modelos são configuradas no painel, a partir do catálogo real das contas.

## Custo
- O Copilot cobra por AI Credits (por token) desde 1º de junho de 2026. O painel estima os créditos com o custo calculado pelo OpenClaw.
- A estimativa conta apenas o uso feito pelo OpenClaw.

## Segurança
- Gateway e painel escutam só em `127.0.0.1`.
- Comandos fora da lista permitida pedem aprovação (`openclaw exec-policy preset cautious`).
- **Gravar arquivos não pede aprovação**, nem fora da pasta do agente. Testado em 1º/12/2026 com o Claude; `backend` e `frontend` também gravaram sem pedir.
- `arquiteto`, `revisor` e `fusion` são somente leitura (opção **Somente leitura** no painel). Os comandos do
  `arquiteto` e do `revisor` continuam pedindo aprovação.
- Programas externos por ACP estão em `approve-reads`; nenhuma cadeia os usa hoje.
- O sandbox está desligado: um agente pode acessar arquivos fora da própria pasta.
- Credenciais ficam em `~/.openclaw`. Nunca entram neste repositório.
