import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { extractCssVars } from "../src/cssvars.js";
import { planRewrite } from "../src/rewrite.js";
import { scanApp } from "../src/scan.js";

let dir: string;
const write = (name: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
  fs.writeFileSync(path.join(dir, name), text);
};
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "adopt-regress-"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const cva = 'import { cva } from "class-variance-authority";\n';

describe("adopt regressions", () => {
  it("does not rewrite a component whose modifiers would clash", () => {
    write(
      "Button.tsx",
      `${cva}const buttonVariants = cva("inline-flex", { variants: { a: { "b-c": "p-1", x: "p-2" }, "a-b": { c: "p-3", y: "p-4" } }, defaultVariants: { a: "x", "a-b": "y" } });
export function Button(props: any) { return <button className={buttonVariants(props)} />; }\n`,
    );
    const result = planRewrite(dir);
    expect(result.files).toEqual([]);
    expect(result.skipped[0]?.reason).toContain("all emit");
  });

  it("counts a component used in the file that defines it", () => {
    write(
      "Button.tsx",
      `${cva}const buttonVariants = cva("inline-flex");
export function Button(props: any) { return <button className={buttonVariants(props)} />; }
export function Toolbar() { return <Button />; }\n`,
    );
    expect(scanApp(dir).usages.map((u) => u.component)).toEqual(["Button"]);
  });

  it("reads :root inside a dark media query as dark", () => {
    write(
      "globals.css",
      ":root { --bg: white; }\n@media (prefers-color-scheme: dark) { :root { --bg: black; } }\n",
    );
    const vars = extractCssVars(dir)!;
    expect(vars.light).toEqual({ "--bg": "white" });
    expect(vars.dark).toEqual({ "--bg": "black" });
  });
});
