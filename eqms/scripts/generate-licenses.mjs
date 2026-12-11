/**
 * Writes the list of licences shown in System Information > Licenses.
 *
 * Library licences are read from what is installed, not typed in:
 *   - web application: package-lock.json and node_modules (the packages that ship, and the direct build and test tools)
 *   - server: the runtime dependency list of Maven and the POM files in the local repository
 *   - chart renderer and document converter: the packages inside their running container / image
 * Servers, base images and fonts have no manifest to read: they are written below and must be updated with docker-compose.
 *
 * Needs `npm install`, Docker with the EQMS containers, and before it, in eqms-backend:
 *   ./mvnw -o -q dependency:list -DincludeScope=runtime -DoutputFile=target/deps-runtime.txt
 * Run: node scripts/generate-licenses.mjs
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const server = resolve(web, "..", "eqms-backend");
const output = join(web, "src/features/settings/system-information/licenses.json");
const NOT_STATED = "Not stated";

const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const docker = (args) => execFileSync("docker", args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });

/** The many spellings of one licence become its SPDX id; anything unknown stays as its authors wrote it. */
const SPELLINGS = [
  [/^(the )?apache( software)? licen[cs]e,?( version| v)? ?2(\.0)?$|^apache[- ]2(\.0)?$|^apache software license$|apache\.org\/licenses\/license-2\.0/i, "Apache-2.0"],
  [/^(the )?mit( license)?( \(mit\))?$/i, "MIT"],
  [/^(the )?bsd[- ]3[- ]clause( license)?$|^3-clause bsd license$|^new bsd license$/i, "BSD-3-Clause"],
  [/^(the )?bsd[- ]2[- ]clause( license)?$/i, "BSD-2-Clause"],
  [/^eclipse public license(,)?( -)?( version| v)? ?1(\.0)?$|^epl[- ]1\.0$/i, "EPL-1.0"],
  [/^eclipse public license(,)?( -)?( version| v)? ?2(\.0)?$|^epl[- ]2\.0$/i, "EPL-2.0"],
  [/^gnu lesser general public license$|^lgpl[- ]2\.1(-only)?$|^gnu lesser general public license.*2\.1/i, "LGPL-2.1"],
  [/^gpl2 w\/ cpe$|^gnu general public license.*classpath/i, "GPL-2.0 WITH Classpath-exception-2.0"],
  [/^python software foundation license$|^psfl$/i, "PSF-2.0"],
  [/^mozilla public license 2\.0.*$/i, "MPL-2.0"],
  [/^(eclipse distribution license.*1\.0|edl 1\.0)$/i, "EDL-1.0"],
  [/^eclipse public license v\. 2\.0$/i, "EPL-2.0"],
  [/^gnu library general public license v2\.1 or later$/i, "LGPL-2.1-or-later"],
  [/^public domain, per creative commons cc0$/i, "CC0-1.0"],
  [/gsap\.com\/standard-license/i, "GSAP Standard License"],
];
/** Packages whose manifest does not name the licence: what their own licence file says. */
const READ_BY_HAND = {
  "@animate-ui/react": "MIT + Commons Clause",
  "@embedpdf/plugin-form": "MIT",
  pypdfium2: "BSD-3-Clause / Apache-2.0",
};

const spdx = (name) => {
  const text = String(name ?? "").trim().replace(/\s+/g, " ");
  if (!text) return NOT_STATED;
  return SPELLINGS.find(([pattern]) => pattern.test(text))?.[1] ?? text;
};
const oneOf = (names) => [...new Set(names.map(spdx))].join(" / ") || NOT_STATED;

const npmLicense = (manifest) => {
  const declared = manifest.license ?? manifest.licenses;
  if (Array.isArray(declared)) return oneOf(declared.map((entry) => entry.type ?? entry));
  return spdx(declared?.type ?? declared);
};

const unique = (items) => [...new Map(items.map((entry) => [`${entry.name}@${entry.version}`, { ...entry, license: READ_BY_HAND[entry.name] ?? entry.license }])).values()].sort((a, b) => a.name.localeCompare(b.name));

function webPackages() {
  const lock = json(join(web, "package-lock.json")).packages;
  const entries = Object.entries(lock).filter(([path, entry]) => path && !entry.dev && !entry.link);
  return unique(entries.flatMap(([path, entry]) => {
    const manifest = join(web, path, "package.json");
    // An optional package built for another operating system is in the lock file but is not installed.
    if (!existsSync(manifest) && entry.optional) return [];
    const installed = json(manifest);
    return [{ name: path.split("node_modules/").pop(), version: installed.version, license: npmLicense(installed) }];
  }));
}

function webTools() {
  return Object.keys(json(join(web, "package.json")).devDependencies).map((name) => {
    const installed = json(join(web, "node_modules", name, "package.json"));
    return { name, version: installed.version, license: npmLicense(installed) };
  });
}

/** A POM without its own licences inherits them from its parent. */
function pomLicense(group, artifact, version) {
  const pom = readFileSync(join(homedir(), ".m2/repository", ...group.split("."), artifact, version, `${artifact}-${version}.pom`), "utf8").replace(/<!--[\s\S]*?-->/g, "");
  const names = [...pom.matchAll(/<license>[\s\S]*?<name>([^<]+)<\/name>[\s\S]*?<\/license>/g)].map((match) => match[1]);
  if (names.length) return oneOf(names);
  const parent = pom.match(/<parent>([\s\S]*?)<\/parent>/)?.[1];
  if (!parent) return NOT_STATED;
  const part = (tag) => parent.match(new RegExp(`<${tag}>\\s*([^<\\s]+)\\s*</${tag}>`))[1];
  return pomLicense(part("groupId"), part("artifactId"), part("version"));
}

function serverLibraries() {
  const list = readFileSync(join(server, "target/deps-runtime.txt"), "utf8").replace(/\u001b\[[0-9;]*m/g, "");
  return unique([...list.matchAll(/^\s+([\w.-]+):([\w.-]+):jar(?::[\w-]+)?:([\w.-]+):(?:compile|runtime)/gm)]
    .map(([, group, artifact, version]) => ({ name: `${group}:${artifact}`, version, license: pomLicense(group, artifact, version) })));
}

function chartRendererPackages() {
  const script = `const fs=require("fs"),p=require("path");const out=[];const walk=d=>{for(const n of fs.readdirSync(d)){if(n.startsWith("."))continue;const f=p.join(d,n);if(n.startsWith("@")){walk(f);continue}const m=p.join(f,"package.json");if(fs.existsSync(m))out.push(require(m));const s=p.join(f,"node_modules");if(fs.existsSync(s))walk(s)}};walk("/app/node_modules");console.log(JSON.stringify(out.map(({name,version,license,licenses})=>({name,version,license,licenses}))))`;
  return unique(JSON.parse(docker(["exec", "eqms-chart-renderer", "node", "-e", script])).map((manifest) => ({ name: manifest.name, version: manifest.version, license: npmLicense(manifest) })));
}

function converterPackages() {
  const script = [
    "import importlib.metadata as m, json",
    "out=[]",
    "for d in m.distributions():",
    "    x=d.metadata",
    "    c=[s.split(' :: ')[-1] for s in x.get_all('Classifier',[]) if s.startswith('License ::')]",
    "    out.append([x['Name'],x['Version'],x.get('License-Expression'),(x.get('License') or '').split(chr(10))[0],c])",
    "print(json.dumps(out))",
  ].join("\n");
  return unique(JSON.parse(docker(["run", "--rm", "--entrypoint", "python", "eqms-markitdown:local", "-c", script])).map(([name, version, expression, written, classifiers]) => {
    // The free-text field is used only when it is a short name, not "Dual License" or the start of a licence text.
    const short = written && written.length <= 40 && !/dual|dependency|copyright/i.test(written) ? written : "";
    return { name, version, license: expression || (short ? spdx(short) : oneOf(classifiers)) };
  }));
}

const item = (name, version, license) => ({ name, version, license });
const platform = [
  item("PostgreSQL", "17.10", "PostgreSQL"),
  item("Redis", "7.4.10", "RSALv2 / SSPL-1.0"),
  item("MinIO", "RELEASE.2025-04-22", "AGPL-3.0"),
  item("MinIO Client", "backup job", "AGPL-3.0"),
  item("ONLYOFFICE Docs Community", "9.4.0", "AGPL-3.0"),
  item("draw.io plugin for ONLYOFFICE", "1.0.5", "AGPL-3.0 (draw.io: Apache-2.0)"),
  item("ClamAV", "1.5.3", "GPL-2.0"),
  item("nginx", "1.27", "BSD-2-Clause"),
  item("Eclipse Temurin (Java runtime)", "21", "GPL-2.0 WITH Classpath-exception-2.0"),
  item("Node.js", "22", "MIT"),
  item("Python", "3.12", "PSF-2.0"),
  item("FFmpeg", "Ubuntu 22.04 package", "GPL-2.0-or-later"),
  item("rsync", "backup job", "GPL-3.0"),
  item("jq", "backup job", "MIT"),
  item("curl", "server and backup job", "curl"),
  item("Adminer (database tool)", "4.17.1", "Apache-2.0 / GPL-2.0"),
  item("MailHog (test mail server)", "1.0.1", "MIT"),
  item("Tailwind CSS (loaded from cdn.tailwindcss.com)", "3", "MIT"),
  item("Microsoft Graph / Office Online", "v1.0", "Microsoft commercial terms"),
];

const ofl = (name, version) => item(name, version, "OFL-1.1");
const assets = [
  ...["Inter", "Google Sans", "Google Sans Flex", "Comfortaa", "Gowun Batang", "Plus Jakarta Sans", "Questrial", "TikTok Sans"].map((name) => ofl(`${name} (font)`, "screens")),
  ...["Noto Sans", "Noto Serif", "Roboto Mono", "Oswald", "Tinos"].map((name) => ofl(`${name} (font)`, "PDF output")),
  item("Liberation fonts", "server image", "OFL-1.1"),
  item("DejaVu fonts", "server image", "Bitstream Vera"),
  item("Dashboard Icons (technology logos)", "this page", "Apache-2.0"),
  item("Devicon (technology logos)", "this page", "MIT"),
  item("Simple Icons (technology logos)", "this page", "CC0-1.0"),
];

const lombok = (library) => library.name === "org.projectlombok:lombok";
const libraries = serverLibraries();
const groups = [
  { id: "platform", items: platform },
  { id: "web", items: webPackages() },
  { id: "server", items: libraries.filter((library) => !lombok(library)) },
  { id: "charts", items: chartRendererPackages() },
  { id: "converter", items: converterPackages() },
  { id: "tools", items: [...webTools(), ...libraries.filter(lombok), item("Apache Maven", "3.9.16", "Apache-2.0")] },
  { id: "assets", items: assets },
];

const today = new Date();
const generatedOn = [today.getFullYear(), today.getMonth() + 1, today.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
// One component per line: a change of version or licence reads as one line in a review.
const text = groups.map((group) => `{"id":"${group.id}","items":[\n${group.items.map((entry) => JSON.stringify(entry)).join(",\n")}\n]}`).join(",\n");
writeFileSync(output, `{"generatedOn":"${generatedOn}","groups":[\n${text}\n]}\n`);

console.log(groups.map((group) => `${group.id}: ${group.items.length}`).join(", "));
const counts = {};
for (const group of groups) for (const entry of group.items) counts[entry.license] = (counts[entry.license] ?? 0) + 1;
console.log(Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([license, count]) => `${count}  ${license}`).join("\n"));
