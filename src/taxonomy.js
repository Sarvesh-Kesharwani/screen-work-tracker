export const DSC_PROJECT_PATH =
  "D:\\2. Projects\\1. wiki-explorer\\31. projects\\stage2 - asbtractTheory - vtnqas";

export const DSC_PROJECT_FOLDER = "stage2 - asbtractTheory - vtnqas";

export const OUTSIDE_SCOPE_ID = "__outside_tracked_scope__";
export const CLASSIFIER_VERSION = 2;
export const MIN_DSC_CONFIDENCE = 0.65;

export const LEGACY_DSC_DESCRIPTION =
  "Active work on the user's DSC project: an IDE or code editor with project files, terminals, coding agents, project documentation, architecture or design work, research, debugging, testing, deployment, or dashboards that clearly support building the DSC project.";

export const DSC_PROJECT_DESCRIPTION =
  "Count active work that adds to or directly advances D:\\2. Projects\\1. wiki-explorer\\31. projects\\stage2 - asbtractTheory - vtnqas or a child folder. VS Code: the Explorer, breadcrumb, or title shows that exact folder or descendant and work creates/edits folders, files, code, or notes there. Codex: the active task, prompt, diff, file paths, or output is specifically about that folder or one of its child projects/topics. Chrome: a ChatGPT conversation or Google/search/research page is specifically serving that folder or a child project. Generic Codex/Chrome/coding work and other folders or repos are outside scope.";

export const TIMEPASS_DESCRIPTION =
  "Leisure, entertainment, or distraction: movies, YouTube, Instagram, reels or shorts, social feeds, games, casual browsing or scrolling, personal chat, and consumer media. Treat YouTube and social feeds as timepass unless the visible screen clearly shows that exact content embedded inside work in the exact tracked DSC project folder. Do not use timepass as a catch-all for other productive work outside DSC scope.";

export const WIKI_WATCH_DESCRIPTION =
  "Active use of the local wiki-watch web app: the lowercase 'wiki-watch' title or green Subject Watch logo, V1/V2/V3 watch navigation, subject and folder selectors, chapter or subject lists, or its video player and study interface. In compact V2/V3 mode the logo may be hidden, so recognize the player controls, subject picker, and watch layout.";

export const OUTSIDE_SCOPE_DESCRIPTION =
  "Visible activity is neither leisure/timepass, wiki-watch, nor provable dsc-project work inside the exact folder tree. Includes other coding projects, generic chats or agents, documentation, settings, file browsing outside the tracked folder, blank screens, and ambiguous frames. Never use timepass as a catch-all for work outside DSC scope.";

export const DEFAULT_CATEGORIES = Object.freeze([
  Object.freeze({
    id: "dsc-project",
    label: "DSC Project",
    description: DSC_PROJECT_DESCRIPTION,
  }),
  Object.freeze({
    id: "timepass",
    label: "Timepass",
    description: TIMEPASS_DESCRIPTION,
  }),
  Object.freeze({
    id: "wiki-watch",
    label: "Wiki Watch",
    description: WIKI_WATCH_DESCRIPTION,
  }),
]);

export const DEFAULT_SETTINGS = Object.freeze({
  categories: DEFAULT_CATEGORIES,
});

export const CLASSIFIER_INSTRUCTIONS =
  "Decide which one category describes what the person was actively doing at the instant of this desktop screenshot. Focus on the foreground active window first, then any supporting visible windows. Ignore the Vantage tracker window if it appears. When work and leisure are both visible, classify the active foreground task. For dsc-project, connect the active VS Code work, Codex task/diff/files, or Chrome ChatGPT/Google research specifically to the exact stage2 folder or one of its child projects; generic coding, another repository, or unrelated chat is NOT enough. If no category fits, choose the outside-tracked-scope option; never force unrelated productive work into timepass. Apply definitions literally and do not guess identity or protected traits.";

const DSC_PROJECT_CRITERIA = Object.freeze({
  goal:
    "Count work the person is actively doing to add to or directly advance D:\\2. Projects\\1. wiki-explorer\\31. projects\\stage2 - asbtractTheory - vtnqas, or a child project inside it.",
  count_vscode:
    "Count creating or editing folders, files, code, experiments, or notes when the Explorer selection, breadcrumb, editor tab path, or window title shows the exact stage2 - asbtractTheory - vtnqas folder or one of its descendants.",
  count_codex:
    "Count an active Codex task when its conversation/task title, prompt, plan, change summary, diff, file paths, or outputs are specifically about the stage2 - asbtractTheory - vtnqas folder or one of its child projects or topics. A path or file-change proof is strongest; a specific task visibly advancing one of these child projects also counts.",
  count_chrome:
    "Count an active ChatGPT conversation, Google search, or research page when its visible conversation topic, query, page subject, or linked task is specifically serving the stage2 - asbtractTheory - vtnqas folder or one of its child projects. It must be project research, not generic browsing or an unrelated AI chat.",
  evidence_rule:
    "At least one active tool must visibly connect the work to the exact parent folder, a named child folder, a file in that tree, or that child project's specific task. Do not infer DSC scope from generic words such as code, AI, notes, research, interview, or a coding-agent interface.",
  not_for:
    "Never count work on another wiki-explorer folder, another repository, thoughts-palace, Hotkeys, Vantage itself, generic ChatGPT/Codex conversation, unrelated Google research, or work whose link to this stage2 folder cannot be established from the screenshot.",
  examples_count: [
    "VS Code with stage2 - asbtractTheory - vtnqas selected and a Markdown note or source file being edited",
    "Codex showing a task, diff, or file changes for a child project under stage2 - asbtractTheory - vtnqas",
    "Chrome showing a ChatGPT thread or Google search specifically researching a topic for a child project in that folder",
  ],
  examples_outside: [
    "VS Code editing Vantage, Hotkeys, thoughts-palace, or another repository",
    "Codex working on an unrelated app or a generic chat",
    "Chrome showing YouTube, Instagram, an unrelated search, or ChatGPT for a different project",
  ],
});

export function buildClassifierCriteria(categories) {
  return {
    ...Object.fromEntries(
      categories.map((category) => [
        category.id,
        category.id === "dsc-project" && category.description === DSC_PROJECT_DESCRIPTION
          ? DSC_PROJECT_CRITERIA
          : category.description,
      ]),
    ),
    [OUTSIDE_SCOPE_ID]: OUTSIDE_SCOPE_DESCRIPTION,
  };
}

export function interpretCategoryChoice(choice, categories, confidence = 1) {
  if (choice === OUTSIDE_SCOPE_ID) {
    return { status: "ignored", category: OUTSIDE_SCOPE_ID, counted: false };
  }
  const category = categories.find((candidate) => candidate.id === choice);
  if (!category) return null;
  if (category.id === "dsc-project" && Number(confidence) < MIN_DSC_CONFIDENCE) {
    return {
      status: "ignored",
      category: OUTSIDE_SCOPE_ID,
      counted: false,
      modelChoice: choice,
      reason: "low-confidence-dsc",
    };
  }
  return { status: "ok", category: category.id, counted: true };
}
