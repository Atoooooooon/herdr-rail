import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

test("restore into a fresh home, repeat, then protect local edits", t => {
  const home = fs.mkdtempSync(join(tmpdir(),"herdr-restore-"));
  t.after(() => fs.rmSync(home,{recursive:true,force:true}));
  fs.mkdirSync(join(home,"mods"));
  fs.writeFileSync(join(home,"keys.json"),'{"global":{"cmd-q":"app.quit"}}');
  const install = () => spawnSync(process.execPath,["scripts/install.mjs"],{env:{...process.env,HERDR_APP_HOME:home}});
  const read = rel => JSON.parse(fs.readFileSync(join(home,rel),"utf8"));
  assert.equal(install().status,0);
  const layout = read("layouts/herdr-glass-rail.json");
  for (const file of [layout.preview, layout.background.image, "themes/"+layout.theme+".json"])
    assert.ok(fs.existsSync(join(home,file)),file);
  const inspect = n => {
    const mod = n.content?.mod;
    if (mod && !["files","pane"].includes(mod)) assert.ok(fs.existsSync(join(home,"mods",mod,"main.js")),mod);
    n.children?.forEach(inspect);
  };
  inspect(layout);
  const schedule = "mods/glass-rail-schedule";
  assert.equal(read(schedule + "/mod.json").palette[0].args.name, "glass-rail-schedule");
  assert.ok(fs.existsSync(join(home, schedule, "scheduler.py")));
  assert.equal(read("keys.json").global["cmd-q"],"app.quit");
  assert.equal(read("keys.json")["layout:herdr-glass-rail"]["cmd-shift-g"],"glass-rail-tabs.review");
  assert.equal(install().status,0);
  const theme = join(home,"themes/herdr-glass-rail.json");
  fs.writeFileSync(theme,"{}");
  assert.notEqual(install().status,0);
  assert.equal(fs.readFileSync(theme,"utf8"),"{}");
});
