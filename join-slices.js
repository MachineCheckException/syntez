const fs = require('node:fs/promises');
const path = require('node:path');

const SLICES_DIR = path.join(__dirname, 'slices');
const OUTPUT_FILE = path.join(__dirname, 'result.wav');

function readWav(buffer, filename) {
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error(`${filename} не является WAV-файлом.`);
  }

  let offset = 12;
  let format;
  let audioData;

  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString('ascii', offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const chunkStart = offset + 8;
    const chunkEnd = chunkStart + chunkSize;

    if (chunkEnd > buffer.length) {
      throw new Error(`${filename} повреждён.`);
    }

    if (chunkId === 'fmt ') {
      format = buffer.subarray(chunkStart, chunkEnd);
    } else if (chunkId === 'data') {
      audioData = buffer.subarray(chunkStart, chunkEnd);
    }

    // WAV chunks выравниваются по 2 байта.
    offset = chunkEnd + (chunkSize % 2);
  }

  if (!format || !audioData) {
    throw new Error(`${filename} не содержит fmt или data chunk.`);
  }

  return { format, audioData };
}

function createWav(format, audioData) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + audioData.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  format.copy(header, 20, 0, Math.min(format.length, 16));
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(audioData.length, 40);
  return Buffer.concat([header, audioData]);
}

async function main() {
  const files = (await fs.readdir(SLICES_DIR))
    .filter((file) => /^slice-\d+\.wav$/i.test(file))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  if (files.length === 0) {
    throw new Error('В папке slices нет файлов slice-*.wav.');
  }

  const wavs = [];
  for (const file of files) {
    wavs.push(readWav(await fs.readFile(path.join(SLICES_DIR, file)), file));
  }

  const firstFormat = wavs[0].format;
  for (const wav of wavs.slice(1)) {
    if (!wav.format.equals(firstFormat)) {
      throw new Error('WAV-файлы имеют разные параметры аудио и не могут быть объединены.');
    }
  }

  const audioData = Buffer.concat(wavs.map((wav) => wav.audioData));
  await fs.writeFile(OUTPUT_FILE, createWav(firstFormat, audioData));
  console.log(`Объединено файлов: ${files.length}`);
  console.log(`Результат: ${path.relative(__dirname, OUTPUT_FILE)}`);
}

main().catch((error) => {
  console.error(`Ошибка: ${error.message}`);
  process.exitCode = 1;
});
