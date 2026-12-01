import type { Project } from "./types.ts";

/** Accepts a Windows path (as copied from Explorer) or a Linux one. */
export function toLinuxPath(input: string): string {
  let path = input.trim().replace(/^"(.*)"$/, "$1");
  const drive = /^([A-Za-z]):[\\/](.*)$/.exec(path);
  if (drive) path = `/mnt/${drive[1].toLowerCase()}/${drive[2].replaceAll("\\", "/")}`;
  return path.replace(/(?<=.)\/+$/, "");
}

const TOO_BROAD = [/^\/[^/]*$/, /^\/(mnt|home)\/[^/]+$/, /^\/mnt\/[a-z]\/[^/]+$/, /^\/mnt\/[a-z]\/Users\/[^/]+$/i];

export function validateProjects(projects: Project[]): Project[] {
  return projects.map((project) => {
    const name = typeof project?.name === "string" ? project.name.trim() : "";
    const path = typeof project?.path === "string" ? toLinuxPath(project.path) : "";
    const safe =
      /^[^\r\n:]{1,60}$/.test(name) &&
      path.startsWith("/") &&
      !/[\r\n"]/.test(path) &&
      !path.split("/").includes("..") &&
      !TOO_BROAD.some((pattern) => pattern.test(path));
    if (!safe) throw new Error(`invalid project: ${name || "(sem nome)"} ${path}`);
    return { name, path };
  });
}
