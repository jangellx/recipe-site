// Builds public/save-recipe.shortcut, for the iPhone's Share menu. Needs a Mac, which signs it.
// Run it again after changing src/bookmark.ts:  npm run shortcut
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { shortcutScript } from "../src/bookmark.ts";
import { readSite } from "./site.ts";

const ORIGIN = `https://${readSite().domain}`;
const [script, links, group] = Array.from({ length: 3 }, () => crypto.randomUUID().toUpperCase());
const attachment = (Value: object) => ({ Value, WFSerializationType: "WFTextTokenAttachment" });
const output = (OutputUUID: string, OutputName: string) => ({ Type: "ActionOutput", OutputUUID, OutputName });
const action = (id: string, WFWorkflowActionParameters: object) => ({ WFWorkflowActionIdentifier: `is.workflow.actions.${id}`, WFWorkflowActionParameters });

const shortcut = {
  WFWorkflowMinimumClientVersion: 900,
  WFWorkflowMinimumClientVersionString: "900",
  WFWorkflowClientVersion: "2607.0.2",
  WFWorkflowIcon: { WFWorkflowIconStartColor: 431817727, WFWorkflowIconGlyphNumber: 59511 },
  WFWorkflowImportQuestions: [],
  WFWorkflowTypes: ["ActionExtension"],
  WFWorkflowHasShortcutInputVariables: true,
  WFWorkflowInputContentItemClasses: ["WFSafariWebPageContentItem"],
  WFWorkflowOutputContentItemClasses: [],
  WFWorkflowActions: [
    action("runjavascriptonwebpage", { UUID: script, WFInput: attachment({ Type: "ExtensionInput" }), WFJavaScript: shortcutScript(ORIGIN) }),
    // The orders page only gets buttons, so there's no address to open yet. The If step looks for addresses, as it
    // counts even empty text as a value, and iOS 27 drops the text that "contains" would compare with.
    action("detect.link", { UUID: links, WFInput: { Value: { string: "\uFFFC", attachmentsByRange: { "{0, 1}": output(script, "JavaScript Result") } }, WFSerializationType: "WFTextTokenString" } }),
    action("conditional", { GroupingIdentifier: group, WFControlFlowMode: 0, WFCondition: 100, WFInput: { Type: "Variable", Variable: attachment(output(links, "URLs")) } }),
    action("openurl", { WFInput: attachment(output(links, "URLs")) }),
    action("conditional", { GroupingIdentifier: group, WFControlFlowMode: 2 }),
    action("nothing", {}), // Otherwise the iPhone asks whether the shortcut may output the address.
  ],
};

const dir = mkdtempSync(join(tmpdir(), "shortcut-"));
try {
  writeFileSync(join(dir, "in.json"), JSON.stringify(shortcut));
  execFileSync("plutil", ["-convert", "binary1", "-o", join(dir, "Save Recipe.shortcut"), join(dir, "in.json")]);
  execFileSync("shortcuts", ["sign", "--mode", "anyone", "--input", join(dir, "Save Recipe.shortcut"), "--output", "public/save-recipe.shortcut"], { stdio: ["ignore", "inherit", "pipe"] });
} finally {
  rmSync(dir, { recursive: true });
}
console.log("Wrote public/save-recipe.shortcut");
