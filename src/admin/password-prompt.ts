import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';

export async function askSecret(question: string): Promise<string> {
  let isMuted = false;
  const output = new Writable({
    write(chunk: Buffer, _encoding, done) {
      if (!isMuted) process.stdout.write(chunk);
      done();
    },
  });
  const reader = createInterface({ input: process.stdin, output, terminal: true });
  try {
    return await new Promise<string>((resolve) => {
      reader.question(question, resolve);
      isMuted = true;
    });
  } finally {
    reader.close();
    process.stdout.write('\n');
  }
}
