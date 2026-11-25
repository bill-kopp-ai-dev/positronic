# Diretório Positronic

A apresentação do produto e os caminhos para desenvolvimento e operação estão no [README da raiz](../README.md). Este diretório reúne suporte e documentação do fork dentro do monorepo.

- [`docs/`](docs/README.md): arquitetura, guias, decisões, capabilities, planos e registros datados. Consulte o [índice de planos](docs/plans/README.md) para trabalho e histórico.
- [`build/`](build/) e [`scripts/`](scripts/): empacotamento, ferramentas de desenvolvimento, build e verificação.
- [`runtime/`](runtime/), [`compose/`](compose/) e [`systemd/`](systemd/): suporte de execução e serviços para os ambientes correspondentes.
- [`share/`](share/): templates e assets que podem ser incluídos em releases e instalados no HOME do agente.
- [`tests/`](tests/): fixtures e regressões do suporte Positronic.
- [`upstream/`](upstream/): mapa de origem, famílias e catálogo de patches da base incorporada.

O [inventário do repositório](docs/reference/REPOSITORY_ORGANIZATION_INVENTORY.md) registra os consumidores conhecidos e as pendências de classificação. Para o Journal Navigator, consulte o [guia e mapa de teclas](docs/guides/JOURNAL_MAINTENANCE.md#journal-navigator). As [instruções do projeto](AGENTS.md) orientam alterações neste checkout.
