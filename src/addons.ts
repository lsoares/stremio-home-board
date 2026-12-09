type Catalog = { type: string; id: string; name?: string }
type Manifest = { catalogs?: Catalog[] } & Record<string, unknown>

// An addon's manifest as the addon says it now, with what the person did to its lists kept: the ones they hid stay hidden, and so does the order they gave
// the ones they left, while a list that is new is shown, after the one that comes before it in the addon, and one the addon no longer has is gone. Plain
// code with nothing outside it, and no function that has a name, as the page has its source, which the build changes if it has one: it is written into it
export function upgradedManifest(current: Manifest, fresh: Manifest, known: Catalog[]): Manifest {
  const lists = fresh.catalogs || []
  // A list is told by its type, id and name, as an addon can give several of a type the one id
  const keys = lists.map(list => [list.type, list.id, list.name || ""].join("|"))
  const before = known.map(list => [list.type, list.id, list.name || ""].join("|"))
  const picked = (current.catalogs || []).map(list => [list.type, list.id, list.name || ""].join("|")).filter(key => keys.includes(key))
  keys.forEach((key, at) => {
    if (picked.includes(key) || before.includes(key)) return
    let place = 0
    for (let earlier = at - 1; earlier >= 0 && !place; earlier--) place = picked.indexOf(keys[earlier]) + 1
    picked.splice(place, 0, key)
  })
  return { ...fresh, catalogs: picked.map(key => lists[keys.indexOf(key)]) }
}

type Serving = { manifest: { id?: string; idPrefixes?: string[]; resources?: (string | { name: string; idPrefixes?: string[] })[] } }

// The addons with Cinemeta put above the first that has the metadata of titles by IMDb's ids, as Stremio takes a title's page from the first addon that has it. One
// that has them with ids of its own, as Cotonet's, leaves the addons that find streams, which only know IMDb's, nothing to be asked for. Plain code, as the ones above
export function withCinemetaFirst<T extends Serving>(addons: T[]): T[] {
  const rest = addons.slice()
  const cinemeta = rest.findIndex(addon => addon.manifest.id === "com.linvo.cinemeta")
  const first = rest.findIndex(
    addon =>
      addon.manifest.id !== "com.linvo.cinemeta" &&
      (addon.manifest.resources || []).some(
        resource =>
          (typeof resource === "string" ? resource : resource.name) === "meta" &&
          ((typeof resource === "string" ? undefined : resource.idPrefixes) || addon.manifest.idPrefixes || ["tt"]).some(prefix => prefix.startsWith("tt")),
      ),
  )
  if (cinemeta === -1 || first === -1 || first > cinemeta) return rest
  rest.splice(first, 0, ...rest.splice(cinemeta, 1))
  return rest
}

// The types that nothing is left to search for: Stremio searches through the lists of the addons that take a search, so when the ones of an addon that had them are hidden
// (Cinemeta's are its two Popular lists, one for movies and one for series) and no other addon has one of the type, a search finds none of it, though the addon is the first.
// Kept are the lists of all the addons, as another addon may do the search; whole are the lists the addon had. Plain code, as the ones above
export function typesWithoutSearch(kept: Catalog[], whole: Catalog[]): string[] {
  const [then, now] = [whole, kept].map(lists =>
    (lists as { type: string; extra?: { name: string }[]; extraSupported?: string[] }[])
      .filter(list => (list.extra || []).some(extra => extra.name === "search") || (list.extraSupported || []).includes("search"))
      .map(list => list.type),
  )
  return [...new Set(then)].filter(type => !now.includes(type))
}

type Addon = { transportUrl: string; manifest: Manifest }

// The addons put as a backup has them: the ones the backup has and are not installed now come back, after the one before them in the backup; the ones that are
// installed keep what they say now, but their lists, hidden or not and in the order they had, are the ones of the backup, and take the places of each other so the ones
// installed that the backup doesn't have never move; nothing is taken away. Plain code, as the ones above
export function restoredCollection(current: Addon[], backup: Addon[]): Addon[] {
  const wanted = backup.filter(addon => addon && typeof addon.transportUrl === "string" && addon.manifest)
  const there = current.map(addon => addon.transportUrl)
  const order = wanted.map(addon => addon.transportUrl).filter(address => there.includes(address))
  let next = 0
  const result = current.map(addon => {
    if (!order.includes(addon.transportUrl)) return addon
    const address = order[next++]
    const kept = current.find(other => other.transportUrl === address) as Addon
    const asked = wanted.find(other => other.transportUrl === address) as Addon
    return { ...kept, manifest: { ...kept.manifest, catalogs: asked.manifest.catalogs || kept.manifest.catalogs } }
  })
  wanted.forEach((addon, at) => {
    if (there.includes(addon.transportUrl)) return
    let place = 0
    for (let earlier = at - 1; earlier >= 0 && !place; earlier--) place = result.findIndex(other => other.transportUrl === wanted[earlier].transportUrl) + 1
    result.splice(place, 0, JSON.parse(JSON.stringify(addon)))
  })
  return result
}

// The addon put at the end of the ones installed, as Stremio does it, unless one with that address is there already. Plain code, as the ones above
export function installedCollection(current: Addon[], addon: Addon): Addon[] {
  if (current.some(other => other.transportUrl === addon.transportUrl)) return current
  return [...current, JSON.parse(JSON.stringify(addon))]
}

// Whether two manifests say something else, and not only that Stremio keeps one in another form than the addon gives it: with fields it adds (empty lists, nulls),
// the keys in another order, and the lists that ask for something told in extraRequired and extraSupported and not in extra; of what a list asks for the page keeps the
// names and which are required, as the options of a genre are not what is upgraded. Plain code, as the one above
export function manifestsDiffer(current: Manifest, fresh: Manifest): boolean {
  const [told, now] = [current, fresh].map(manifest =>
    JSON.stringify(
      {
        ...manifest,
        catalogs: undefined,
        lists: (manifest.catalogs || []).map(list => {
          const asked: Record<string, string> = {}
          for (const name of (list as { extraSupported?: string[] }).extraSupported || []) asked[name] = "0"
          for (const name of (list as { extraRequired?: string[] }).extraRequired || []) asked[name] = "1"
          for (const extra of (list as { extra?: { name: string; isRequired?: boolean }[] }).extra || []) asked[extra.name] = extra.isRequired ? "1" : "0"
          return [
            list.type,
            list.id,
            list.name || "",
            ...Object.keys(asked)
              .sort((a, b) => a.localeCompare(b))
              .map(name => [name, asked[name]].join("=")),
          ].join("|")
        }),
      },
      (_key, value) => {
        if (value === null || (Array.isArray(value) && !value.length)) return undefined
        if (value && typeof value === "object" && !Array.isArray(value))
          return Object.fromEntries(Object.entries(value).sort(([one], [other]) => (one < other ? -1 : 1)))
        return value
      },
    ),
  )
  return told !== now
}

// What an addon says now that matters to Stremio and Stremio doesn't have: a list that is new since the lists the person last knew (known), a list of Stremio's that the addon
// no longer has, what it answers to (catalog, meta, stream...), and its version, which Stremio doesn't ask again for, and with it comes the text and the picture it
// says now. The person's choice of lists, hidden or put in another order, is what this page is for, so it is never a difference. Plain code, as the ones above
export function whatIsNew(current: Manifest, fresh: Manifest, known: Catalog[]): string[] {
  const fromCurrent = current.catalogs || []
  const fromFresh = fresh.catalogs || []
  const [now, then] = [fromCurrent, fromFresh].map(lists => lists.map(list => [list.type, list.id, list.name || ""].join("|")))
  const before = known.map(list => [list.type, list.id, list.name || ""].join("|"))
  const added = fromFresh.filter((_list, at) => !now.includes(then[at]) && !before.includes(then[at])).map(list => list.name || list.id)
  const gone = fromCurrent.filter((_list, at) => !then.includes(now[at])).map(list => list.name || list.id)
  const [was, is] = [current, fresh].map(manifest =>
    ((manifest.resources as (string | { name: string })[] | undefined) || []).map(resource => (typeof resource === "string" ? resource : resource.name)),
  )
  const gained = is.filter(name => !was.includes(name))
  const lost = was.filter(name => !is.includes(name))
  const news = [
    ...(added.length ? [`new ${added.length === 1 ? "list" : "lists"}: ${added.join(", ")}`] : []),
    ...(gone.length ? [`${gone.length === 1 ? "list" : "lists"} no longer there: ${gone.join(", ")}`] : []),
    ...(gained.length ? [`now also answers to ${gained.join(", ")}`] : []),
    ...(lost.length ? [`no longer answers to ${lost.join(", ")}`] : []),
    ...(current.version && fresh.version && current.version !== fresh.version ? [`version ${current.version} → ${fresh.version}`] : []),
  ]
  const [kept, said] = [current, fresh].map(manifest => ({ resources: manifest.resources, types: manifest.types, idPrefixes: manifest.idPrefixes }))
  if (!gained.length && !lost.length && manifestsDiffer(kept, said)) news.push("answers for other types or ids")
  return news
}

// How an addon is, by what it says now (nothing, when it doesn't answer) and what Stremio has of it: behind only when something that matters to Stremio or its version is new, and nothing
// of what the person chose. Plain code, as the ones above
export function howIs(current: Manifest, fresh: Manifest | undefined, known: Catalog[]): "silent" | "outdated" | "up to date" {
  if (!fresh) return "silent"
  return whatIsNew(current, fresh, known).length ? "outdated" : "up to date"
}

// The addon of the address goes before the one of `before`, or last when there is none, among the ones `only` takes, which change places among the places those same ones
// had, so the others never move. Plain code, as the ones above
export function movedCollection<T extends { transportUrl: string }>(
  collection: T[],
  change: { address: string; before: string },
  only: (addon: T) => boolean,
): T[] {
  const among = collection.filter(only)
  const moved = among.find(addon => addon.transportUrl === change.address)
  if (!moved) return collection
  const rest = among.filter(addon => addon !== moved)
  const at = rest.findIndex(addon => addon.transportUrl === change.before)
  rest.splice(at === -1 ? rest.length : at, 0, moved)
  let next = 0
  return collection.map(addon => (only(addon) ? rest[next++] : addon))
}

// Where an addon that asks to be first goes: before the first of the ones shown that is below Cinemeta in the whole collection, even when Cinemeta is not among the ones
// shown, as it is in the view of the addons that give streams, so it never goes above it. Nothing when it is first already. Plain code, as the ones above
export function firstChange<T extends { transportUrl: string; manifest: { id?: string } }>(
  all: T[],
  shown: T[],
  id: string,
): { address: string; before: string } | undefined {
  const moved = shown.find(addon => addon.manifest.id === id)
  if (!moved) return undefined
  const cinemeta = all.findIndex(addon => addon.manifest.id === "com.linvo.cinemeta")
  const below = shown.filter(addon => all.indexOf(addon) > cinemeta)
  if (id === "com.linvo.cinemeta" || below[0] === moved) return undefined
  return { address: moved.transportUrl, before: below.find(addon => addon !== moved)?.transportUrl || "" }
}

// The addon of the address put at another one, in the place it was, with all it had; nothing when no addon has that address, or when another has the one asked for, as the
// collection would have two of it. Plain code, as the ones above
export function changedAddress<T extends { transportUrl: string }>(collection: T[], change: { address: string; to: string }): T[] {
  if (change.to === change.address || collection.some(addon => addon.transportUrl === change.to)) return collection
  return collection.map(addon => (addon.transportUrl === change.address ? { ...addon, transportUrl: change.to } : addon))
}

// An address in its parts, when it has options: the last part of the path before the manifest, with the options between commas (`/kids/casa-192.168.1.67-7010,semlinks/manifest.json`)
// or, when it says things as `name=value`, between `&` (`/langs=por,eng&skip=noises/manifest.json`, where the commas belong to a value); what comes before them, what comes after, and
// what is between them. Nothing for an address that has no part before the manifest, which is only edited as a whole. Plain code, as the ones above
export function addressParts(address: string): { head: string; options: string[]; separator: string; tail: string } | undefined {
  const found = /^(https?:\/\/[^/?#\s]+\/(?:[^?#\s]*\/)?)([^/?#\s]+)(\/manifest\.json)$/.exec(address)
  if (!found) return undefined
  const separator = /[=&]/.test(found[2]) ? "&" : ","
  const options = found[2].split(separator)
  return { head: found[1], options, separator, tail: found[3] }
}

// The address that the parts make, the empty options left out; nothing when an option has a slash, a space or a mark that ends the path, as it would not be one option. Plain code,
// as the ones above
export function addressFromParts(parts: { head: string; options: string[]; separator: string; tail: string }): string | undefined {
  const options = parts.options.map(option => option.trim()).filter(option => option)
  if (options.some(option => /[/?#\s]/.test(option))) return undefined
  return parts.head + (options.length ? options.join(parts.separator) + parts.tail : parts.tail.slice(1))
}

type Extra = { name: string; isRequired?: boolean }
type Resource = string | { name: string }
type OnBoard = {
  transportUrl: string
  manifest: { resources?: Resource[]; catalogs?: (Catalog & { extra?: Extra[]; extraRequired?: string[]; extraSupported?: string[] })[] } & Record<
    string,
    unknown
  >
}
type Weight = number | [number, string]
type Group = "board" | "search" | "streams"

// The lists in the order Stremio shows them, for what a person whose account has catalog weights can put in order: the lists of the Board, those that take a search, and, for the
// streams, the addons that give them (they have no list, and the lists here have none). That is not the order of the addons: each is put where the person wants it, among
// those of other addons, and Stremio keeps it apart, as one number for each, in the order they go, with a minus for the one that is hidden and a pair, the number and a title,
// for one that was given another name. The number is its place among those of its group as the addons have them now, as Stremio counts them: so these numbers mean something
// only with the addons as they were when they were written. The ones that no number tells come last, as the addons have them, and a number with nothing for it is let go.
// Each has a key, as Stremio tells them apart: the address of its addon, and for a list its type and its id, joined by |. Plain code, as the ones above
export function listsOf<T extends OnBoard>(
  addons: T[],
  weights: Weight[],
  group: Group,
): { addon: T; catalog?: Catalog; number: number; hidden: boolean; title?: string; key: string }[] {
  const all = addons
    .flatMap((addon): { addon: T; catalog?: Catalog }[] => {
      const lists = addon.manifest.catalogs || []
      const names = addon.manifest.resources?.map(resource => (typeof resource === "string" ? resource : resource.name)) || []
      if (group === "streams") return names.includes("stream") ? [{ addon, catalog: undefined }] : []
      const takes = (catalog: (typeof lists)[number]) => [...(catalog.extra || []).map(extra => extra.name), ...(catalog.extraSupported || [])]
      if (group === "search") return lists.filter(catalog => takes(catalog).includes("search")).map(catalog => ({ addon, catalog }))
      if (!names.some(name => ["catalog", "meta"].includes(name))) return []
      return lists
        .filter(
          catalog =>
            !takes(catalog).some(name => ["lastVideosIds", "calendarVideosIds"].includes(name)) &&
            !(catalog.extraRequired || []).length &&
            !(catalog.extra || []).some(extra => extra.isRequired),
        )
        .map(catalog => ({ addon, catalog }))
    })
    .map((list, at) => ({ ...list, number: at + 1, key: [list.addon.transportUrl, ...(list.catalog ? [list.catalog.type, list.catalog.id] : [])].join("|") }))
  const told = weights.map(weight => (Array.isArray(weight) ? weight : ([weight, undefined] as const)))
  const placed = told.flatMap(([number, title]) => {
    const list = all.find(one => one.number === Math.abs(number))
    return list ? [{ ...list, hidden: number < 0, title }] : []
  })
  const once = placed.filter((one, at) => placed.findIndex(other => other.key === one.key) === at)
  const left = all.filter(list => !told.some(([number]) => Math.abs(number) === list.number)).map(list => ({ ...list, hidden: false, title: undefined }))
  return [...once, ...left]
}

// The numbers of a group once one of its lists is put before another, or last when there is none to put it before, as the keys tell them. What the person did to the others
// stays, and to the one that moves. The numbers are those of the addons as they are given here, so they are to be kept with these addons and no others. Plain code, as the ones above
export function movedLists<T extends OnBoard>(addons: T[], weights: Weight[], group: Group, moved: string, before: string): Weight[] {
  const rows = listsOf(addons, weights, group)
  const one = rows.find(row => row.key === moved)
  if (!one || moved === before) return weights
  const rest = rows.filter(row => row !== one)
  const at = rest.findIndex(row => row.key === before)
  rest.splice(at === -1 ? rest.length : at, 0, one)
  return rest.map(row => (row.title ? ([row.hidden ? -row.number : row.number, row.title] as [number, string]) : row.hidden ? -row.number : row.number))
}

// The numbers of a group with one of its lists shown, or hidden, which is the sign of its number: the order and the titles stay as they are, and every list has its number once
// this is kept. Plain code, as the ones above
export function shownLists<T extends OnBoard>(addons: T[], weights: Weight[], group: Group, key: string, shown: boolean): Weight[] {
  return listsOf(addons, weights, group).map(row => {
    const number = (row.key === key ? !shown : row.hidden) ? -row.number : row.number
    return row.title ? ([number, row.title] as [number, string]) : number
  })
}
