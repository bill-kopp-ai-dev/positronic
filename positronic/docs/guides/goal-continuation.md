# Continuação de goal no V2

O opt-in fica desligado ao criar um goal. `create` e `edit` aceitam `continuation` `off` ou `on`. A CLI `goal continuation --set on|off` altera o mesmo campo. A leitura HTTP, a CLI `goal status` e o `/goal-workshop` mostram o opt-in, o estado visível e o motivo curto. Abrir o workshop só lê o registro.

O piloto revisa uma vez quando a sessão fica ociosa e o opt-in está ligado. Uma entrada humana seguinte impede a próxima revisão. Com o opt-in desligado, a fronteira não admite continuação e o drain publica `idle`.

Limites deste piloto:

- não há trabalho em segundo plano;
- a continuação não herda grants de agenda;
- há uma revisão por fronteira de ociosidade;
- a recuperação não repete um turno que já pode ter produzido efeito.
