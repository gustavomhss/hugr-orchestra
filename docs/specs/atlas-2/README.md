# Atlas 2.0 — revisão AT2-R1

Contrato de produto e execução ajustado após a revisão adversarial, em 30 de novembro de 2026.

## Documentos

- [PLAN.md](PLAN.md): plano completo, navegação, modelo visual, sete épicos, inventários e resolução dos dez achados.
- [CONTRACTS.md](CONTRACTS.md): contratos operacionais de fontes, cobertura, impacto, preparação, retomada, artefatos, trabalho e aceite.
- [acceptance.json](acceptance.json): registro de achados, responsáveis funcionais, pacotes citados e gates pendentes.
- [REVIEW.md](REVIEW.md): revisão adversarial preservada com resolução da revisão AT2-R1.

## Autoridade e estado

PLAN.md, CONTRACTS.md e acceptance.json no **commit Git que contém esta revisão** são o contrato autoritativo AT2-R1. Cada WP deve registrar esse SHA em contractCommit e a base real de implementação em baseCommit. A revisão técnica examinou `b93b5163afa98296b3682cbdac7159d5cd2df70c`; uma mudança posterior dessa base exige conferir somente o delta relevante ao pacote.

Os dez achados estão resolvidos **no planejamento**. BASE, as implementações dos contratos e seus gates de produto continuam PENDING. Este commit contém documentação; não demonstra que as capacidades propostas estejam implementadas.

## Apresentação e histórico

- [Plano no ChatGPT](https://chatgpt.com/space/page_8e1d7232a604819199f6c5e71edfca0e).
- [Revisão adversarial no ChatGPT](https://chatgpt.com/space/page_073918bd684081918243c3ff5917e641).

As Pages apresentam o plano e o review e apontam ao commit imutável. Em caso de divergência, vale o contrato versionado adotado pelo WP. O código e a evidência observada determinam o que está efetivamente implementado.

## Próxima entrega

AT2 BASE, com saída única B01–B08: inventário, contratos, identidade de leitura, fronteiras do host, orçamento medido, protocolo de aceite e fatia vertical real com três referências visuais. As provas dos demais contratos ficam nos WPs responsáveis. Nenhum gate de implementação é marcado como aprovado por esta revisão documental.

