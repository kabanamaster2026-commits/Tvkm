declare module 'torrent-stream' {
  import type { EventEmitter } from 'node:events';

  export interface TorrentStreamFile {
    name: string;
    path: string;
    length: number;
    select: () => void;
    deselect: () => void;
    createReadStream: (opts?: { start?: number; end?: number }) => NodeJS.ReadableStream & {
      destroy: () => void;
    };
  }

  export interface TorrentStreamEngine extends EventEmitter {
    files: TorrentStreamFile[];
    swarm?: {
      wires?: unknown[];
      downloadSpeed?: () => number;
      downloaded?: number;
    };
    torrent?: {
      length?: number;
    };
    destroy: (cb?: () => void) => void;
  }

  export default function torrentStream(
    magnetOrBuffer: string | Buffer,
    opts?: {
      tmp?: string;
      path?: string;
      connections?: number;
      uploads?: number;
      verify?: boolean;
      dht?: boolean;
      tracker?: boolean;
      trackers?: string[];
    }
  ): TorrentStreamEngine;
}
