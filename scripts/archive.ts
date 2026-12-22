import { gunzipSync } from "node:zlib";

/** The path in an extended header, which holds lines such as "30 path=long/name.txt". */
function extendedPath(data: Buffer): string | undefined {
  for (let at = 0; at < data.length; ) {
    const space = data.indexOf(" ", at);
    const length = Number(data.toString("utf8", at, space));
    if (!(length > 0)) return undefined;
    const line = data.toString("utf8", space + 1, at + length - 1);
    if (line.startsWith("path=")) return line.slice("path=".length);
    at += length;
  }
  return undefined;
}

/**
 * The files of a .tar.gz, without the folder they all sit in. They are read in memory and never written
 * out, so that nothing on this machine can start the code of a project that we only compare with.
 */
export function filesInArchive(archive: Buffer): { path: string; data: Buffer }[] {
  const tar = gunzipSync(archive);
  const files: { path: string; data: Buffer }[] = [];
  let longPath: string | undefined;
  for (let at = 0; at + 512 <= tar.length; ) {
    const field = (from: number, length: number) =>
      tar.toString("utf8", at + from, at + from + length).replace(/\0.*$/s, "");
    if (field(0, 100) === "") break;
    const size = Number.parseInt(field(124, 12), 8) || 0;
    const type = field(156, 1);
    // The older format keeps the start of a long path in a field of its own.
    const start = field(257, 5) === "ustar" && field(257, 8) !== "ustar  " ? field(345, 155) : "";
    const shortPath = start === "" ? field(0, 100) : `${start}/${field(0, 100)}`;
    const data = tar.subarray(at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
    if (type === "x") longPath = extendedPath(data) ?? longPath;
    else if (type === "L") longPath = data.toString("utf8").replace(/\0.*$/s, "");
    else if (type !== "g") {
      const path = longPath ?? shortPath;
      longPath = undefined;
      if (type === "0" || type === "") {
        files.push({ path: path.replace(/^(?:\.\/)?[^/]*\//, ""), data });
      }
    }
  }
  return files;
}
