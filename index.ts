import { on, onDisconnect, chrona, ModelError } from "chrona";
import { boundedUpload, createHttpTransfers } from "chrona/transport";
import { storage } from "chrona/storage";
import { createFiles } from "./files";
import { PAGE, SIDEBAR, PREVIEW, WORKSPACE } from "./page";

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
// Register the documents page with web; a web without pages is not a fault: Chrona tells this module again when web changes.
on("register", async () => {
  for (const page of [PAGE, SIDEBAR, PREVIEW, WORKSPACE]) {
    const registration = await chrona.call({ moduleId: chrona.dependencies["web"]!, tool: "page-set" }, page);
    if (registration && typeof registration === "object" && "error" in registration) throw new Error(`Page registration failed: ${String(registration.error)}`);
  }
  return {};
});
