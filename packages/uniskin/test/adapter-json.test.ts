import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { adapterJsonProblems, parseAdapterJson } from "../src/adapter-json.js";
import { resolveAdapter } from "../src/merge.js";
import { INTENTS, SIZES, STATES, STYLES, VOCABULARY } from "../src/types.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, "fixtures");
const schema = JSON.parse(readFileSync(path.join(here, "..", "adapter.schema.json"), "utf8")) as {
  properties: Record<string, unknown>;
  $defs: {
    component: {
      properties: Record<string, { additionalProperties?: unknown; propertyNames?: { enum?: string[] } }>;
    };
  };
};

describe("declarative JSON adapters", () => {
  it("accepts a valid theme and returns it as an adapter", () => {
    const adapter = parseAdapterJson(
      JSON.stringify({ name: "ok", tokens: { "--ui-primary": "red" }, components: { button: { base: { color: "red" } } } }),
      "theme.json",
    );
    expect(adapter.name).toBe("ok");
    expect(adapter.tokens).toEqual({ "--ui-primary": "red" });
  });

  it("accepts nested rules, dark tokens and keyframes", () => {
    expect(
      adapterJsonProblems({
        name: "full",
        rootSelector: '[data-theme="x"]',
        darkTokens: {},
        darkRootSelector: ".dark",
        keyframes: { spin: { from: { transform: "rotate(0deg)" }, to: { transform: "rotate(360deg)" } } },
        components: {
          button: { base: { "&:hover": { color: "red" } }, sizes: { sm: { padding: "0" } }, states: { loading: {} } },
        },
      }),
    ).toEqual([]);
  });

  it("rejects malformed JSON, keeping the parse error as the cause", () => {
    let caught: unknown;
    try {
      parseAdapterJson("{ name: ", "bad.json");
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).toMatch(/bad\.json is not valid JSON/);
    expect((caught as Error & { cause?: unknown }).cause).toBeInstanceOf(SyntaxError);
  });

  it("rejects a document that is not an object", () => {
    expect(adapterJsonProblems([])).toEqual(["the document must be a JSON object"]);
  });

  it("requires a name", () => {
    expect(adapterJsonProblems({})).toContain("root.name: required, a non-empty string");
    expect(adapterJsonProblems({ name: "" })).toContain("root.name: required, a non-empty string");
  });

  it("rejects prototype-polluting keys at any depth, including from raw JSON text", () => {
    const raw = '{"name":"x","components":{"button":{"base":{"__proto__":{"color":"red"}}}}}';
    expect(() => parseAdapterJson(raw, "evil.json")).toThrow(/key "__proto__" is not allowed/);
    const problems = adapterJsonProblems(JSON.parse('{"name":"x","tokens":{"constructor":"1"}}'));
    expect(problems.join("\n")).toMatch(/key "constructor" is not allowed/);
    expect(
      adapterJsonProblems(JSON.parse('{"name":"x","components":{"button":{"intents":{"prototype":{}}}}}')).join("\n"),
    ).toMatch(/key "prototype" is not allowed/);
  });

  it("rejects unknown top-level and component keys", () => {
    expect(adapterJsonProblems({ name: "x", script: "alert(1)" })).toEqual([
      'root: unknown key "script"',
    ]);
    expect(adapterJsonProblems({ name: "x", components: { button: { onload: {} } } })).toEqual([
      'root.components.button: unknown key "onload"',
    ]);
  });

  it("rejects components outside the vocabulary", () => {
    expect(adapterJsonProblems({ name: "x", components: { "not-a-component": {} } })).toEqual([
      "root.components.not-a-component: not a component in the vocabulary",
    ]);
  });

  it("rejects unknown intents, styles, sizes and states", () => {
    const problems = adapterJsonProblems({
      name: "x",
      components: {
        button: { intents: { magenta: {} }, styles: { glossy: {} }, sizes: { xl: {} }, states: { hover: {} } },
      },
    });
    expect(problems).toHaveLength(4);
    expect(problems.join("\n")).toMatch(/intents: unknown key "magenta"/);
    expect(problems.join("\n")).toMatch(/styles: unknown key "glossy"/);
    expect(problems.join("\n")).toMatch(/sizes: unknown key "xl"/);
    expect(problems.join("\n")).toMatch(/states: unknown key "hover"/);
  });

  it("rejects variant names that are built-in modifiers or not lowercase", () => {
    expect(adapterJsonProblems({ name: "x", components: { button: { variants: { primary: {} } } } })).toHaveLength(1);
    expect(adapterJsonProblems({ name: "x", components: { button: { variants: { Brand: {} } } } })).toHaveLength(1);
    expect(adapterJsonProblems({ name: "x", components: { button: { variants: { brand: {} } } } })).toEqual([]);
  });

  it("rejects token names without a leading double dash and non-string values", () => {
    expect(adapterJsonProblems({ name: "x", tokens: { primary: "red" } })).toEqual([
      "root.tokens.primary: token names start with \"--\"",
    ]);
    expect(adapterJsonProblems({ name: "x", tokens: { "--ui-n": 3 } })).toEqual(["root.tokens.--ui-n: expected a string"]);
  });

  it("rejects declarations that are neither strings nor nested rules", () => {
    expect(adapterJsonProblems({ name: "x", components: { button: { base: { color: 1 } } } })).toEqual([
      "root.components.button.base.color: expected a string or a nested rule object",
    ]);
  });

  it("loads a .json adapter through resolveAdapter and merges it", () => {
    const adapter = resolveAdapter("./json/theme.json", { base: fixtures });
    expect(adapter.name).toBe("fixture-json-theme");
    expect(adapter.components?.button?.variants?.save).toEqual({ "--ui-bg": "#16a34a" });
  });

  it("reports the file path when the .json adapter is invalid", () => {
    expect(() => resolveAdapter("./json/missing.json", { base: fixtures })).toThrow(/Could not read adapter file/);
  });

  it("keeps schema enums in step with the adapter vocabulary", () => {
    const component = schema.$defs.component;
    expect(component.properties.intents).toBeDefined();
    const names = (schema.properties.components as { propertyNames: { enum: string[] } }).propertyNames.enum;
    expect(names).toEqual([...VOCABULARY]);
    const modifierKeys = (key: string) =>
      (component.properties[key] as { propertyNames: { enum: string[] } }).propertyNames.enum;
    expect(modifierKeys("intents")).toEqual([...INTENTS]);
    expect(modifierKeys("styles")).toEqual([...STYLES]);
    expect(modifierKeys("sizes")).toEqual([...SIZES]);
    expect(modifierKeys("states")).toEqual([...STATES]);
  });
});
