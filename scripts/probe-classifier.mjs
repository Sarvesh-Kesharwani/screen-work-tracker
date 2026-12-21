import { readFile } from "node:fs/promises";
import { choice, image, TypeSafeClient } from "@typesafe-ai/sdk";
import {
  CLASSIFIER_VERSION,
  CLASSIFIER_INSTRUCTIONS,
  DEFAULT_CATEGORIES,
  buildClassifierCriteria,
} from "../src/taxonomy.js";

const input = process.argv[2];
if (!input) {
  console.error("Usage: node scripts/probe-classifier.mjs <prepared-jpeg-or-png>");
  process.exit(2);
}

const bytes = await readFile(input);
const client = new TypeSafeClient({
  defaultModel: "jev-1.16.0",
  timeout: 45_000,
  defaultHeaders: { "TypeSafe-Danger-Zone-Images": "true" },
});
const response = await client.systemOne({
  model: "jev-1.16.0",
  state: {
    context:
      "A desktop screenshot was prepared for personal work-time classification. The person consented to sending it to TypeSafe Jev.",
    screenshot: image(bytes),
  },
  questions: {
    category: choice(
      CLASSIFIER_INSTRUCTIONS,
      buildClassifierCriteria(DEFAULT_CATEGORIES),
    ),
  },
});
const answer = response.answers.category;
console.log(
  JSON.stringify(
    {
      model: response.model,
      rubricVersion: CLASSIFIER_VERSION,
      choice: answer.choice,
      confidence: answer.confidence,
      probabilities: answer.probabilities,
      usage: response.usage,
    },
    null,
    2,
  ),
);
