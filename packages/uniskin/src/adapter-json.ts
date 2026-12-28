import { readFileSync } from "node:fs";
import { isVariantName } from "./variants.js";
import { INTENTS, SIZES, STATES, STYLES, VOCABULARY, type Adapter } from "./types.js";

/**
 * Declarative adapters: a `.json` file that describes the same object a
 * `.js` adapter exports. The file is read as text, parsed with `JSON.parse`
 * and checked by the functions below before anything reaches the merge.
 * Nothing in it is evaluated — the JSON cannot run code.
 */

/**
 * Keys that would reach `Object.prototype` (or shadow it) when the adapter
 * is merged. Rejected at any depth.
 */
const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(["__proto__", "constructor", "prototype"]);

const TOP_LEVEL_KEYS: ReadonlySet<string> = new Set([
  "$schema",
  "name",
  "tokens",
  "rootSelector",
  "darkTokens",
  "darkRootSelector",
  "keyframes",
  "components",
]);
const COMPONENT_KEYS: ReadonlySet<string> = new Set(["base", "intents", "styles", "sizes", "states", "variants"]);

type Problems = string[];
type Rec = Record<string, unknown>;

function isRecord(value: unknown): value is Rec {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Reports forbidden keys, and keys outside `allowed` when it is given. */
function checkKeys(obj: Rec, allowed: ReadonlySet<string> | null, at: string, problems: Problems): void {
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_KEYS.has(key)) {
      problems.push(`${at}: key "${key}" is not allowed`);
    } else if (allowed !== null && !allowed.has(key)) {
      problems.push(`${at}: unknown key "${key}"`);
    }
  }
}

/** A map of CSS-in-JS rules: values are declarations or nested rules. */
function checkRule(value: unknown, at: string, problems: Problems): void {
  if (!isRecord(value)) {
    problems.push(`${at}: expected an object of CSS declarations`);
    return;
  }
  checkKeys(value, null, at, problems);
  for (const [key, inner] of Object.entries(value)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    if (typeof inner === "string") continue;
    if (isRecord(inner)) checkRule(inner, `${at}.${key}`, problems);
    else problems.push(`${at}.${key}: expected a string or a nested rule object`);
  }
}

/** A record of rules keyed by `isKey`-valid names. */
function checkRuleMap(
  value: unknown,
  at: string,
  isKey: (key: string) => boolean,
  keyHelp: string,
  problems: Problems,
): void {
  if (!isRecord(value)) {
    problems.push(`${at}: expected an object`);
    return;
  }
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) problems.push(`${at}: key "${key}" is not allowed`);
    else if (!isKey(key)) problems.push(`${at}: unknown key "${key}" (${keyHelp})`);
    else checkRule(value[key], `${at}.${key}`, problems);
  }
}

function checkTokens(value: unknown, at: string, problems: Problems): void {
  if (!isRecord(value)) {
    problems.push(`${at}: expected an object of CSS custom properties`);
    return;
  }
  for (const [key, token] of Object.entries(value)) {
    if (FORBIDDEN_KEYS.has(key)) problems.push(`${at}: key "${key}" is not allowed`);
    else if (!key.startsWith("--")) problems.push(`${at}.${key}: token names start with "--"`);
    else if (typeof token !== "string") problems.push(`${at}.${key}: expected a string`);
  }
}

function checkComponent(value: unknown, at: string, problems: Problems): void {
  if (!isRecord(value)) {
    problems.push(`${at}: expected an object`);
    return;
  }
  checkKeys(value, COMPONENT_KEYS, at, problems);
  if (value.base !== undefined) checkRule(value.base, `${at}.base`, problems);
  if (value.intents !== undefined)
    checkRuleMap(value.intents, `${at}.intents`, (k) => (INTENTS as readonly string[]).includes(k), `intents: ${INTENTS.join(", ")}`, problems);
  if (value.styles !== undefined)
    checkRuleMap(value.styles, `${at}.styles`, (k) => (STYLES as readonly string[]).includes(k), `styles: ${STYLES.join(", ")}`, problems);
  if (value.sizes !== undefined)
    checkRuleMap(value.sizes, `${at}.sizes`, (k) => (SIZES as readonly string[]).includes(k), `sizes: ${SIZES.join(", ")}`, problems);
  if (value.states !== undefined)
    checkRuleMap(value.states, `${at}.states`, (k) => (STATES as readonly string[]).includes(k), `states: ${STATES.join(", ")}`, problems);
  if (value.variants !== undefined)
    checkRuleMap(value.variants, `${at}.variants`, isVariantName, "variant names are lowercase letters, digits and dashes, and not a built-in modifier", problems);
}

/**
 * Every problem with `value` as an adapter, as human-readable lines. An empty
 * list means the value is a valid declarative adapter.
 */
export function adapterJsonProblems(value: unknown): Problems {
  const problems: Problems = [];
  if (!isRecord(value)) return ["the document must be a JSON object"];
  checkKeys(value, TOP_LEVEL_KEYS, "root", problems);
  if (typeof value.name !== "string" || value.name.length === 0)
    problems.push('root.name: required, a non-empty string');
  if (value.$schema !== undefined && typeof value.$schema !== "string")
    problems.push("root.$schema: expected a string");
  if (value.tokens !== undefined) checkTokens(value.tokens, "root.tokens", problems);
  if (value.darkTokens !== undefined) checkTokens(value.darkTokens, "root.darkTokens", problems);
  for (const key of ["rootSelector", "darkRootSelector"] as const) {
    if (value[key] !== undefined && typeof value[key] !== "string")
      problems.push(`root.${key}: expected a string`);
  }
  if (value.keyframes !== undefined)
    checkRuleMap(value.keyframes, "root.keyframes", () => true, "", problems);
  if (value.components !== undefined) {
    const components = value.components;
    if (!isRecord(components)) {
      problems.push("root.components: expected an object");
    } else {
      for (const [name, def] of Object.entries(components)) {
        const at = `root.components.${name}`;
        if (FORBIDDEN_KEYS.has(name)) problems.push(`${at}: key "${name}" is not allowed`);
        else if (!(VOCABULARY as readonly string[]).includes(name)) problems.push(`${at}: not a component in the vocabulary`);
        else checkComponent(def, at, problems);
      }
    }
  }
  return problems;
}

/**
 * Parse the text of a declarative adapter. Throws with every problem
 * listed when the JSON is malformed or does not match the adapter shape.
 */
export function parseAdapterJson(text: string, source: string): Adapter {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`[uniskin] ${source} is not valid JSON: ${reason}`, { cause: err });
  }
  const problems = adapterJsonProblems(value);
  if (problems.length > 0) {
    throw new Error(
      `[uniskin] ${source} is not a valid uniskin adapter:\n` +
        problems.map((p) => `  - ${p}`).join("\n") +
        `\nSee uniskin/adapter.schema.json for the full format.`,
    );
  }
  return value as Adapter;
}

/** Read and parse a declarative adapter file. No code in it is run. */
export function loadAdapterJson(file: string): Adapter {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`[uniskin] Could not read adapter file ${file}: ${reason}`, { cause: err });
  }
  return parseAdapterJson(text, file);
}
