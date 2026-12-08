import { readFileSync } from "node:fs"
import { expect, it } from "vitest"

// A name declared twice in the script of the page stops the whole page from starting, and nothing else says so: the functions of the source are written into it as consts
it("has no name declared twice at the top of the script of the page, as it would not start", () => {
  const script = readFileSync("site/index.template.html", "utf8").split('<script type="module">')[1]
  const names = [...script.matchAll(/^(?:async )?function (\w+)|^(?:const|let) (\w+)/gm)].map(([, one, other]) => one ?? other)

  const twice = names.filter((name, at) => names.indexOf(name) !== at)

  expect(twice).toEqual([])
})
