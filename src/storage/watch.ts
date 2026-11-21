import { boardModifiedAt } from './boards.ts';

const POLL_MS = 1000;
const CHANNEL = 'quadro';

interface WriteMessage {
  board: string;
}

export function announceWrite(board: string): void {
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage({ board } satisfies WriteMessage);
  channel.close();
}

export function watchBoard(root: FileSystemDirectoryHandle, board: string, onChange: () => void): () => void {
  let lastSeen: number | null = null;

  const poll = async (): Promise<void> => {
    const modified = await boardModifiedAt(root, board).catch(() => null);

    if (lastSeen !== null && modified !== null && modified !== lastSeen) onChange();
    lastSeen = modified;
  };

  void poll();
  const timer = setInterval(poll, POLL_MS);

  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = (event: MessageEvent<WriteMessage>) => {
    if (event.data.board === board) onChange();
  };

  return () => {
    clearInterval(timer);
    channel.close();
  };
}
