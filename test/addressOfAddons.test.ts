import { readFileSync } from "node:fs"
import { expect, it } from "vitest"
import { addressFromParts, addressParts, changedAddress } from "../src/addons"

const installed = (name: string, transportUrl = `https://${name}.example/manifest.json`) => ({ transportUrl, manifest: { id: name, name } })

it("changes the address of an addon and leaves it where it was, with its manifest", () => {
  const collection = [installed("one"), installed("two"), installed("three")]

  const changed = changedAddress(collection, { address: "https://two.example/manifest.json", to: "https://other.example/manifest.json" })

  expect(changed.map(addon => [addon.manifest.name, addon.transportUrl])).toEqual([
    ["one", "https://one.example/manifest.json"],
    ["two", "https://other.example/manifest.json"],
    ["three", "https://three.example/manifest.json"],
  ])
})

it("does not change the address to one that another addon has, as there would be two of it", () => {
  const collection = [installed("one"), installed("two")]

  const changed = changedAddress(collection, { address: "https://one.example/manifest.json", to: "https://two.example/manifest.json" })

  expect(changed.map(addon => addon.transportUrl)).toEqual(["https://one.example/manifest.json", "https://two.example/manifest.json"])
})

it("changes nothing for an address that no addon has any more", () => {
  const collection = [installed("one")]

  const changed = changedAddress(collection, { address: "https://gone.example/manifest.json", to: "https://other.example/manifest.json" })

  expect(changed).toEqual(collection)
})

it("tells the options of an address that has them between commas before its manifest", () => {
  const parts = addressParts("https://tvs-de-portugal.fly.dev/kids/casa-192.168.1.67-7010,player-app.vercel.app,semlinks/manifest.json")

  expect(parts).toEqual({
    head: "https://tvs-de-portugal.fly.dev/kids/",
    options: ["casa-192.168.1.67-7010", "player-app.vercel.app", "semlinks"],
    separator: ",",
    tail: "/manifest.json",
  })
})

it("tells no options for an address that has no part before its manifest", () => {
  expect([addressParts("https://one.example/manifest.json"), addressParts("https://one.example/a,b/other.json")]).toEqual([undefined, undefined])
})

it("tells one option for the part of an address that is only an id", () => {
  const parts = addressParts("https://simkl.example/KVYIuVNBCh1WmZEXsk1ESQ/manifest.json")

  expect(parts).toEqual({ head: "https://simkl.example/", options: ["KVYIuVNBCh1WmZEXsk1ESQ"], separator: ",", tail: "/manifest.json" })
})

it("tells the options of an address that says name=value between &, keeping the commas of a value", () => {
  const parts = addressParts("https://popcorn-notes.example/langs=por,eng&skip=noises,lyrics&intro=on/manifest.json")

  expect(parts).toEqual({
    head: "https://popcorn-notes.example/",
    options: ["langs=por,eng", "skip=noises,lyrics", "intro=on"],
    separator: "&",
    tail: "/manifest.json",
  })
})

it("makes the address between & again, with the option that was changed", () => {
  const address = addressFromParts({ head: "https://popcorn-notes.example/", options: ["langs=por", "intro=on"], separator: "&", tail: "/manifest.json" })

  expect(address).toBe("https://popcorn-notes.example/langs=por&intro=on/manifest.json")
})

it("makes the address of the parts, with the option that was changed", () => {
  const address = addressFromParts({
    head: "https://one.example/kids/",
    options: ["casa-192.168.1.1-7010", "semlinks"],
    separator: ",",
    tail: "/manifest.json",
  })

  expect(address).toBe("https://one.example/kids/casa-192.168.1.1-7010,semlinks/manifest.json")
})

it("makes the address with one option, and with none, when the others are taken out", () => {
  const head = "https://one.example/kids/"

  expect([
    addressFromParts({ head, options: ["semlinks", ""], separator: ",", tail: "/manifest.json" }),
    addressFromParts({ head, options: [" ", ""], separator: ",", tail: "/manifest.json" }),
  ]).toEqual(["https://one.example/kids/semlinks/manifest.json", "https://one.example/kids/manifest.json"])
})

it("makes no address when an option has a slash, a space or a mark that ends the path", () => {
  const head = "https://one.example/kids/"

  expect(["a/b", "a b", "a?b", "a#b"].map(option => addressFromParts({ head, options: [option, "semlinks"], separator: ",", tail: "/manifest.json" }))).toEqual(
    [undefined, undefined, undefined, undefined],
  )
})

it("has a button on each addon that edits its address, in a dialog that says what the address is made of", () => {
  const page = readFileSync("site/index.template.html", "utf8")

  expect(page).toMatch(/<dialog id="editing"[^>]*aria-labelledby="editing-title"/)
  expect(page).toContain('"Edit the address of "')
  expect(page).toMatch(/<a id="editing-configure"/)
})
