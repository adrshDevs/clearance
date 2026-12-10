import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ACTION_FILES } from "../../../../../forge/src/engine/ci";

export const dynamicParams = false;

export function generateStaticParams() {
  return ACTION_FILES.map((file) => ({ file }));
}

export async function GET(_request: Request, { params }: RouteContext<"/ci/github-action/[file]">) {
  const { file } = await params;
  if (!(ACTION_FILES as readonly string[]).includes(file)) return new Response("Not found", { status: 404 });
  const text = await readFile(join(process.cwd(), "ci", "github-action", file), "utf8");
  return new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
