/**
 * The language is switched without reloading or remounting anything (the person keeps what they typed). So no translated text may be worked
 * out once and kept: this reads every source file and fails where one is.
 *  - at module level: evaluated when the file is loaded, in whatever language was active then;
 *  - in useMemo without getCatalogLanguage() in its dependencies;
 *  - as the first value of useState / useRef, or a list of options put into state;
 *  - in a React.memo component, which is not drawn again for a language change.
 * Write a getter (`get label() { return tr("..."); }`) or work the text out while drawing.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(__dirname, "../..");
/** The array methods that run their callback at once. */
const AT_ONCE = new Set(["map", "flatMap", "filter", "forEach", "reduce", "from", "find", "some", "every"]);
const TRANSLATE = new Set(["tr", "trFormat", "trPlural", "translateLabel", "__ariaTr"]);

const files: string[] = [];
const walk = (dir: string) => {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name !== "__tests__" && name !== "i18n" && name !== "testing") walk(full);
    } else if (/\.tsx?$/.test(name) && !/\.(test|d)\.tsx?$/.test(name)) files.push(full);
  }
};
walk(SRC);

const sources = files.map((file) => ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS));

const isFunction = (node: ts.Node): node is ts.FunctionLikeDeclaration => ts.isFunctionLike(node);
const some = (node: ts.Node, test: (n: ts.Node) => boolean, enter: (n: ts.Node) => boolean = () => true): boolean => {
  if (test(node)) return true;
  return node.forEachChild((child) => (enter(child) && some(child, test, enter) ? true : undefined)) ?? false;
};

/** What a file calls its translating things: functions that translate, and objects whose getters translate. */
interface Names {
  functions: Set<string>;
  getters: Map<string, Set<string>>;
}

const callsTranslation = (node: ts.Node, functions: Set<string>, enter?: (n: ts.Node) => boolean) =>
  some(node, (n) => ts.isCallExpression(n) && ts.isIdentifier(n.expression) && (TRANSLATE.has(n.expression.text) || functions.has(n.expression.text)), enter);

const declared = new Map<string, Names>();
for (const source of sources) {
  const names: Names = { functions: new Set(), getters: new Map() };
  // twice, so that a function that calls a translating function declared further down is found as well
  for (let pass = 0; pass < 2; pass += 1) {
    for (const statement of source.statements) {
      const declarations: [string, ts.Node][] = ts.isFunctionDeclaration(statement) && statement.name
        ? [[statement.name.text, statement]]
        : ts.isVariableStatement(statement)
          ? statement.declarationList.declarations.flatMap((d) => (ts.isIdentifier(d.name) && d.initializer ? [[d.name.text, d.initializer] as [string, ts.Node]] : []))
          : [];
      for (const [name, node] of declarations) {
        // a component (capital first letter) translates while it is drawn: it is not a text helper
        if (isFunction(node) && !/^[A-Z]|^use[A-Z]/.test(name) && node.body && readsNow(node.body, names, new Set())) names.functions.add(name);
        if (!isFunction(node)) {
          const keys = new Set<string>();
          some(node, (n) => {
            if (ts.isGetAccessorDeclaration(n) && callsTranslation(n, names.functions)) keys.add(n.name.getText(source));
            return false;
          });
          if (keys.size) names.getters.set(name, keys);
        }
      }
    }
  }
  declared.set(source.fileName.replace(/\\/g, "/"), names);
}

const resolve = (from: string, spec: string): Names | undefined => {
  const base = spec.startsWith("@/") ? path.join(SRC, spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : null;
  if (!base) return undefined;
  return [".ts", ".tsx", "/index.ts", "/index.tsx"].map((end) => declared.get((base + end).replace(/\\/g, "/"))).find(Boolean);
};

const namesSeenBy = (source: ts.SourceFile): Names => {
  const own = declared.get(source.fileName.replace(/\\/g, "/"))!;
  const seen: Names = { functions: new Set(own.functions), getters: new Map(own.getters) };
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !statement.importClause?.namedBindings || !ts.isNamedImports(statement.importClause.namedBindings)) continue;
    const from = resolve(source.fileName, (statement.moduleSpecifier as ts.StringLiteral).text);
    for (const element of statement.importClause.namedBindings.elements) {
      const original = (element.propertyName ?? element.name).text;
      if (from?.functions.has(original)) seen.functions.add(element.name.text);
      const keys = from?.getters.get(original);
      if (keys) seen.getters.set(element.name.text, keys);
    }
  }
  return seen;
};

/** Does working this expression out now read a translation (not merely define a function or getter that would)? */
function readsNow(node: ts.Node, names: Names, local: Set<string>): boolean {
  const later = (n: ts.Node) => isFunction(n);
  return some(node, (n) => {
    if (ts.isCallExpression(n)) {
      if (ts.isIdentifier(n.expression) && (TRANSLATE.has(n.expression.text) || names.functions.has(n.expression.text) || local.has(n.expression.text))) return true;
      // list.map(item => tr(item)) and Object.entries(withGetters) run at once
      if (ts.isPropertyAccessExpression(n.expression) && AT_ONCE.has(n.expression.name.text) && n.arguments.some((a) => isFunction(a) && !!a.body && readsNow(a.body, names, local))) return true;
      if (/^Object\.(values|entries|assign)$/.test(n.expression.getText()) && n.arguments.some((a) => ts.isIdentifier(a) && names.getters.has(a.text))) return true;
    }
    if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression) && names.getters.get(n.expression.text)?.has(n.name.text)) return true;
    if ((ts.isSpreadAssignment(n)) && ts.isIdentifier(n.expression) && names.getters.has(n.expression.text)) return true;
    return false;
  }, (n) => !later(n));
}

function frozen(source: ts.SourceFile): string[] {
  const names = namesSeenBy(source);
  const found: string[] = [];
  const report = (node: ts.Node, why: string) => {
    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
    found.push(`${path.relative(SRC, source.fileName).replace(/\\/g, "/")}:${line} ${why}`);
  };

  for (const statement of source.statements) {
    if (ts.isVariableStatement(statement)) {
      for (const d of statement.declarationList.declarations) {
        if (d.initializer && !isFunction(d.initializer) && readsNow(d.initializer, names, new Set())) report(d, "worked out when the file is loaded");
      }
    }
  }

  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression.getText(source).replace(/^React\./, "");
      const first = node.arguments[0];
      if (callee === "useMemo" && first && isFunction(first) && first.body) {
        const deps = node.arguments[1]?.getText(source) ?? "";
        const translates = readsNow(first.body, names, new Set());
        if (translates && !/getCatalogLanguage\(\)|\blanguage\b|\bt\b/.test(deps)) report(node, "useMemo without getCatalogLanguage()");
      }
      if ((callee === "useState" || callee === "useRef") && first && readsNow(isFunction(first) && first.body ? first.body : first, names, new Set())) report(node, `kept by ${callee}`);
      if (/^set[A-Z]\w*(Options|Columns|Tabs|Items|Labels)$/.test(callee) && first && readsNow(first, names, new Set())) report(node, "translated list kept in state");
      if (callee === "memo" && first && callsTranslation(first, names.functions) && !first.getText(source).includes("useLanguage()")) report(node, "React.memo component that translates");
    }
    node.forEachChild(visit);
  };
  visit(source);
  return found;
}

describe("switching the language", () => {
  it("finds the source files", () => {
    expect(sources.length).toBeGreaterThan(300);
  });

  it("changes every translated text at once: none is worked out and kept", () => {
    expect(sources.flatMap(frozen)).toEqual([]);
  });
});
