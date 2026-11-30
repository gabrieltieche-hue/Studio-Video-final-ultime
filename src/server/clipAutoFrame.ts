/**
 * Échantillonne la source pour situer le visage qui parle, sans dépendance :
 * ffmpeg sort des frames 160×90 en RGB brut, `skinCentroid` calcule le centre.
 */
import { spawn } from 'node:child_process';
import { skinCentroid, type SkinSample } from '../engine/clipReframe';

const SAMPLE_WIDTH = 160;
const SAMPLE_HEIGHT = 90;

export async function sampleSkinCentroids(
  videoPath: string,
  startSec: number,
  endSec: number,
  fps = 4
): Promise<SkinSample[]> {
  const duration = Math.max(0.5, endSec - startSec);
  const args = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-ss',
    startSec.toFixed(3),
    '-t',
    duration.toFixed(3),
    '-i',
    videoPath,
    '-vf',
    `fps=${fps},scale=${SAMPLE_WIDTH}:${SAMPLE_HEIGHT},setsar=1`,
    '-pix_fmt',
    'rgb24',
    '-f',
    'rawvideo',
    '-',
  ];

  const buffer = await new Promise<Buffer>((resolve, reject) => {
    const child = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks: Buffer[] = [];
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += String(chunk);
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve(Buffer.concat(chunks));
      else reject(new Error(`Analyse du cadrage impossible : ${stderr.slice(-500)}`));
    });
  });

  const frameSize = SAMPLE_WIDTH * SAMPLE_HEIGHT * 3;
  const samples: SkinSample[] = [];
  const frameCount = Math.floor(buffer.length / frameSize);
  for (let index = 0; index < frameCount; index += 1) {
    const frame = buffer.subarray(index * frameSize, (index + 1) * frameSize);
    const { cx, coverage } = skinCentroid(frame, SAMPLE_WIDTH, SAMPLE_HEIGHT);
    samples.push({
      t: startSec + index / fps,
      cx,
      coverage,
    });
  }
  return samples;
}
