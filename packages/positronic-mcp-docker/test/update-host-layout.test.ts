import { expect, test } from "bun:test"
import { UpdateHostLayout } from "../src/update-host-layout"

test("all compose services must use the same writable host barrier mount", () => {
  const directory = "/home/operator/positronic/update"
  const service = { environment: { POSITRONIC_UPDATE_BARRIER_DIR: directory },
    volumes: [{ type: "bind", source: "/home/operator/positronic", target: "/home/operator/positronic" }] }
  const compose = { services: { agent: service, worker: service } }
  expect(() => UpdateHostLayout.validate(compose, directory, ["agent", "worker"])).not.toThrow()
  expect(() => UpdateHostLayout.validate({ services: { ...compose.services, tui: { profiles: ["interactive"] } } }, directory, ["agent", "worker"])).not.toThrow()
  expect(() => UpdateHostLayout.validate({ services: { ...compose.services, tui: { profiles: [] } } }, directory, ["agent", "worker"])).toThrow("inventory mismatch")
  expect(() => UpdateHostLayout.validate(compose, directory, ["agent"])).toThrow("inventory mismatch")
  expect(() => UpdateHostLayout.validate({ services: { agent: { ...service, environment: {} } } }, directory, ["agent"])).toThrow("no shared update barrier")
  expect(() => UpdateHostLayout.validate({ services: { agent: { ...service, volumes: [{ ...service.volumes[0], read_only: true }] } } }, directory, ["agent"])).toThrow("not shared and writable")
  expect(() => UpdateHostLayout.validate({ services: { agent: { ...service, volumes: [{ ...service.volumes[0], source: "/other" }] } } }, directory, ["agent"])).toThrow("not shared and writable")
  expect(() => UpdateHostLayout.validate({ services: { agent: { ...service, volumes: [...service.volumes, { type: "tmpfs", target: directory }] } } }, directory, ["agent"])).toThrow("ambiguous barrier mounts")
})
