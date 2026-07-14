const fs = require('node:fs/promises');
const path = require('node:path');
const readline = require('node:readline/promises');
const { stdin, stdout } = require('node:process');

const SERVER_URL = 'http://10.8.8.12:8080/v1/audio/speech';
const SLICES_DIR = path.join(__dirname, 'slices');
const MANIFEST_FILE = path.join(SLICES_DIR, 'manifest.json');
const DEFAULT_REF_AUDIO = path.join(__dirname, 'andrey1.wav');
const REF_TEXT =
  'Плавание — это не просто прекрасный способ поддерживать физическую форму, но и удивительный процесс обретения внутренней гармонии.';

async function ask(question) {
  const rl = readline.createInterface({ input: stdin, output: stdout });
  const answer = await rl.question(question);
  rl.close();
  return answer.trim();
}

async function main() {
  const manifest = JSON.parse(await fs.readFile(MANIFEST_FILE, 'utf8'));
  const sliceNumber = await ask(
    `Номер слайса (1-${manifest.length}): `,
  );
  const index = Number(sliceNumber) - 1;

  if (!Number.isInteger(index) || !manifest[index]) {
    throw new Error('Некорректный номер слайса.');
  }

  const refAudioInput = await ask(
    `Файл референсного голоса [${path.basename(DEFAULT_REF_AUDIO)}]: `,
  );
  const refAudioFile = path.resolve(__dirname, refAudioInput || path.basename(DEFAULT_REF_AUDIO));
  const refAudio = await fs.readFile(refAudioFile);
  const item = manifest[index];

  console.log(`Перегенерация ${item.file}: ${item.sentence}`);
  const response = await fetch(SERVER_URL, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer sk-empty',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'openbmb/VoxCPM2',
      input: item.sentence,
      voice: 'default',
      response_format: 'wav',
      ref_audio: `data:audio/wav;base64,${refAudio.toString('base64')}`,
      ref_text: REF_TEXT,
    }),
    signal: AbortSignal.timeout(300_000),
  });

  if (!response.ok) {
    throw new Error(`Сервер вернул ${response.status}: ${await response.text()}`);
  }

  await fs.writeFile(path.join(SLICES_DIR, item.file), Buffer.from(await response.arrayBuffer()));
  console.log(`Готово: ${path.join('slices', item.file)}`);
}

main().catch((error) => {
  console.error(`Ошибка: ${error.message}`);
  process.exitCode = 1;
});
