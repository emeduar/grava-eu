import { createClient } from "@supabase/supabase-js";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const destination = path.resolve(process.argv[2] ?? "");
if (!url || !key || process.argv.length < 3) throw new Error("Missing Storage backup configuration");

const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const bucket = supabase.storage.from("recordings");
const root = destination + path.sep;
let files = 0;

async function copyFolder(folder = "") {
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await bucket.list(folder, {
      limit: 1000,
      offset,
      sortBy: { column: "name", order: "asc" },
    });
    if (error) throw new Error("Could not list Storage objects for backup");
    if (!data?.length) break;
    for (const entry of data) {
      const objectPath = folder ? `${folder}/${entry.name}` : entry.name;
      if (!entry.id) {
        await copyFolder(objectPath);
        continue;
      }
      const output = path.resolve(destination, ...objectPath.split("/"));
      if (!output.startsWith(root)) throw new Error("Invalid Storage object path");
      const { data: blob, error: downloadError } = await bucket.download(objectPath);
      if (downloadError || !blob) throw new Error("Could not download a Storage object for backup");
      await mkdir(path.dirname(output), { recursive: true });
      await writeFile(output, Buffer.from(await blob.arrayBuffer()));
      files++;
    }
    if (data.length < 1000) break;
  }
}

await copyFolder();
process.stdout.write(`Storage backup copied ${files} files.\n`);
