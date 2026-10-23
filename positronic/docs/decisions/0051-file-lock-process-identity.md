# ADR 0051 — Identidade de processo no FileLock

- **Status:** Accepted
- **Date:** 2026-10-23
- **Phase:** manutenção do core / ponte nativa
- **Family:** core-boundary (ADR 0043)
- **Deciders:** operador (solicitação de solucionar issue 0025) + agente

## Context

PID identifica um número reutilizável, não um processo. A issue 0025 demonstrou
que um PID reciclado após reboot bloqueia a HOME indefinidamente.

## Decision

Estender todos os registros FileLock com `boot` (boot_id Linux) e `start`
(campo 22 de /proc/PID/stat, separando após o último parêntese). Manter token,
pid, host e startedAt; preservar caminhos, domínio de exclusão e reexport do
platform. Ausência de /proc publica identidade vazia, nunca evidência positiva.

Recuperar somente registros com host local e PID inteiro positivo quando:

- o kernel confirma ESRCH; ou
- boot e start registrados são strings válidas não vazias, o boot local é
  conhecido e diverge do registrado; ou
- as identidades de boot coincidem e os ticks válidos de início divergem.

Registros legados continuam recuperáveis por ESRCH, preservando o contrato
existente de dono morto. PID vivo sem identidade completa, host divergente,
JSON inválido e evidência indisponível permanecem bloqueados. Não inferir morte
por idade, startedAt, nome do executável ou timeout. O hostname continua sendo
a fronteira local existente; locks entre máquinas com hostname idêntico ou
namespaces /proc incompatíveis não são suportados por este protocolo.

A recuperação mantém o guard exclusivo `.recovery`, releitura byte a byte do
owner antes do rename e release condicionado ao token. Não migrar locks antigos.

O installer Python aplica as mesmas regras conservadoras antes de substituir
uma release. Ele não depende de executar o runtime que está substituindo e
não remove o lock: a recuperação continua pertencendo ao FileLock.

## Validation and consequences

Testes exercitam PID vivo com boot anterior, reciclagem no mesmo boot, dono
vivo, registros legados e desconhecidos e exclusão entre processos. A mesma
matriz se aplica ao installer. Catálogo da família core-boundary regenerado.
A correção instalada exige build com Bun fixado, preservação da configuração
e reinício da autoridade/TUI. Doctor e mudanças de daemon ficam fora do escopo.
