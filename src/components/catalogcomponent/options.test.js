import test from "node:test";
import assert from "node:assert";
import {
  moodOptions,
  genreOptions,
  tagsOptions,
  formatOptions,
  sortbyOptions,
  yearOptions,
  seasonOptions,
  airingOptions,
} from "./options.js";

test("options.js exports", async (t) => {
  await t.test("moodOptions should be an array of objects with correct properties", () => {
    assert.ok(Array.isArray(moodOptions), "moodOptions should be an array");
    assert.ok(moodOptions.length > 0, "moodOptions should not be empty");

    for (const option of moodOptions) {
      assert.ok(typeof option.name === "string", "name should be a string");
      assert.ok(typeof option.value === "string", "value should be a string");
      assert.ok(Array.isArray(option.genres), "genres should be an array");
      assert.ok(Array.isArray(option.tags), "tags should be an array");
    }
  });

  await t.test("genreOptions should be an array of objects", () => {
    assert.ok(Array.isArray(genreOptions), "genreOptions should be an array");
    assert.ok(genreOptions.length > 0, "genreOptions should not be empty");
    assert.strictEqual(genreOptions[0].type, "genres");
  });

  await t.test("tagsOptions should be an array of objects", () => {
    assert.ok(Array.isArray(tagsOptions), "tagsOptions should be an array");
    assert.ok(tagsOptions.length > 0, "tagsOptions should not be empty");
    assert.strictEqual(tagsOptions[0].type, "tags");
  });

  await t.test("formatOptions should be an array of objects", () => {
    assert.ok(Array.isArray(formatOptions), "formatOptions should be an array");
    assert.ok(formatOptions.length > 0, "formatOptions should not be empty");
  });

  await t.test("sortbyOptions should be an array of objects", () => {
    assert.ok(Array.isArray(sortbyOptions), "sortbyOptions should be an array");
    assert.ok(sortbyOptions.length > 0, "sortbyOptions should not be empty");
  });

  await t.test("yearOptions should be an array of objects", () => {
    assert.ok(Array.isArray(yearOptions), "yearOptions should be an array");
    assert.ok(yearOptions.length > 0, "yearOptions should not be empty");
  });

  await t.test("seasonOptions should be an array of objects", () => {
    assert.ok(Array.isArray(seasonOptions), "seasonOptions should be an array");
    assert.ok(seasonOptions.length > 0, "seasonOptions should not be empty");
  });

  await t.test("airingOptions should be an array of objects", () => {
    assert.ok(Array.isArray(airingOptions), "airingOptions should be an array");
    assert.ok(airingOptions.length > 0, "airingOptions should not be empty");
  });
});
