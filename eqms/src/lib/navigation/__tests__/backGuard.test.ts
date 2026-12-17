import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Back goes up (see lib/navigation/backNavigation.ts). A screen must not step along the browser history itself:
 * the browser's own Back button does that. This test fails the build when code calls navigate(-1), go(-1) or history.back().
 */
const SRC = join(process.cwd(), "src");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__tests__" || name === "node_modules" ? [] : files(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) ? [path] : [];
  });
const withoutComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

describe("Back never steps along the browser history", () => {
  it("has no navigate(-1), go(-1), history.back() or history.go(-1) in the code", () => {
    const offenders = files(SRC)
      .filter((path) => /\b(navigate|go|navigateTo)\(\s*-\d+\s*\)|history\.(back|go)\(/.test(withoutComments(readFileSync(path, "utf8"))))
      .map((path) => relative(SRC, path).split(sep).join("/"));
    expect(offenders).toEqual([]);
  });
});
