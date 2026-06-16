const fs = require("fs");
const vm = require("vm");

const html = fs.readFileSync("index.html", "utf8");
if (!html.includes("./app.js") || !html.includes("./data/game-data.js")) {
  throw new Error("index.html does not include expected scripts");
}

const dataCode = fs.readFileSync("data/game-data.js", "utf8");
const appCode = fs.readFileSync("app.js", "utf8");

function encodePayload(payload) {
  const json = JSON.stringify(payload);
  return Buffer.from(json, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function runApp(hash) {
  const elements = {};
  function makeElement(id) {
    return {
      id,
      innerHTML: "",
      value: "",
      dataset: {},
      addEventListener() {},
      closest() { return null; },
      querySelector() { return null; },
      select() {},
    };
  }

  const sandbox = {
    window: {},
    document: {
      getElementById(id) {
        if (!elements[id]) elements[id] = makeElement(id);
        return elements[id];
      },
      querySelector() {
        return { value: "box" };
      },
    },
    location: {
      origin: "https://example.com",
      pathname: "/",
      href: `https://example.com/${hash || ""}`,
      hash: hash || "",
    },
    history: {
      replaceState() {},
    },
    navigator: {},
    addEventListener() {},
    setTimeout(callback) {
      callback();
    },
    TextEncoder,
    TextDecoder,
    btoa(str) {
      return Buffer.from(str, "binary").toString("base64");
    },
    atob(str) {
      return Buffer.from(str, "base64").toString("binary");
    },
    console,
  };

  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(dataCode, sandbox, { filename: "data/game-data.js" });
  vm.runInContext(appCode, sandbox, { filename: "app.js" });
  return { sandbox, html: elements.app.innerHTML };
}

const first = runApp("");
const data = first.sandbox.window.CPBL_DRAFT_DATA;
if (!data || data.teams.length < 8) {
  throw new Error("game data is missing teams");
}
if (!first.html.includes("中職選秀挑戰") || !first.html.includes("規則簡介")) {
  throw new Error("home screen did not render expected content");
}

const payload = {
  v: 1,
  dv: data.dataVersion,
  mode: "box",
  seed: "smoke-seed",
  rounds: data.teams.slice(0, 8).map((team) => team.id),
  players: [],
};
const joined = runApp(`#challenge=${encodePayload(payload)}`);
if (!joined.html.includes("朋友題庫") || !joined.html.includes("開始同一份題庫")) {
  throw new Error("challenge link did not render join screen");
}

console.log(`smoke ok: ${data.teams.length} team-seasons`);
