import { generateKeyPairSync } from 'node:crypto';
import { appendFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

async function main(): Promise<void> {
  const envPath = resolve(process.cwd(), process.argv[2] ?? '.env');
  const existing = await readFile(envPath, 'utf8').catch(() => '');
  if (/^TOKEN_PRIVATE_KEY=/m.test(existing)) {
    throw new Error(
      `${envPath} đã có TOKEN_PRIVATE_KEY. Xóa dòng đó trước nếu thật sự muốn đổi khóa.`,
    );
  }

  const { privateKey, publicKey } = generateKeyPairSync('ed25519', {
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  const privateKeyBase64 = Buffer.from(privateKey).toString('base64');
  const publicKeyBase64 = Buffer.from(publicKey).toString('base64');

  const separator = existing === '' || existing.endsWith('\n') ? '' : '\n';
  await appendFile(
    envPath,
    `${separator}TOKEN_PRIVATE_KEY=${privateKeyBase64}\nLICENSE_PUBLIC_KEY=${publicKeyBase64}\n`,
  );

  console.log(`Đã ghi khóa vào ${envPath}.`);
  console.log('Public key (đưa vào MAIN_VITE_LICENSE_PUBLIC_KEY của app):');
  console.log(publicKeyBase64);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
