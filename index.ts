import { on, onDisconnect, chrona, ModelError } from "chrona";
import { boundedUpload, createHttpTransfers } from "chrona/transport";
import { storage } from "chrona/storage";
import { createFiles } from "./files";

const files = createFiles(storage.resource("documents", "tree"), storage.resource("versions", "tree"));
const transfers = createHttpTransfers();
onDisconnect(transfers.close);
on("tool", async event => {
  if (event.id !== "file-transfer") return { result: await files.tool(event.id, event.args, event.now) };
  if (event.caller?.kind !== "module" || event.caller.moduleId !== chrona.dependencies.web) throw new ModelError("forbidden", "Web owns the browser file transfer");
  const { action, ref, name } = event.args;
  if (typeof ref !== "string" || !ref.startsWith("files/")) throw new ModelError("invalid", "Invalid file reference");
  const path = ref.slice("files/".length);
  if (action === "read") return { result: transfers.offer("GET", () => files.download(path)) };
  if (action === "write" && typeof name === "string" && (path === "root" || path.startsWith("root/"))) return { result: transfers.offer("POST", async request =>
    Response.json(await files.upload(path === "root" ? "" : path.slice("root/".length), name, boundedUpload(request), event.now))) };
  throw new ModelError("invalid", "Invalid file transfer action");
});
