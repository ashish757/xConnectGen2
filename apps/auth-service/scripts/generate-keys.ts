import * as jose from 'jose';

async function main() {
  const { publicKey, privateKey } = await jose.generateKeyPair('EdDSA', {
    extractable: true,
  });

  const privatePem = await jose.exportPKCS8(privateKey);
  const publicPem = await jose.exportSPKI(publicKey);

  const privateBase64 = Buffer.from(privatePem).toString('base64');
  const publicBase64 = Buffer.from(publicPem).toString('base64');

  console.log(`JWT_PRIVATE_KEY="${privateBase64}"`);
  console.log(`JWT_PUBLIC_KEY="${publicBase64}"`);
}

main().catch((err) => {
  console.error('Failed to generate keys:', err);
  process.exit(1);
});
