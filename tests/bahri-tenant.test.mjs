import { test } from "node:test";
import assert from "node:assert/strict";
import { isBahriUniversityName, normalizeUniversityName } from "../functions/bahri-tenant.js";

test("Bahri tenant normalization accepts Arabic spelling, diacritics, punctuation and spacing variants", () => {
  for (const value of [
    "جامعة بحري",
    "جامعة بحرى",
    "جامعه بحري",
    "جامعه بحرى",
    "بَحْرِي",
    "ب ح ر ي",
    "University of Bahri",
    "Bahri University"
  ]) {
    assert.equal(isBahriUniversityName(value), true, value);
  }
  assert.equal(normalizeUniversityName("جَامِعَة بَحْرَى"), "جامعهبحري");
});

test("Bahri tenant allow-list rejects unrelated universities and empty values", () => {
  for (const value of ["جامعة الخرطوم", "جامعة النيلين", "Bahri College", "", null, undefined]) {
    assert.equal(isBahriUniversityName(value), false, String(value));
  }
});
