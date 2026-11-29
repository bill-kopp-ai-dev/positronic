# Permissions and host policy

Agent permissions and host executor policy are separate controls. A grant or registration alone does not prove availability.

Availability depends on the installed release, runner, configuration and effective permissions. [Interface inventory](../../../inventory.md).

## Namespace and overview references

- [policy](policy.md)

## Agent tools

- [`runtime_policy_get`](tools/runtime_policy_get.md)
- [`runtime_policy_operation`](tools/runtime_policy_operation.md)
- [`runtime_policy_update`](tools/runtime_policy_update.md)

## Individual service contracts

- [`experimental.positronic.policy.authorize`](contracts/experimental.positronic.policy.authorize.md)
- [`experimental.positronic.policy.document`](contracts/experimental.positronic.policy.document.md)
- [`experimental.positronic.policy.session.clear-rules`](contracts/experimental.positronic.policy.session.clear-rules.md)
- [`experimental.positronic.policy.session.set-rules`](contracts/experimental.positronic.policy.session.set-rules.md)

See the [CLI](../../../cli.md) and [API](../../../api.md) inventories for other entry points.

## Operational references

- [Executor Policy](executor-policy.md)
