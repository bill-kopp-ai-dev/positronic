<p align="center">
  <a href="../README.md"><img src="../docs/assets/readme/mark.png" width="72" alt="Positronic"></a>
</p>

# Diretório Positronic

A [apresentação do produto](../README.md) e a [documentação pública](../docs/README.md) estão nos pontos de entrada da raiz. Este diretório reúne suporte de build e runtime. Os [registros de desenvolvimento](docs/README.md) do Positronic incluem decisões, planos, relatórios e evidências.

- [`docs/`](docs/README.md): registros de desenvolvimento, decisões e evidências. Consulte o [índice de planos](docs/plans/README.md) para trabalho e histórico.
- [`build/`](build/) e [`scripts/`](scripts/): empacotamento, ferramentas de desenvolvimento, build e verificação.
- [`runtime/`](runtime/), [`compose/`](compose/) e [`systemd/`](systemd/): suporte de execução e serviços para os ambientes correspondentes.
- [`share/`](share/): templates e assets que podem ser incluídos em releases e instalados no HOME do agente.
- [`tests/`](tests/): fixtures e regressões do suporte Positronic.
- [`upstream/`](upstream/): mapa de origem, famílias e catálogo de patches da base incorporada.

O [inventário do repositório](docs/reference/REPOSITORY_ORGANIZATION_INVENTORY.md) registra os consumidores conhecidos e as pendências de classificação. Para o Journal Navigator, consulte o [guia e mapa de teclas](docs/guides/JOURNAL_MAINTENANCE.md#journal-navigator). As [instruções do projeto](AGENTS.md) orientam alterações neste checkout.
