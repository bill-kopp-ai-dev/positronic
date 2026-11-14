import { expect, test } from "bun:test"
import { generateKeyPairSync } from "node:crypto"
import { PlacementSignature } from "../../src/server/placement-signature"

const keys = generateKeyPairSync("ed25519", {
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
})
const url = "https://agent-server/experimental/positronic/sessions/ses_a/project?directory=%2Fhome"
const now = 1_800_000_000_000

test("signed placement binds request bytes and instance and rejects replay", async () => {
  const authority = PlacementSignature.verifier(keys.publicKey)
  const sign = PlacementSignature.signer(keys.privateKey)
  const request = new Request(url, { method: "POST", body: '{"selection":"global"}' })
  const signed = await sign(request, authority.instance, now)
  const changed = new Request(url, { method: "POST", body: "{}", headers: signed.headers })
  expect(await authority.verify(changed, now)).toBe(false)
  expect(await authority.verify(new Request(url.replace("ses_a", "ses_b"), { method: "POST", body: '{"selection":"global"}', headers: signed.headers }), now)).toBe(false)
  expect(await authority.verify(new Request(url, { headers: signed.headers }), now)).toBe(false)
  expect(await PlacementSignature.verifier(keys.publicKey).verify(signed, now)).toBe(false)
  const otherKeys = generateKeyPairSync("ed25519", { publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } })
  expect(await PlacementSignature.verifier(otherKeys.publicKey, authority.instance).verify(signed, now)).toBe(false)
  const results = await Promise.all([authority.verify(signed, now), authority.verify(signed, now)])
  expect(results.filter(Boolean)).toHaveLength(1)
  expect(await authority.verify(signed, now)).toBe(false)
})

test("placement rejects expired signatures, browser origins and other routes", async () => {
  const authority = PlacementSignature.verifier(keys.publicKey)
  const sign = PlacementSignature.signer(keys.privateKey)
  const signed = await sign(new Request(url), authority.instance, now)
  expect(await authority.verify(signed, now + 30_000)).toBe(false)
  const headers = new Headers(signed.headers)
  headers.set("origin", "https://example.test")
  expect(await authority.verify(new Request(url, { headers }), now)).toBe(false)
  await expect(sign(new Request("https://agent-server/session"), authority.instance, now)).rejects.toThrow()
})
