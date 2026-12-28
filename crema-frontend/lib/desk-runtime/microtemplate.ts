/**
 * Desk's client-side templates (frappe/public/js/frappe/microtemplate.js): frappe.template.compile, frappe.render and
 * frappe.render_template. Apps ship `.html` templates that Desk's build turns into `frappe.templates[name]`
 * (doctype folders through the meta's `__js`, app bundles through the html import plugin), and form scripts render
 * them (leave_application.js: frappe.render_template("leave_application_dashboard", { data })).
 *
 * The compiled function runs inside the runtime's scope, so a template sees `__`, `cint`, `jQuery`, `frappe`, … like
 * the window globals it sees in Desk.
 */

type Compiled = (obj: unknown) => string;

export interface Microtemplate {
  template: { compiled: Record<string, Compiled>; debug: Record<string, string>; compile: (str: string, name?: string) => Compiled };
  templates: Record<string, string>;
  render: (str: string, data?: unknown, name?: string) => string;
  render_template: (name: string, data?: unknown) => string;
}

let seq = 0;
const randomName = () => `_t${(seq++).toString(36)}`;

/** microtemplate.js compile: jinja-ish tags → a function body (same rewrite rules, same order) */
export function templateSource(input: string): string {
  let str = input.replace(/{{/g, "{%=").replace(/}}/g, "%}");
  str = str.replace(/{%\s?if\s?\s?not\s?([^(][^%{]+)\s?%}/g, "{% if (! $1) { %}");
  str = str.replace(/{%\s?if\s?([^(][^%{]+)\s?%}/g, "{% if ($1) { %}");
  str = str.replace(/{%\s?for\s([a-z._]+)\sin\s([a-z._]+)\s?%}/g, (_m, item: string, list: string) => {
    const i = randomName();
    const len = randomName();
    return `{% for (var ${i}=0, ${len}=${list}.length; ${i}<${len}; ${i}++) { var ${item} = ${list}[${i}]; ${item}._index = ${i}; %}`;
  });
  str = str.replace(/{%\s?endif\s?%}/g, "{% }; %}");
  str = str.replace(/{%\s?else\s?%}/g, "{% } else { %}");
  str = str.replace(/{%\s?endfor\s?%}/g, "{% }; %}");
  return (
    "var _p=[],print=function(){_p.push.apply(_p,arguments)};" +
    "with(obj){\n_p.push('" +
    str
      .replace(/[\r\t\n]/g, " ")
      .split("{%")
      .join("\t")
      .replace(/((^|%})[^\t]*)'/g, "$1\r")
      .replace(/\t=(.*?)%}/g, "',$1,'")
      .split("\t")
      .join("');\n")
      .split("%}")
      .join("\n_p.push('")
      .split("\r")
      .join("\\'") +
    "');}return _p.join('');"
  );
}

export function makeMicrotemplate(scope: object, onError: (msg: string) => never): Microtemplate {
  const templates: Record<string, string> = {};
  const template: Microtemplate["template"] = {
    compiled: {},
    debug: {},
    compile(str, name) {
      const key = name || str;
      if (!template.compiled[key]) {
        const body = templateSource(String(str ?? ""));
        template.debug[key] = body;
        try {
          // the app's own template, compiled the way Desk compiles it. The template function sits inside the scope's
          // `with`, so its own `obj`, `_p` and loop variables are locals and every other name is a runtime global
          // eslint-disable-next-line no-new-func
          const make = new Function("__scope", `with (__scope) { return function (obj) {\n${body}\n}; }`) as (s: object) => Compiled; // react-doctor-disable-line no-eval
          const fn = make(scope);
          template.compiled[key] = (obj) => fn(obj ?? {});
        } catch (e) {
          console.error(`[desk-runtime] template ${name ?? ""} failed to compile`, e);
          template.compiled[key] = () => "";
        }
      }
      return template.compiled[key];
    },
  };
  const render = (str: string, data?: unknown, name?: string) => template.compile(str, name)(data ?? {});
  const render_template = (name: string, data?: unknown) => {
    const tpl = String(name).includes(" ") ? name : templates[name];
    if (!tpl) onError(`Template <b>${name}</b> not found.`);
    return render(tpl, data ?? {}, name);
  };
  return { template, templates, render, render_template };
}
