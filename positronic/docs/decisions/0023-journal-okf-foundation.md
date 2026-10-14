# ADR 0023 — Fundação privada do Journal OKF

- **Status:** Accepted para G0/E1 e J-1, autorizado pelo operador em 2026-10-14. Corte de produção depende de G2.
- **Date:** 2026-10-14
- **Supersedes:** ADR 0008 parcialmente, quanto ao formato/API final e à escrita de conteúdo.
- **Companions:** ADRs 0005, 0011, 0022 e plano Journal v9.

## Decisão

Referência normativa fixada para estes ensaios: [OKF SPEC v0.2, commit `30d3228e1997f6626a5f160e74d1a8b346cd2d7b`](https://github.com/GoogleCloudPlatform/knowledge-catalog/blob/30d3228e1997f6626a5f160e74d1a8b346cd2d7b/okf/SPEC.md), consultado em 2026-10-14. Atualizar a referência exige rever as fixtures de conformidade.

Notas usam [OKF v0.2](https://github.com/GoogleCloudPlatform/knowledge-catalog/blob/main/okf/SPEC.md), com frontmatter YAML seguro. A identidade lógica é `(bundleId, noteId)`; o Concept ID acompanha o caminho físico. Campos desconhecidos do documento são preservados. Requests têm schemas fechados. `generated` é preenchido pelo servidor; a API inicial não aceita `verified` nem fontes declaradas pelo cliente. A origem inicial é a sessão autenticada do escritor. Fontes adicionais e sínteses multifonte exigem um contrato posterior de concessões representáveis.

`journal-state/` é estado operacional privado, pertencente ao servidor, separado do bundle. Guarda identidade, ACL, revisão aceita, intenções e resultados de operações. O índice SQLite é descartável e usa tabelas próprias `journal_notes_v1` em `.positronic/state.sqlite`; o bundle global usa banco próprio no estado operacional. Reconstruir índice não concede acesso a arquivos desconhecidos. Divergências externas são recusadas, inclusive remoção de proteção no YAML.

A implementação E1 fica opt-in por `POSITRONIC_JOURNAL_OKF=1`. A versão antiga continua funcionando até G2; o novo caminho recusa legado não convertido. Não há migração automática. Ao existir um bundle novo, o escritor legado é bloqueado para esse alvo. O adaptador HTTP preserva o composto antigo calculando summaries autorizados das notas novas.

## Autoridade e transporte

`JournalAccess` na camada servidor é a entrada operacional única de HTTP, CLI e tools. O pacote Journal implementa storage e contratos neutros, sem importar o runtime. HTTP autenticado representa o operador dono deste HOME, como as superfícies operacionais existentes; bearer não representa uma sessão de agente nem uma delegação. Isso não cria identidades remotas por token. Escrita de conteúdo pelo operador é negada antes da resolução do alvo. Tools derivam sessão e regras do contexto server-owned; a autoridade valida a existência da sessão. Runtime sem delegação específica é negado.

As permissões iniciais são `journal_read`, `journal_provenance`, `journal_append`, `journal_update` e `journal_archive`. Policy deny prevalece sobre defaults. `ask` exige reconhecimento pelo canal que o pode obter. Operador lê notas mediante policy de conteúdo/proveniência e acesso ao projeto; agente lê somente a própria classe de sessão neste estágio. Não há compartilhamento implícito entre sessões. Grants são recalculados em cada chamada, inclusive cursor, idempotência e consulta de operação. Operações são visíveis apenas ao principal emissor atualmente autorizado.

CLI humana usa HTTP com autenticação e não aceita `invoker`. Append/update são executados por tools de sessão; a CLI recusa escrita humana com orientação para `/journal-add`. A consulta de operações usa o mesmo envelope de resultado em HTTP/tools/CLI.

## Limites e durabilidade iniciais (J-P1/J-P2)

- Documento completo UTF-8: 8 KiB; página: até 100 summaries; índice HTTP/composto legado: 256 KiB; até 512 notas por bundle.
- Quota gerenciada: 16 MiB por bundle incluindo seu estado; 64 MiB para journals, journal-state e journal-backups. Memory não participa deste hard limit; a coordenação conjunta fica em J-16. Reserva mínima de recovery/disco: 64 KiB. Admissão inclui estado novo e temporários. Saturação bloqueia crescimento.
- Identificadores de request são handles HMAC emitidos pelo servidor, vinculados a alvo/principal, com validade de 30 dias. Expirados retornam conflito mesmo após coleta do resultado. No máximo 4096 operações por bundle; saturação bloqueia novas admissões. Somente resultados terminais expirados podem ser coletados; nenhuma intenção incerta é descartada.
- Lock entre processos reutiliza `FileLock` do core: recuperação somente de PID comprovadamente morto no mesmo host. Nenhum timeout transfere propriedade de um writer vivo. Operações são serializadas no HOME, coordenando quota e reservas de requestId.
- Intenção durável precede publicação por temporário privado, fsync, rename e fsync do diretório. Após crash, revisão publicada que coincide com intenção é reconhecida; intenção sem publicação é encerrada sem commit, sem publicar conteúdo sob grants antigos. Divergência é conflito. Falha de índice depois da publicação retorna `committed: true` e projeções pendentes.
- Cada resultado separa commit local de projeção Memory. Antes de J-7, Memory fica explicitamente `pending`; não há falsa afirmação de sincronização.

O footprint total do SQLite compartilhado de projeto e o storage Memory ficam fora da cobertura inicial do hard limit dos diretórios HOME acima. A admissão reserva conservadoramente espaço para reconstrução da projeção local, incluindo rollback/temporários e tamanho máximo das notas; não declara quota conjunta já aplicada a outros writers. A cobertura ampliada fica em J-16.

Grants e revisão aceita são conferidos novamente sob lock, imediatamente antes de publicar. A decisão de autorização tem esse ponto de linearização; uma revogação posterior não desfaz um arquivo já publicado. Edição concorrente fora da aplicação é rechecagem de divergência, nunca uma intenção autorizada de atualização.

Archive conserva documentos e identidade. Não há purge, limpeza de backups nem automação autorizada por esta decisão. O corte/remoção dos cinco métodos legados e a integração de contexto/Memory exigem os demais itens de G2.

## Consequências

A reserva de cada intenção é persistida e contabilizada nas admissões de todos os bundles sob o lock por HOME; commit com índice pendente conserva sua reserva até recovery/reindexação. Cancelamento do transporte aguarda a Promise do storage terminar antes de liberar o lock. Assim, outra operação não usa a capacidade reservada nem publica em concorrência com uma escrita ainda em andamento.

E1 entrega uma fundação privada verificável. A serialização por HOME e os limites de corpus priorizam recuperação e isolamento; não constituem desenho de escala ilimitada. G0 registra baseline antes das mudanças; G1 exige testes de crash, lock, ACL, CAS e contrato. Nenhum estado do HOME real é convertido durante a execução.
