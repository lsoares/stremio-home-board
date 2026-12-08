import { expect, it } from "vitest"
import { listsOf, movedLists, shownLists } from "../src/addons"

const resources = ["catalog", "meta", "stream"]
const popularMovies = { type: "movie", id: "top", name: "Popular", extra: [{ name: "skip" }, { name: "search" }] }
const popularSeries = { type: "series", id: "top", name: "Popular", extra: [{ name: "skip" }, { name: "search" }] }
const byYear = { type: "movie", id: "year", name: "Year", extra: [{ name: "genre", isRequired: true }] }
const lastVideos = { type: "series", id: "last-videos", name: "Last videos", extra: [{ name: "lastVideosIds", isRequired: true }] }
const cinemeta = {
  transportUrl: "https://cinemeta/manifest.json",
  manifest: { name: "Cinemeta", resources, catalogs: [popularMovies, popularSeries, byYear, lastVideos] },
}
const kidsMovies = { type: "movie", id: "latest", name: "Movies by arrival" }
const kidsSearch = { type: "movie", id: "search", name: "Search", extra: [{ name: "search", isRequired: true }] }
const kidsSeries = { type: "series", id: "series", name: "Series by arrival", extra: [{ name: "search" }] }
const kids = { transportUrl: "https://kids/manifest.json", manifest: { name: "CotonetKids", resources, catalogs: [kidsMovies, kidsSearch, kidsSeries] } }
const subtitles = { transportUrl: "https://subtitles/manifest.json", manifest: { name: "Subtitles", resources: ["subtitles"], catalogs: [] } }
const nothingToShow = {
  transportUrl: "https://streams/manifest.json",
  manifest: { name: "Streams", resources: ["stream"], catalogs: [{ type: "movie", id: "other" }] },
}

const names = (lists: ReturnType<typeof listsOf>) =>
  lists.map(({ addon, catalog }) => (catalog ? `${addon.manifest.name} ${catalog.type}:${catalog.id}` : addon.manifest.name))

it("puts the lists of the Board in the order Stremio gives them, across addons, so a list of one addon can go between two of another", () => {
  const lists = listsOf([cinemeta, kids], [3, 1, 2, 4], "board")

  expect(names(lists)).toEqual(["CotonetKids movie:latest", "Cinemeta movie:top", "Cinemeta series:top", "CotonetKids series:series"])
})

it("leaves out the lists that are not on the Board: those that ask for something, as a genre or a search, and those of addons with no catalog", () => {
  const lists = listsOf([cinemeta, subtitles, nothingToShow, kids], [1, 2, 3, 4], "board")

  expect(names(lists)).toEqual(["Cinemeta movie:top", "Cinemeta series:top", "CotonetKids movie:latest", "CotonetKids series:series"])
})

it("says a list is hidden when its number is negative, and gives the title the person gave it", () => {
  const lists = listsOf([cinemeta, kids], [1, -2, [3, "For the kids"], 4], "board")

  expect(lists.map(({ hidden, title }) => [hidden, title])).toEqual([
    [false, undefined],
    [true, undefined],
    [false, "For the kids"],
    [false, undefined],
  ])
})

it("puts after the others, as they come in the addons, the lists that the weights don't tell, and drops the numbers that have no list", () => {
  const lists = listsOf([cinemeta, kids], [4, 9, 2], "board")

  expect(names(lists)).toEqual(["CotonetKids series:series", "Cinemeta series:top", "Cinemeta movie:top", "CotonetKids movie:latest"])
})

// A list is told apart as Stremio does it: by the address of its addon, its type and its id
const popularMoviesKey = "https://cinemeta/manifest.json|movie|top"
const kidsSeriesKey = "https://kids/manifest.json|series|series"

it("gives the numbers of the lists with one put before another, so a list of one addon goes between the lists of another", () => {
  const board = movedLists([cinemeta, kids], [1, 2, 3, 4], "board", kidsSeriesKey, popularMoviesKey)

  expect(board).toEqual([4, 1, 2, 3])
})

it("puts a list last when there is none to put it before", () => {
  const board = movedLists([cinemeta, kids], [1, 2, 3, 4], "board", popularMoviesKey, "")

  expect(board).toEqual([2, 3, 4, 1])
})

it("keeps what the person did to the lists that are not moved, and to the one that is: hidden, and the title they gave", () => {
  const board = movedLists([cinemeta, kids], [1, -2, [3, "For the kids"], 4], "board", kidsSeriesKey, popularMoviesKey)

  expect(board).toEqual([4, 1, -2, [3, "For the kids"]])
})

it("tells the numbers of the lists that no number told, so the order is whole once it is kept", () => {
  const board = movedLists([cinemeta, kids], [4], "board", popularMoviesKey, kidsSeriesKey)

  expect(board).toEqual([1, 4, 2, 3])
})

it("changes nothing when the list is put before itself, or is not there", () => {
  const same = movedLists([cinemeta, kids], [3, 1, 2, 4], "board", popularMoviesKey, popularMoviesKey)
  const gone = movedLists([cinemeta, kids], [3, 1, 2, 4], "board", "https://gone/manifest.json|movie|top", "")

  expect([same, gone]).toEqual([
    [3, 1, 2, 4],
    [3, 1, 2, 4],
  ])
})

// What Stremio takes for the search: every list of every addon that says it can search, though it asks for the search; and for the streams, the addons that give them
it("counts for the search the lists that take a search, also those that ask for it, as Stremio does, and for the streams the addons that give them", () => {
  const search = listsOf([cinemeta, kids, subtitles, nothingToShow], [4, 1, 2], "search")
  const streams = listsOf([cinemeta, kids, subtitles, nothingToShow], [2, 1], "streams")

  expect([names(search), names(streams)]).toEqual([
    ["CotonetKids series:series", "Cinemeta movie:top", "Cinemeta series:top", "CotonetKids movie:search"],
    ["CotonetKids", "Cinemeta", "Streams"],
  ])
})

it("hides a list, or shows it again, with the sign of its number, and keeps the order and the titles", () => {
  const hidden = shownLists([cinemeta, kids], [1, 2, [3, "For the kids"], 4], "board", "https://kids/manifest.json|movie|latest", false)
  const shown = shownLists([cinemeta, kids], [1, -2, 3, 4], "board", "https://cinemeta/manifest.json|series|top", true)

  expect([hidden, shown]).toEqual([
    [1, 2, [-3, "For the kids"], 4],
    [1, 2, 3, 4],
  ])
})
