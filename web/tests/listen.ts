/** Listeners on this computer. They note whatever reaches them, and that is how a test knows that a message got out. */
import { createSocket, type Socket } from "node:dgram";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

const HERE = "127.0.0.1";

export interface Listener {
  /** The same number for TCP and UDP. */
  port: number;
  /** One line for each connection, request and packet. */
  heard: string[];
  close(): void;
}

const ready = (server: Server | Socket) =>
  new Promise<void>((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });

/** Bind a server to a port that is free for UDP too. The computer gives out the two kinds without a look at the other. */
async function bindBoth(server: Server): Promise<{ port: number; packets: Socket }> {
  for (let tries = 1; ; tries += 1) {
    server.listen(0, HERE);
    await ready(server);
    const { port } = server.address() as AddressInfo;
    const packets = createSocket("udp4");
    packets.bind(port, HERE);
    try {
      await ready(packets);
      return { port, packets };
    } catch (error) {
      packets.close();
      await new Promise((resolve) => server.close(resolve));
      if (tries === 10) throw error;
    }
  }
}

/** Listens for TCP and UDP. A connection counts even if nothing is asked, because the address alone can carry a word. */
export async function listen(): Promise<Listener> {
  const heard: string[] = [];
  const server = createServer((request, response) => {
    heard.push(`${request.method} ${request.url}`);
    // Allowed for everybody, so that only the page itself can be what stops a request.
    response.setHeader("access-control-allow-origin", "*");
    response.setHeader("content-type", "text/javascript");
    response.end();
  });
  server.on("connection", () => heard.push("a connection"));
  server.on("upgrade", (request, socket) => {
    heard.push(`${request.method} ${request.url}, to be kept open`);
    socket.destroy();
  });
  // The start of an encrypted connection is no request that this server understands.
  server.on("clientError", (_error, socket) => socket.destroy());
  const { port, packets } = await bindBoth(server);
  packets.on("message", (data) => heard.push(`a packet of ${data.length} bytes`));

  return {
    port,
    heard,
    close() {
      server.close();
      server.closeAllConnections();
      packets.close();
    },
  };
}

const HEADER_BYTES = 12;
const NO_SUCH_NAME = 3;
const ASK_ANOTHER = 2;
/** Every name that a test asks for ends like this, and nobody can own it. */
export const ZONE = "leak.example";

/** The name in a question to a name server, and where the question ends. */
function nameIn(packet: Buffer): { name: string; end: number } {
  const labels: string[] = [];
  let at = HEADER_BYTES;
  for (let size = packet[at] ?? 0; size > 0; size = packet[at] ?? 0) {
    labels.push(packet.toString("latin1", at + 1, at + 1 + size));
    at += size + 1;
  }
  return { name: labels.join(".").toLowerCase(), end: at + 5 };
}

/**
 * A name server that notes every name it is asked for. Looking up a name is a way out as well: the name can hold a
 * message. It needs a computer that asks 127.0.0.1 for names, and that is only set up in CI. For all other names it
 * sends the asker on to the next server.
 */
export async function listenForNames(): Promise<Pick<Listener, "heard" | "close">> {
  const heard: string[] = [];
  const server = createSocket("udp4");
  server.on("message", (packet, from) => {
    const { name, end } = nameIn(packet);
    const isOurs = name.includes(ZONE);
    if (isOurs) heard.push(name);
    const answer = Buffer.concat([packet.subarray(0, end)]);
    answer.writeUInt16BE(0x8180 | (isOurs ? NO_SUCH_NAME : ASK_ANOTHER), 2);
    answer.writeUInt16BE(1, 4);
    answer.fill(0, 6, HEADER_BYTES);
    server.send(answer, from.port, from.address);
  });
  server.bind(53, HERE);
  await ready(server);
  return { heard, close: () => server.close() };
}
