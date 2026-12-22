import { statSync } from "node:fs";
import { expect, test } from "vitest";
import { FILM_BYTES, parseRange } from "../lib/server/range.ts";

test("video ranges are read the way browsers send them", () => {
  expect(parseRange(null, 1000)).toBeNull();
  expect(parseRange("bytes=0-1", 1000)).toEqual({ start: 0, end: 1 });
  expect(parseRange("bytes=500-", 1000)).toEqual({ start: 500, end: 999 });
  expect(parseRange("bytes=-100", 1000)).toEqual({ start: 900, end: 999 });
  expect(parseRange("bytes=900-5000", 1000)).toEqual({ start: 900, end: 999 });
});

test("a range past the end is refused, and nonsense gets the whole file", () => {
  expect(parseRange("bytes=1000-", 1000)).toBe("bad");
  expect(parseRange("bytes=-0", 1000)).toBe("bad");
  expect(parseRange("bytes=5-2", 1000)).toBeNull();
  expect(parseRange("items=1-2", 1000)).toBeNull();
  expect(parseRange("bytes=-", 1000)).toBeNull();
});

test("the recorded film size is the real one", () => {
  expect(statSync("public/pitch.mp4").size).toBe(FILM_BYTES);
});
