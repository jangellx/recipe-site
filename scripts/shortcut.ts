// Builds the iPhone shortcuts in public/: Save Recipe, for the Share menu, and Send to Reminders, for the shopping
// list. Needs a Mac, which signs them.
// Run it again after changing src/bookmark.ts:  npm run shortcut
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { shortcutScript } from "../src/bookmark.ts";
import { readSite } from "./site.ts";

const ORIGIN = `https://${readSite().domain}`;
const [script, links, group, lines, each] = Array.from({ length: 5 }, () => crypto.randomUUID().toUpperCase());
const attachment = (Value: object) => ({ Value, WFSerializationType: "WFTextTokenAttachment" });
const output = (OutputUUID: string, OutputName: string) => ({ Type: "ActionOutput", OutputUUID, OutputName });
const action = (id: string, WFWorkflowActionParameters: object) => ({ WFWorkflowActionIdentifier: `is.workflow.actions.${id}`, WFWorkflowActionParameters });

const text = (value: object) => ({ Value: { string: "\uFFFC", attachmentsByRange: { "{0, 1}": value } }, WFSerializationType: "WFTextTokenString" });
const common = {
  WFWorkflowMinimumClientVersion: 900,
  WFWorkflowMinimumClientVersionString: "900",
  WFWorkflowClientVersion: "2607.0.2",
  WFWorkflowIcon: { WFWorkflowIconStartColor: 431817727, WFWorkflowIconGlyphNumber: 59511 },
  WFWorkflowImportQuestions: [],
  WFWorkflowHasShortcutInputVariables: true,
  WFWorkflowOutputContentItemClasses: [],
};

const saveRecipe = {
  ...common,
  WFWorkflowTypes: ["ActionExtension"],
  WFWorkflowInputContentItemClasses: ["WFSafariWebPageContentItem"],
  WFWorkflowActions: [
    action("runjavascriptonwebpage", { UUID: script, WFInput: attachment({ Type: "ExtensionInput" }), WFJavaScript: shortcutScript(ORIGIN) }),
    // The orders page only gets buttons, so there's no address to open yet. The If step looks for addresses, as it
    // counts even empty text as a value, and iOS 27 drops the text that "contains" would compare with.
    action("detect.link", { UUID: links, WFInput: text(output(script, "JavaScript Result")) }),
    action("conditional", { GroupingIdentifier: group, WFControlFlowMode: 0, WFCondition: 100, WFInput: { Type: "Variable", Variable: attachment(output(links, "URLs")) } }),
    action("openurl", { WFInput: attachment(output(links, "URLs")) }),
    action("conditional", { GroupingIdentifier: group, WFControlFlowMode: 2 }),
    action("nothing", {}), // Otherwise the iPhone asks whether the shortcut may output the address.
  ],
};

// The shopping page opens this with the list as text, one item to a line. Each becomes a reminder. It goes to the
// default list until you edit the step. Asking for the list while it's being added doesn't work: iOS 27's Add Shortcut
// button does nothing once a list is chosen.
const sendToReminders = {
  ...common,
  WFWorkflowTypes: [],
  WFWorkflowInputContentItemClasses: ["WFStringContentItem"],
  WFWorkflowActions: [
    action("text.split", { UUID: lines, text: text({ Type: "ExtensionInput" }), WFTextSeparator: "New Lines" }),
    action("repeat.each", { GroupingIdentifier: each, WFControlFlowMode: 0, WFInput: attachment(output(lines, "Split Text")) }),
    action("addnewreminder", { WFCalendarItemTitle: text({ Type: "Variable", VariableName: "Repeat Item" }) }),
    action("repeat.each", { GroupingIdentifier: each, WFControlFlowMode: 2 }),
    action("nothing", {}),
  ],
};

function build(shortcut: object, name: string, file: string) {
  const dir = mkdtempSync(join(tmpdir(), "shortcut-"));
  try {
    writeFileSync(join(dir, "in.json"), JSON.stringify(shortcut));
    execFileSync("plutil", ["-convert", "binary1", "-o", join(dir, `${name}.shortcut`), join(dir, "in.json")]);
    execFileSync("shortcuts", ["sign", "--mode", "anyone", "--input", join(dir, `${name}.shortcut`), "--output", file], { stdio: ["ignore", "inherit", "pipe"] });
  } finally {
    rmSync(dir, { recursive: true });
  }
  console.log(`Wrote ${file}`);
}
build(saveRecipe, "Save Recipe", "public/save-recipe.shortcut");
// Its name comes from the file, and the shopping page opens it by name.
build(sendToReminders, "Send to Reminders", "public/Send to Reminders.shortcut");
