const fs = require('node:fs/promises');
const path = require('node:path');

const SERVER_URL = 'http://10.8.8.12:8080/v1/audio/speech';
const INPUT_FILE = path.join(__dirname, 'text.txt');
const REF_AUDIO_FILE = path.join(__dirname, 'andrey1.wav');
const OUTPUT_DIR = path.join(__dirname, 'slices');
const MANIFEST_FILE = path.join(OUTPUT_DIR, 'manifest.json');

const MODEL = 'openbmb/VoxCPM2';
const REF_TEXT =
  'Плавание — это не просто прекрасный способ поддерживать физическую форму, но и удивительный процесс обретения внутренней гармонии.';

function splitIntoSentences(text) {
  const normalized = text.replace(/\s+/g, ' ').trim();
  const matches = normalized.match(/[^.!?…]+(?:[.!?…]+(?:["»”’)]*)|$)/g) || [];

  return matches
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

function makeChunks(sentences, sentencesPerChunk = 1) {
  const chunks = [];

  for (let i = 0; i < sentences.length; i += sentencesPerChunk) {
    chunks.push(sentences.slice(i, i + sentencesPerChunk).join(' '));
  }

  return chunks;
}

async function main() {
  const text = await fs.readFile(INPUT_FILE, 'utf8');
  const sentences = splitIntoSentences(text);
  const chunks = makeChunks(sentences);

  if (chunks.length === 0) {
    throw new Error(`В файле ${path.basename(INPUT_FILE)} нет текста.`);
  }

  const refAudio = await fs.readFile(REF_AUDIO_FILE);
  const refAudioDataUri = `data:audio/wav;base64,${refAudio.toString('base64')}`;

  await fs.mkdir(OUTPUT_DIR, { recursive: true });

  console.log(`Предложений: ${sentences.length}. Фрагментов для синтеза: ${chunks.length}.`);
  const manifest = [];

  for (let i = 0; i < chunks.length; i += 1) {
    const number = String(i + 1).padStart(3, '0');
    const outputFile = path.join(OUTPUT_DIR, `slice-${number}.wav`);

    console.log(`[${i + 1}/${chunks.length}] Синтез: ${chunks[i].slice(0, 80)}${chunks[i].length > 80 ? '…' : ''}`);

    const response = await fetch(SERVER_URL, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sk-empty',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        input: chunks[i],
        voice: 'default',
        response_format: 'wav',
        ref_audio: refAudioDataUri,
        ref_text: REF_TEXT,
      }),
      signal: AbortSignal.timeout(300_000),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Сервер вернул ${response.status}: ${errorText}`);
    }

    const audio = Buffer.from(await response.arrayBuffer());
    await fs.writeFile(outputFile, audio);
    manifest.push({ file: `slice-${number}.wav`, sentence: chunks[i] });
    console.log(`  Сохранено: ${path.relative(__dirname, outputFile)}`);
  }

  await fs.writeFile(MANIFEST_FILE, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(`Манифест: ${path.relative(__dirname, MANIFEST_FILE)}`);

  console.log('Готово.');
}

main().catch((error) => {
  console.error(`Ошибка: ${error.message}`);
  process.exitCode = 1;
});
