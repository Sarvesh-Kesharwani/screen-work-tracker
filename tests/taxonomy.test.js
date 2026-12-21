import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_CATEGORIES,
  DSC_PROJECT_DESCRIPTION,
  DSC_PROJECT_PATH,
  OUTSIDE_SCOPE_DESCRIPTION,
  OUTSIDE_SCOPE_ID,
  MIN_DSC_CONFIDENCE,
  buildClassifierCriteria,
  interpretCategoryChoice,
} from "../src/taxonomy.js";

test("DSC criteria name the exact folder and all three work surfaces", () => {
  const criteria = buildClassifierCriteria(DEFAULT_CATEGORIES);
  const dsc = criteria["dsc-project"];
  assert.equal(typeof dsc, "object");
  assert.match(DSC_PROJECT_DESCRIPTION, /stage2 - asbtractTheory - vtnqas/);
  assert.ok(DSC_PROJECT_PATH.endsWith("stage2 - asbtractTheory - vtnqas"));
  assert.match(dsc.count_vscode, /Explorer/);
  assert.match(dsc.count_codex, /diff|file paths|task/);
  assert.match(dsc.count_chrome, /ChatGPT|Google/);
  assert.match(dsc.evidence_rule, /Do not infer DSC scope/);
  assert.doesNotThrow(() => JSON.stringify(criteria));
});

test("classifier always includes an uncounted outside-scope option", () => {
  const criteria = buildClassifierCriteria(DEFAULT_CATEGORIES);
  assert.ok(OUTSIDE_SCOPE_ID in criteria);
  assert.equal(criteria[OUTSIDE_SCOPE_ID], OUTSIDE_SCOPE_DESCRIPTION);
  assert.match(OUTSIDE_SCOPE_DESCRIPTION, /Never use timepass as a catch-all/);
});

test("maps confident tracked choices to ok and no-match to ignored", () => {
  assert.deepEqual(interpretCategoryChoice("dsc-project", DEFAULT_CATEGORIES, 0.88), {
    status: "ok",
    category: "dsc-project",
    counted: true,
  });
  assert.deepEqual(interpretCategoryChoice(OUTSIDE_SCOPE_ID, DEFAULT_CATEGORIES, 0.99), {
    status: "ignored",
    category: OUTSIDE_SCOPE_ID,
    counted: false,
  });
  assert.equal(interpretCategoryChoice("invented-category", DEFAULT_CATEGORIES), null);
});

test("low-confidence DSC guesses are gated out of the count", () => {
  const gated = interpretCategoryChoice(
    "dsc-project",
    DEFAULT_CATEGORIES,
    MIN_DSC_CONFIDENCE - 0.01,
  );
  assert.deepEqual(gated, {
    status: "ignored",
    category: OUTSIDE_SCOPE_ID,
    counted: false,
    modelChoice: "dsc-project",
    reason: "low-confidence-dsc",
  });
});

test("user-editable DSC description stays a string in inference criteria", () => {
  const edited = DEFAULT_CATEGORIES.map((category) =>
    category.id === "dsc-project" ? { ...category, description: "Only my custom rubber duck work." } : category,
  );
  assert.equal(buildClassifierCriteria(edited)["dsc-project"], "Only my custom rubber duck work.");
});
