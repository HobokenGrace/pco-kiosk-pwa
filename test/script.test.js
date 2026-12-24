// Unit checks for script.user.js with a stubbed DOM and a simulated clock.
// Run: bun test   (no install needed)
import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";

const SOURCE = readFileSync(new URL("../script.user.js", import.meta.url), "utf8");
const IOS15_UA = "Mozilla/5.0 (iPad; CPU OS 15_8_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1";

/**
 * Runs the whole userscript against a fake page. `page` is mutable: set `fields`,
 * `loading`, `confirmation` ("success" | "verify" | null) and `path`, then call tick().
 */
function load({ path = "/people/forms/1063251", host = "hobokengrace.churchcenter.com", framed = false, hidden = false } = {}) {
  const page = { fields: false, loading: true, confirmation: null };
  const alerts = [], events = [], intervals = [], observers = [], listeners = {}, nodes = [];
  let now = 0;
  const location = { hostname: host, pathname: path, href: `https://${host}${path}` };
  const win = { __ccSafari15Fix: undefined, location };
  win.self = win;
  win.top = framed ? {} : win;
  const el = (props) => ({ remove() { const i = nodes.indexOf(this); if (i >= 0) nodes.splice(i, 1); }, getClientRects: () => [1], ...props });
  const head = { appendChild: (n) => nodes.push(n) };
  const document = {
    readyState: "complete",
    visibilityState: hidden ? "hidden" : "visible",
    head,
    documentElement: head,
    createElement: (tag) => el({ tag }),
    getElementById: (id) => nodes.find((n) => n.id === id) ?? null,
    addEventListener: (type, fn) => { (listeners[type] ??= []).push(fn); },
    querySelector(sel) {
      if (sel.startsWith("form input")) return page.fields ? el({}) : null;
      if (sel === ".loading-wrapper") return page.loading ? el({}) : null;
      if (sel === ".alert.warning-alert") return page.confirmation === "verify" ? el({}) : null;
      if (sel === "header.Header") return el({});
      return null;
    },
    querySelectorAll(sel) {
      if (sel === "button") return page.confirmation ? [el({ textContent: "Submit another response" })] : [el({ textContent: "Submit" })];
      if (sel.includes("success-alert")) {
        if (page.confirmation === "success") return [el({ textContent: "Thanks! Your answers have been submitted." })];
        if (page.confirmation === "verify") return [el({ textContent: "Your form has been submitted." })];
      }
      return [];
    },
  };
  const globals = {
    location, window: win, document,
    navigator: { userAgent: IOS15_UA },
    localStorage: { _s: {}, getItem(k) { return this._s[k] ?? null; }, setItem(k, v) { this._s[k] = v; } },
    MutationObserver: class { constructor(fn) { this.fn = fn; observers.push(this); } observe() {} },
    console: { log() {}, error() {} },
    performance: { now: () => now },
    fetch: (url, opts) => { events.push({ url, ...JSON.parse(opts.body) }); return Promise.resolve(); },
    setInterval: (fn) => { intervals.push(fn); return intervals.length; },
    clearInterval: () => {},
    Date: { now: () => now },
    alert: (msg) => { alerts.push(msg); },
  };
  const scope = new Function(...Object.keys(globals), SOURCE + "\n;return { ccIsKioskFormPage: typeof ccIsKioskFormPage === \"function\" ? ccIsKioskFormPage : null, ccPlanModuleShim: typeof ccPlanModuleShim === \"function\" ? ccPlanModuleShim : null };")(...Object.values(globals));
  return {
    page, alerts, events, intervals, observers, nodes, win, location, scope,
    names: () => events.map((e) => e.event),
    /** Advances the clock to `ms` in 1 s steps, running the interval each step. */
    runTo(ms) { while (now < ms) { now = Math.min(now + 1000, ms); intervals.forEach((f) => f()); } },
    setHidden(h) { document.visibilityState = h ? "hidden" : "visible"; (listeners.visibilitychange ?? []).forEach((f) => f()); },
  };
}

describe("scope allowlist", () => {
  test("acts on both kiosk forms in the top frame", () => {
    for (const path of ["/people/forms/1063251", "/people/forms/1395954", "/people/forms/1063251/"]) {
      const k = load({ path });
      expect(k.nodes.some((n) => n.id === "cc-kiosk-hide-header")).toBe(true);
      expect(k.win.__ccSafari15Fix).toEqual({ active: false, reason: "native class static blocks" });
      expect(k.intervals.length).toBe(1);
    }
  });

  test("leaves other Church Center pages, other forms, other hosts and frames untouched", () => {
    const cases = [
      { path: "/people/forms/9999999" },
      { path: "/people/forms/10632510" },
      { path: "/people/forms/submissions/verify" },
      { path: "/home" },
      { path: "/" },
      { host: "other.churchcenter.com" },
      { framed: true },
    ];
    for (const c of cases) {
      const k = load(c);
      expect([c, k.nodes.length, k.observers.length, k.intervals.length, k.win.__ccSafari15Fix]).toEqual([c, 0, 0, 0, undefined]);
    }
  });

  test("the rule hides both the header and the footer", () => {
    const k = load();
    const style = k.nodes.find((n) => n.id === "cc-kiosk-hide-header");
    expect(style.textContent).toBe("header.Header,footer.site-footer{display:none!important}");
  });

  test("removes the header rule if the app navigates away from the form", () => {
    const k = load();
    k.location.pathname = "/home";
    k.observers.forEach((o) => o.fn([]));
    expect(k.nodes.some((n) => n.id === "cc-kiosk-hide-header")).toBe(false);
    k.location.pathname = "/people/forms/1063251";
    k.observers.forEach((o) => o.fn([]));
    expect(k.nodes.some((n) => n.id === "cc-kiosk-hide-header")).toBe(true);
  });
});

describe("stuck double check", () => {
  test("fields at 25 s: no stuck, one loaded", () => {
    const k = load();
    k.runTo(24000);
    k.page.fields = true;
    k.page.loading = false;
    k.runTo(120000);
    expect(k.names()).toEqual(["kiosk_form_loaded"]);
  });

  test("no fields by 60 s: exactly one stuck; loaded still sent when fields appear later", () => {
    const k = load();
    k.runTo(59000);
    expect(k.names()).toEqual([]);
    k.runTo(60000);
    expect(k.names()).toEqual(["kiosk_form_stuck"]);
    k.runTo(300000);
    expect(k.names()).toEqual(["kiosk_form_stuck"]);
    k.page.fields = true;
    k.runTo(301000);
    expect(k.names()).toEqual(["kiosk_form_stuck", "kiosk_form_loaded"]);
  });

  test("loading gone at the second check (for example an error page): no stuck", () => {
    const k = load();
    k.runTo(30000);
    k.page.loading = false;
    k.runTo(120000);
    expect(k.names()).toEqual([]);
  });

  test("hidden-tab time does not count", () => {
    const k = load({ hidden: true });
    k.runTo(100000); // 100 s hidden
    expect(k.names()).toEqual([]);
    k.setHidden(false);
    k.runTo(159000); // 59 s visible
    expect(k.names()).toEqual([]);
    k.setHidden(true);
    k.runTo(400000);
    k.setHidden(false);
    k.runTo(401000); // 60 s visible
    expect(k.names()).toEqual(["kiosk_form_stuck"]);
  });
});

describe("submit tracking", () => {
  test("two submissions send two events; the form showing again re-arms", () => {
    const k = load();
    k.page.loading = false;
    k.page.fields = true;
    k.runTo(5000);
    k.page.fields = false;
    k.page.confirmation = "success";
    k.runTo(10000); // confirmation stays on screen for several ticks
    k.page.confirmation = null; // "Submit another response" tapped
    k.page.fields = true;
    k.runTo(15000);
    k.page.fields = false;
    k.page.confirmation = "verify";
    k.runTo(20000);
    expect(k.names()).toEqual(["kiosk_form_loaded", "kiosk_form_submitted", "kiosk_form_submitted"]);
    const submitted = k.events.filter((e) => e.event === "kiosk_form_submitted").map((e) => e.properties.verification_required);
    expect(submitted).toEqual([false, true]);
    expect(k.intervals.length).toBe(1); // heartbeat keeps running
  });

  test("no submitted event without a form shown first", () => {
    const k = load();
    k.page.loading = false;
    k.page.confirmation = "success";
    k.runTo(10000);
    expect(k.names()).toEqual([]);
  });

  test("events carry only the expected properties", () => {
    const k = load();
    k.page.fields = true;
    k.runTo(1000);
    expect(Object.keys(k.events[0].properties).sort()).toEqual(["$process_person_profile", "fix_active", "ios_version", "path", "safari_version", "script_version"]);
    expect(k.events[0].properties.script_version).toBe(SOURCE.match(/@version\s+(\S+)/)[1]);
  });
});

describe("module shim plan (early vs late injection)", () => {
  // A fake document with one parser-inserted module script, as Church Center serves it.
  const doc = ({ readyState, fields = false }) => {
    const script = { nodeName: "SCRIPT", type: "module" };
    return {
      script,
      readyState,
      querySelectorAll: (sel) => (sel === 'script[type="module"]' ? [script] : []),
      querySelector: (sel) => (sel.startsWith("form input") && fields ? {} : null),
    };
  };
  const plan = (d, win = {}) => load().scope.ccPlanModuleShim(d, win);

  test("injected while parsing: early, diverts the module script", () => {
    const d = doc({ readyState: "loading" });
    expect(plan(d)).toEqual({ mode: "early", scripts: [d.script] });
  });

  test("injected after parsing (Userscripts on iOS, about 1 s in) with the app not started: late, re-runs it", () => {
    for (const readyState of ["interactive", "complete"]) {
      const d = doc({ readyState });
      expect(plan(d)).toEqual({ mode: "late", scripts: [d.script] });
    }
  });

  test("injected after the app started: nothing is re-run (no double boot)", () => {
    expect(plan(doc({ readyState: "complete" }), { __reactRouterRouteModules: {} })).toEqual({ mode: "native-started", scripts: [] });
    expect(plan(doc({ readyState: "complete", fields: true }))).toEqual({ mode: "native-started", scripts: [] });
  });
});

test("no alert() dialogs", () => {
  expect(load().alerts).toEqual([]);
  expect(/(^|[^.\w-])alert\s*\(/m.test(SOURCE)).toBe(false);
});
