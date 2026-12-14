import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lintSource } from "../tools/lint.ts";
import { ELEMENT_RULES, ROLE_RULES } from "../tools/lint-rules.ts";

const rules = (file: string, text: string, theme = false) =>
  lintSource(file, text, { theme })!.findings.map(f => `${f.line}:${f.rule}`);

describe("aster-lint templates and HTML", () => {
  test("native controls in lit templates are found, Aster elements are not", () => {
    const source = [
      "const view = html`<aster-button .label=${'Save'}></aster-button>",
      "  <button type=\"button\">Save</button>",
      "  <input type=\"checkbox\"> <input type=\"radio\"> <input type=\"hidden\"> <input .type=${kind}>",
      "  <select></select><table></table><details></details><dialog></dialog>`;",
    ].join("\n");
    expect(rules("view.ts", source)).toEqual([
      "2:native-button", "3:native-checkbox", "3:native-input", "4:native-select", "4:native-table", "4:native-details", "4:native-dialog",
    ]);
  });

  test("hand-made ARIA widgets are found, on native markup only", () => {
    expect(rules("tabs.js", "html`<div role=\"tablist\"><aster-tabs role=\"tablist\"></aster-tabs><div role=\"tabpanel\"></div></div>`")).toEqual(["1:role-tablist"]);
  });

  test("nested templates, innerHTML and createElement are checked; other strings and comments are not", () => {
    const source = [
      "const a = html`<div>${open ? html`",
      "  <button>Go</button>` : nothing}</div>`;",
      "const label = \"<button>\"; // createElement(\"button\")",
      "host.innerHTML = '<table></table>';",
      "const b = document.createElement(\"select\");",
    ].join("\n");
    expect(rules("mixed.ts", source)).toEqual(["2:native-button", "4:native-table", "5:native-select"]);
  });

  test("an HTML file's markup, style attributes, style blocks and inline scripts are checked", () => {
    const source = [
      "<form><input type=\"email\"></form>",
      "<p style=\"color: #c00\">Warning</p>",
      "<style>.aster-grid-row { padding: 0; }</style>",
      "<script type=\"module\">render(html`<button></button>`, document.body);</script>",
    ].join("\n");
    expect(rules("page.html", source)).toEqual(["1:native-form", "1:native-input", "2:css-colour", "3:css-restyle", "4:native-button"]);
  });

  test("the loading screen's retry button is native by design, other native buttons are still found", () => {
    const source = [
      "<div class=\"aster-app-loading\" role=\"status\">",
      "  <button type=\"button\" class=\"aster-app-loading-retry\">Try again</button>",
      "  <button type=\"button\" class=\"aster-app-loading-retry-label\">Close</button>",
      "</div>",
      "<button class=\"aster-button\">Save</button>",
    ].join("\n");
    expect(rules("index.html", source)).toEqual(["3:native-button", "5:native-button"]);
  });
});

describe("aster-lint CSS", () => {
  test("reaching into Aster's markup or styling an Aster element is restyling; placing one is not", () => {
    const source = [
      ".aster-grid-row { padding: 0; }",
      "aster-grid tr { padding: 0; }",
      "aster-split { height: 100%; grid-column: 2; --split-handle: 12px; }",
      "aster-split { background: var(--aster-sunk); }",
      "main > aster-grid { flex: 1; }",
      "aster-check::after { content: ''; }",
      "aster-grid a { color: var(--aster-accent); }",
      "aster-grid .wp-item, aster-grid a.wp-count:hover { color: var(--aster-accent); }",
    ].join("\n");
    expect(rules("app.css", source)).toEqual(["1:css-restyle", "2:css-restyle", "4:css-restyle", "6:css-restyle", "7:css-restyle"]);
  });

  test("fixed colours and fonts are found; tokens and colours derived from them are not", () => {
    const source = [
      ".a { color: #3a6; border: 1px solid rgb(0 0 0 / .1); background: white; }",
      ".b { color: var(--aster-text-2); background: color-mix(in oklch, var(--aster-accent) 20%, transparent); }",
      ".c { box-shadow: 0 1px 2px oklch(from var(--aster-shadow) l c h / .2); white-space: nowrap; }",
      ".d { font-family: Inter, sans-serif; font-weight: 600; }",
      ".e { font-family: var(--aster-font-ui); font-weight: var(--aster-weight-strong); }",
      "@font-face { font-family: \"Brand\"; src: url(brand.woff2); }",
      "@media (min-width: 40em) { .f { color: red; } }",
    ].join("\n");
    expect(rules("app.css", source)).toEqual(["1:css-colour", "1:css-colour", "1:css-colour", "4:css-font", "4:css-font", "7:css-colour"]);
  });

  test("theme tokens may only be set in a theme file", () => {
    const source = ":root { --aster-accent: var(--brand); --app-gap: 8px; }";
    expect(rules("app.css", source)).toEqual(["1:css-token"]);
    expect(rules("theme.css", source, true)).toEqual([]);
  });

  test("a declared theme can define literal colours only on Aster tokens", () => {
    const source = [
      ":root { --aster-page: #e9ecef; }",
      "@media (prefers-color-scheme: dark) { :root { --aster-toast-error: oklch(46% .16 25); } }",
      ".notice { color: #fff; }",
      ":root { --app-notice: red; }",
    ].join("\n");
    expect(rules("theme.css", source, true)).toEqual(["3:css-colour", "4:css-colour"]);
    expect(rules("theme.css", source)).toEqual([
      "1:css-token", "1:css-colour", "2:css-token", "2:css-colour", "3:css-colour", "4:css-colour",
    ]);
  });

  test("a page may set component variables on one placement", () => {
    expect(rules("app.css", "aster-window.minimap { --aster-window-header-height: 30px; --aster-window-inset: 8px; }")).toEqual([]);
    expect(rules("app.css", "aster-window.minimap { --aster-pad: 6px; }")).toEqual(["1:css-token"]);
  });

  test("a page may set the documented host properties, such as the title bar's reserved space", () => {
    expect(rules("app.css", "aster-title-bar { --aster-title-bar-inset-start: 72px; --aster-title-bar-inset-end: 0px; }")).toEqual([]);
    expect(rules("app.css", ":root { --aster-host-inset-top: 44px; }")).toEqual([]);
    expect(rules("app.css", "aster-title-bar { --aster-title-bar-height: 40px; }")).toEqual(["1:css-token"]);
  });

  test("nested rules combine with their parent's selector", () => {
    expect(rules("app.css", "aster-grid { & tr { padding: 0; } height: 100%; }")).toEqual(["1:css-restyle"]);
  });
});

describe("aster-lint silences", () => {
  test("a silence covers its own line or the next, and must give a reason", () => {
    const source = [
      "<!-- aster-allow native-button: the confirmation step needs a plain submit -->",
      "<button>Send</button>",
      "<select></select> <!-- aster-allow native-select: a native list of 200 time zones -->",
      "<!-- aster-allow native-table -->",
      "<table></table>",
      "<!-- aster-allow native-dialog: nothing here -->",
      "<!-- aster-allow native-buton: misspelt -->",
    ].join("\n");
    const report = lintSource("page.html", source)!;
    expect(report.findings.map(f => `${f.line}:${f.rule}`)).toEqual(["4:allow-reason", "6:allow-unused", "7:allow-unknown"]);
    expect(report.allowances.map(a => [a.line, a.used])).toEqual([[1, true], [3, true], [4, true], [6, false], [7, false]]);
  });

  test("JavaScript and CSS comments silence too, for several rules at once", () => {
    expect(rules("view.ts", "// aster-allow native-button, native-select: a print-only summary\nhtml`<button></button><select></select>`")).toEqual([]);
    expect(rules("app.css", "/* aster-allow css-colour: the brand mark's fixed colour */\n.logo { color: #0a5; }")).toEqual([]);
  });
});

describe("aster-lint catalogue", () => {
  const reference = readdirSync(join(import.meta.dir, "../../../docs/reference"))
    .filter(f => f.endsWith(".md"))
    .map(f => readFileSync(join(import.meta.dir, "../../../docs/reference", f), "utf8"))
    .join("\n");

  test("every suggested element and reference entry exists in the reference", () => {
    for (const rule of [...Object.values(ELEMENT_RULES), ...Object.values(ROLE_RULES)]) {
      for (const entry of rule.entries) expect([rule.id, reference.includes(`\n## ${entry}\n`)]).toEqual([rule.id, true]);
      for (const tag of rule.use) expect([rule.id, reference.includes(`\`${tag}\``)]).toEqual([rule.id, true]);
    }
  });
});


describe("aster-lint consumer command", () => {
  test("rejects native Lit controls by default and accepts replacements or justified local gaps", () => {
    const directory = mkdtempSync(join(tmpdir(), "aster-lint-consumer-"));
    const file = join(directory, "registry.ts");
    const cli = join(import.meta.dir, "../tools/aster-lint.ts");
    const run = () => Bun.spawnSync([process.execPath, cli, "--allowances", file], { cwd: directory });
    try {
      writeFileSync(file, [
        'const Controls = html`<label>Find tickets<input type="search" .value=${model.search}></label>',
        '  <label>Queue<select .value=${model.queue}><option value="all">All tickets</option></select></label>`;',
        'const header = html`${agent ? html`<select ?disabled=${sending}><option>Public reply</option></select>` : nothing}`;',
      ].join("\n"));
      const native = run();
      expect(native.exitCode).toBe(1);
      const output = native.stdout.toString();
      expect(output).toContain("registry.ts:1:42  native-input");
      expect(output).toContain("registry.ts:2:15  native-select");
      expect(output).toContain("registry.ts:3:36  native-select");
      expect(output).toContain("aster-field");
      expect(output).toContain("aster-select");
      expect(output).toContain("3 problems");

      writeFileSync(file, [
        'const Controls = html`<aster-field .model=${search}></aster-field>',
        '  <aster-select .model=${queue}></aster-select>`;',
        'const header = html`${agent ? html`<aster-select .model=${mode}></aster-select>` : nothing}`;',
      ].join("\n"));
      expect(run().exitCode).toBe(0);

      writeFileSync(file, '// aster-allow native-input: browser credential autofill requires the native password input\nhtml`<input type="password" autocomplete="current-password">`;');
      const gap = run();
      expect(gap.exitCode).toBe(0);
      expect(gap.stdout.toString()).toContain("registry.ts:1  native-input: browser credential autofill");
      writeFileSync(file, '// aster-allow native-input\nhtml`<input type="password">`;');
      const unjustified = run();
      expect(unjustified.exitCode).toBe(1);
      expect(unjustified.stdout.toString()).toContain("allow-reason");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe("compact actions", () => {
  test("CLI advice exits zero while a missing icon name exits one", () => {
    const directory = mkdtempSync(join(tmpdir(), "aster-lint-actions-"));
    const file = join(directory, "actions.ts");
    const cli = join(import.meta.dir, "../tools/aster-lint.ts");
    const run = () => Bun.spawnSync([process.execPath, cli, file], { cwd: directory });
    try {
      writeFileSync(file, '// aster-allow role-toolbar: custom toolbar integration\nhtml`<div role="toolbar"><aster-button .label=${"Refresh"}></aster-button></div>`');
      const advice = run();
      expect(advice.exitCode).toBe(0);
      expect(advice.stdout.toString()).toContain("1 recommendation");
      expect(advice.stdout.toString()).toContain("0 problems");
      writeFileSync(file, 'html`<aster-button .icon=${actionIcons.copy} .labelled=${false}></aster-button>`');
      const unnamed = run();
      expect(unnamed.exitCode).toBe(1);
      expect(unnamed.stdout.toString()).toContain("icon-button-name");
    } finally { rmSync(directory, { recursive: true, force: true }); }
  });
  test("recommendations do not enter blocking findings", () => {
    const report = lintSource("view.ts", 'html`<div role="toolbar"><aster-button .label=${"Refresh"}></aster-button></div>`')!;
    expect(report.findings.map(item => item.rule)).toEqual(["role-toolbar"]);
    expect(report.recommendations.map(item => item.rule)).toEqual(["prefer-action-icon"]);
    expect(lintSource("view.ts", 'html`<div role="toolbar"><aster-button .label=${"Save"}></aster-button></div>`')!.recommendations).toEqual([]);
    expect(lintSource("view.ts", 'html`<aster-button .label=${"Remove"}></aster-button>`')!.recommendations).toEqual([]);
  });
  test("literal Lit bindings distinguish empty labels from dynamic labels", () => {
    const source = (label: string) => 'html`<aster-button .icon=${actionIcons.copy} .labelled=${false} ' + label + '></aster-button>`';
    expect(lintSource("view.ts", source('.label=${""}'))!.findings.map(item => item.rule)).toEqual(["icon-button-name"]);
    expect(lintSource("view.ts", source('.label=${"Copy"}'))!.findings).toEqual([]);
    expect(lintSource("view.ts", source('.label=${label.value}'))!.findings).toEqual([]);
    expect(lintSource("view.ts", source('label="Copy"'))!.findings.map(item => item.rule)).toEqual(["icon-button-name"]);
    expect(lintSource("view.ts", source('.label="${label}"'))!.findings).toEqual([]);
    expect(lintSource("view.ts", source('.label="Copy ${label}"'))!.findings).toEqual([]);
    expect(lintSource("view.ts", source('${spreadButtonProperties}'))!.findings).toEqual([]);
    expect(lintSource("view.ts", source('.label=${condition ? "Copy" : other}'))!.findings).toEqual([]);
    expect(lintSource("view.ts", source(''))!.findings.map(item => item.rule)).toEqual(["icon-button-name"]);
    expect(lintSource("view.ts", 'html`<aster-button .icon=${actionIcons.copy}></aster-button>`')!.findings.map(item => item.rule)).toEqual(["icon-button-name"]);
  });
  test("recommends the built-in selection column for explicit grid selection", () => {
    const lint = (props: string) => lintSource("view.ts", 'html`<aster-grid ' + props + '></aster-grid>`')!;
    for (const props of ['.selectable=${true}', '.selection=${selection}']) {
      const report = lint(props);
      expect(report.findings).toEqual([]);
      expect(report.recommendations.map(item => item.rule)).toEqual(["prefer-selection-column"]);
    }
    for (const props of [
      '.collection=${rows}',
      '.selection=${undefined}',
      '.selection=${selection} .selectable=${false}',
      '.selection=${selection} .selectable=${canSelect}',
      '.selection=${selection} .selectionColumn=${false}',
      '.selection=${selection} .selectionColumn=${true}',
      '.selection=${selection} .features=${features}',
      '.selection=${selection} .expansion=${openEditor}',
      '${spreadGridProperties} .selectable=${true}',
    ]) expect(lint(props).recommendations, props).toEqual([]);
  });
  test("recommends grid selection in a composition without treating it as an error", () => {
    const props = { selection: { ref: "model.selection" } };
    const definition = (extra = {}) => JSON.stringify({ children: { table: { type: "Grid", props: { ...props, ...extra } } } });
    const report = lintSource("view.ui.json", definition())!;
    expect(report.findings).toEqual([]);
    expect(report.recommendations.map(item => item.rule)).toEqual(["prefer-selection-column"]);
    expect(lintSource("view.ui.json", definition({ selectionColumn: false }))!.recommendations).toEqual([]);
  });
  test("composition Button props accept literal names and leave references unknown", () => {
    const source = (label: string) => 'version: 1\nchildren:\n  copy:\n    type: Button\n    props:\n      icon: { renderer: copy-icon }\n      labelled: false\n' + label;
    expect(lintSource("view.ui.yaml", source(''))!.findings.map(item => item.rule)).toEqual(["icon-button-name"]);
    expect(lintSource("view.ui.yaml", source('      label: Copy\n'))!.findings).toEqual([]);
    expect(lintSource("view.ui.yaml", source('      label: { ref: inputs.copyLabel }\n'))!.findings).toEqual([]);
    expect(lintSource("view.ui.yaml", source('      label: { bind: model.copyLabel }\n'))!.findings).toEqual([]);
  });
  test("allowing native markup does not suppress an unnamed hidden SVG button", () => {
    const report = lintSource("page.html", '<!-- aster-allow native-button: platform integration -->\n<button><svg aria-hidden="true"><path d="M1 1"/></svg></button>')!;
    expect(report.findings.map(item => item.rule)).toEqual(["icon-button-name"]);
    expect(lintSource("page.html", '<button><svg aria-hidden="true"><title>Copy</title></svg></button>')!.findings.map(item => item.rule)).toEqual(["icon-button-name", "native-button"]);
    expect(lintSource("page.html", '<button><svg aria-hidden="true"></svg><span>Copy</span><svg aria-hidden="true"></svg></button>')!.findings.map(item => item.rule)).toEqual(["native-button"]);
  });
});
