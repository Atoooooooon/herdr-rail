// Copy only this layout's assets. Preflight every destination before changing any files.
import fs from "node:fs";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const root = fileURLToPath(new URL("../", import.meta.url));
const home = process.env.HERDR_APP_HOME || join(homedir(), ".config", "herdr-app");
const name = "herdr-glass-rail";
const args = process.argv.slice(2);
if (args.some(a => a !== "--activate")) throw Error("Usage: node scripts/install.mjs [--activate]");
if (args.length && process.env.HERDR_APP_HOME) throw Error("Activation requires the default Herdr home");
if (!fs.existsSync(join(home, "mods"))) throw Error("Open Herdr once before installing");
const mods = fs.readdirSync(join(root,"mods")).filter(m => m.startsWith("glass-rail-"));
const pending = [];
function plan(rel) {
  const src = join(root, rel), dst = join(home, rel);
  if (fs.lstatSync(src).isDirectory()) {
    for (const file of fs.readdirSync(src)) {
      if (!file.startsWith(".") && !["gpui-kit.d.ts","jsconfig.json"].includes(file)) plan(join(rel,file));
    }
  } else if (!fs.existsSync(dst)) pending.push(rel);
  else if (!fs.readFileSync(src).equals(fs.readFileSync(dst))) throw Error("Existing file differs, please back it up and merge: " + dst);
}
for (const m of mods) plan(join("mods",m));
plan("themes/" + name + ".json");
plan("layouts/" + name + ".svg");
plan("layouts/" + name + ".json");

const keys = join(home,"keys.json");
const original = fs.existsSync(keys) ? fs.readFileSync(keys,"utf8") : "{}";
const merged = JSON.parse(original);
let changed = false;
for (const [scope, bindings] of Object.entries(JSON.parse(fs.readFileSync(join(root,"keys.json"),"utf8")))) {
  merged[scope] ??= {};
  for (const [key, command] of Object.entries(bindings)) {
    if (merged[scope][key] === command) continue;
    if (key in merged[scope]) throw Error("Shortcut conflict in " + scope + " for " + key);
    merged[scope][key] = command;
    changed = true;
  }
}
for (const rel of pending) {
  const dst = join(home,rel);
  fs.mkdirSync(dirname(dst),{recursive:true});
  fs.copyFileSync(join(root,rel),dst,fs.constants.COPYFILE_EXCL);
}
if (changed) {
  if (fs.existsSync(keys)) {
    if (fs.readFileSync(keys,"utf8") !== original) throw Error("Keys changed during installation. Retry.");
    fs.copyFileSync(keys,keys+".bak-"+name+"-"+Date.now(),fs.constants.COPYFILE_EXCL);
  }
  const tmp = keys + "." + process.pid;
  fs.writeFileSync(tmp,JSON.stringify(merged,null,2)+"\n",{flag:"wx"});
  fs.renameSync(tmp,keys);
}
console.log("Installed", name, "·", pending.length, "new files");
if (args.includes("--activate")) {
  for (const mod of mods) execFileSync("herdr-app",["check","mods/"+mod],{cwd:home,stdio:"inherit"});
  execFileSync("herdr-app",["do","layout.switch","--name",name],{stdio:"inherit"});
}
