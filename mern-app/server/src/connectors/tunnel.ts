import net from "node:net";
import { Client } from "ssh2";
import type { SshTunnelConfig } from "./base.js";

export interface ActiveTunnel {
  localHost: string;
  localPort: number;
  close(): Promise<void>;
}

export function openSshTunnel(
  ssh: SshTunnelConfig,
  remoteHost: string,
  remotePort: number
): Promise<ActiveTunnel> {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    let server: net.Server | null = null;
    let settled = false;

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      server?.close();
      conn.end();
      reject(err);
    };

    conn.on("ready", () => {
      server = net.createServer((socket) => {
        conn.forwardOut(
          socket.remoteAddress || "127.0.0.1",
          socket.remotePort || 0,
          remoteHost,
          remotePort,
          (err, stream) => {
            if (err) {
              socket.destroy(err);
              return;
            }
            socket.pipe(stream).pipe(socket);
          }
        );
      });

      server.on("error", fail);
      server.listen(0, "127.0.0.1", () => {
        if (settled) return;
        const addr = server!.address();
        if (!addr || typeof addr === "string") {
          fail(new Error("Failed to bind local SSH tunnel port"));
          return;
        }
        settled = true;
        resolve({
          localHost: "127.0.0.1",
          localPort: addr.port,
          close: async () => {
            await new Promise<void>((res) => {
              server?.close(() => res());
            });
            conn.end();
          },
        });
      });
    });

    conn.on("error", fail);

    conn.connect({
      host: ssh.host,
      port: ssh.port ?? 22,
      username: ssh.username,
      ...(ssh.password ? { password: ssh.password } : {}),
      ...(ssh.privateKey ? { privateKey: ssh.privateKey } : {}),
      ...(ssh.passphrase ? { passphrase: ssh.passphrase } : {}),
      readyTimeout: 10000,
    });
  });
}
