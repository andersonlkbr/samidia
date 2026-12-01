const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const db = require('../database');

const UPLOAD_DIR = path.join(__dirname, '../../public/uploads/midia');
const THUMB_DIR = path.join(__dirname, '../../public/uploads/thumbs');
const VARIANT_DIR = path.join(__dirname, '../../public/uploads/variants');

const PROFILES = {
  economico: { width: 854, height: 480, profile: 'baseline', level: '3.0', bitrate: '800k', maxrate: '1000k', bufsize: '1600k', audio: '96k' },
  legado: { width: 1280, height: 720, profile: 'baseline', level: '3.1', bitrate: '1800k', maxrate: '2200k', bufsize: '3600k', audio: '128k' },
  padrao: { width: 1920, height: 1080, profile: 'main', level: '4.0', bitrate: '3500k', maxrate: '4500k', bufsize: '7000k', audio: '128k' },
};

let ffmpegAvailable = null;
let ffprobeAvailable = null;
const queue = [];
let processing = false;

function execFileAsync(cmd, args, timeoutMs = 600000) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(Object.assign(err, { stdout, stderr }));
      else resolve({ stdout, stderr });
    });
  });
}

async function detectTools() {
  if (ffmpegAvailable !== null) {
    return { ffmpeg: ffmpegAvailable, ffprobe: ffprobeAvailable };
  }
  try {
    await execFileAsync('ffmpeg', ['-version'], 5000);
    ffmpegAvailable = true;
  } catch {
    ffmpegAvailable = false;
  }
  try {
    await execFileAsync('ffprobe', ['-version'], 5000);
    ffprobeAvailable = true;
  } catch {
    ffprobeAvailable = false;
  }
  return { ffmpeg: ffmpegAvailable, ffprobe: ffprobeAvailable };
}

async function probeMedia(filePath) {
  const tools = await detectTools();
  if (!tools.ffprobe) return null;

  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
      15000
    );
    const data = JSON.parse(stdout);
    const videoStream = (data.streams || []).find((s) => s.codec_type === 'video');
    const audioStream = (data.streams || []).find((s) => s.codec_type === 'audio');
    const duration = data.format?.duration ? Math.round(parseFloat(data.format.duration)) : null;

    return {
      duration,
      width: videoStream?.width || null,
      height: videoStream?.height || null,
      videoCodec: videoStream?.codec_name || null,
      pixFmt: videoStream?.pix_fmt || null,
      audioCodec: audioStream?.codec_name || null,
    };
  } catch (err) {
    console.error('Erro ffprobe:', err.message);
    return null;
  }
}

async function generateThumbnail(inputPath, midiaId, isVideo) {
  const tools = await detectTools();
  if (!tools.ffmpeg) return null;

  fs.mkdirSync(THUMB_DIR, { recursive: true });
  const thumbFile = `${midiaId}.jpg`;
  const thumbPath = path.join(THUMB_DIR, thumbFile);

  const args = isVideo
    ? ['-y', '-ss', '00:00:01', '-i', inputPath, '-vframes', '1', '-vf', 'scale=320:-2', '-q:v', '5', thumbPath]
    : ['-y', '-i', inputPath, '-vf', 'scale=320:-2', '-q:v', '5', thumbPath];

  try {
    await execFileAsync('ffmpeg', args, 30000);
    if (fs.existsSync(thumbPath)) {
      return `/uploads/thumbs/${thumbFile}`;
    }
  } catch (err) {
    // Tenta frame 0 caso vídeo seja muito curto (<1s)
    if (isVideo) {
      try {
        await execFileAsync(
          'ffmpeg',
          ['-y', '-i', inputPath, '-vframes', '1', '-vf', 'scale=320:-2', '-q:v', '5', thumbPath],
          30000
        );
        if (fs.existsSync(thumbPath)) return `/uploads/thumbs/${thumbFile}`;
      } catch (_) {}
    }
  }
  return null;
}

async function transcodeProfile(inputPath, midiaId, profileName) {
  const cfg = PROFILES[profileName];
  if (!cfg) return null;

  fs.mkdirSync(VARIANT_DIR, { recursive: true });
  const outFile = `${midiaId}-${profileName}.mp4`;
  const outPath = path.join(VARIANT_DIR, outFile);

  const scaleFilter = `scale='min(${cfg.width},iw)':'min(${cfg.height},ih)':force_original_aspect_ratio=decrease,pad=ceil(iw/2)*2:ceil(ih/2)*2`;

  const args = [
    '-y',
    '-i', inputPath,
    '-c:v', 'libx264',
    '-profile:v', cfg.profile,
    '-level', cfg.level,
    '-pix_fmt', 'yuv420p',
    '-r', '30',
    '-b:v', cfg.bitrate,
    '-maxrate', cfg.maxrate,
    '-bufsize', cfg.bufsize,
    '-vf', scaleFilter,
    '-c:a', 'aac',
    '-profile:a', 'aac_low',
    '-b:a', cfg.audio,
    '-ac', '2',
    '-movflags', '+faststart',
    '-threads', '1',
    outPath,
  ];

  await execFileAsync('ffmpeg', args, 10 * 60 * 1000);
  if (fs.existsSync(outPath)) {
    return `/uploads/variants/${outFile}`;
  }
  return null;
}

function enqueueMediaJob({ midiaId, localPath, tipo, originalUrl }) {
  const jobId = uuidv4();
  const now = Date.now();

  db.run(
    `INSERT INTO transcode_jobs (id, midia_id, status, perfil, progresso, criado_em, atualizado_em)
     VALUES (?, ?, 'pendente', 'legado', 0, ?, ?)`,
    [jobId, midiaId, now, now],
    () => {}
  );

  queue.push({ jobId, midiaId, localPath, tipo, originalUrl });
  processNext();
  return jobId;
}

async function processNext() {
  if (processing || queue.length === 0) return;
  processing = true;

  const job = queue.shift();
  const { jobId, midiaId, localPath, tipo, originalUrl } = job;

  try {
    const tools = await detectTools();

    if (!tools.ffmpeg || !localPath || !fs.existsSync(localPath)) {
      await db.runAsync(
        `UPDATE transcode_jobs SET status = 'ignorado', erro = ?, atualizado_em = ? WHERE id = ?`,
        [tools.ffmpeg ? 'Arquivo remoto (R2) sem cópia local' : 'FFmpeg não instalado no servidor', Date.now(), jobId]
      );
      await db.runAsync(`UPDATE midias SET status_processamento = 'pronto' WHERE id = ?`, [midiaId]);
      processing = false;
      return processNext();
    }

    await db.runAsync(
      `UPDATE transcode_jobs SET status = 'processando', progresso = 15, atualizado_em = ? WHERE id = ?`,
      [Date.now(), jobId]
    );
    await db.runAsync(`UPDATE midias SET status_processamento = 'processando' WHERE id = ?`, [midiaId]);

    const probe = await probeMedia(localPath);
    const thumbUrl = await generateThumbnail(localPath, midiaId, tipo === 'video');

    const variantes = { original: originalUrl };

    if (tipo === 'video') {
      // Sempre gera perfil legado (720p H.264 Baseline YUV420P AAC-LC faststart) para TV Boxes antigas
      const legadoUrl = await transcodeProfile(localPath, midiaId, 'legado');
      if (legadoUrl) variantes.legado = legadoUrl;

      await db.runAsync(
        `UPDATE transcode_jobs SET progresso = 65, atualizado_em = ? WHERE id = ?`,
        [Date.now(), jobId]
      );

      // Perfil econômico 480p para dispositivos com 1GB RAM / banda restrita
      const ecoUrl = await transcodeProfile(localPath, midiaId, 'economico');
      if (ecoUrl) variantes.economico = ecoUrl;

      // Se o original tiver codec incompatível (HEVC, AV1, VP9) ou pix_fmt diferente de yuv420p, gera também padrão 1080p
      const incompatibleCodec =
        probe &&
        (probe.videoCodec !== 'h264' || (probe.pixFmt && probe.pixFmt !== 'yuv420p'));
      if (incompatibleCodec) {
        const padraoUrl = await transcodeProfile(localPath, midiaId, 'padrao');
        if (padraoUrl) variantes.padrao = padraoUrl;
      } else {
        variantes.padrao = originalUrl;
      }
    }

    await db.runAsync(
      `UPDATE midias
       SET largura = COALESCE(?, largura),
           altura = COALESCE(?, altura),
           codec_video = COALESCE(?, codec_video),
           duracao = CASE WHEN ? IS NOT NULL AND ? > 0 AND tipo = 'video' THEN ? ELSE duracao END,
           thumbnail_url = COALESCE(?, thumbnail_url),
           variantes_json = ?,
           status_processamento = 'pronto'
       WHERE id = ?`,
      [
        probe?.width || null,
        probe?.height || null,
        probe?.videoCodec || null,
        probe?.duration || null,
        probe?.duration || 0,
        probe?.duration || null,
        thumbUrl,
        JSON.stringify(variantes),
        midiaId,
      ]
    );

    await db.runAsync(
      `UPDATE transcode_jobs SET status = 'concluido', progresso = 100, atualizado_em = ? WHERE id = ?`,
      [Date.now(), jobId]
    );
  } catch (err) {
    console.error('Erro fila FFmpeg:', err.message);
    await db.runAsync(
      `UPDATE transcode_jobs SET status = 'erro', erro = ?, atualizado_em = ? WHERE id = ?`,
      [String(err.message).slice(0, 400), Date.now(), jobId]
    );
    // Mantém mídia reproduzível com arquivo original mesmo se conversão falhar
    await db.runAsync(`UPDATE midias SET status_processamento = 'pronto' WHERE id = ?`, [midiaId]);
  } finally {
    processing = false;
    setImmediate(processNext);
  }
}

async function getQueueStatus() {
  const tools = await detectTools();
  const recentJobs = await db.allAsync('SELECT * FROM transcode_jobs ORDER BY criado_em DESC LIMIT 15');
  return {
    ffmpeg_disponivel: tools.ffmpeg,
    ffprobe_disponivel: tools.ffprobe,
    em_fila: queue.length,
    processando: processing,
    perfis: Object.keys(PROFILES),
    jobs_recentes: recentJobs,
  };
}

module.exports = {
  detectTools,
  enqueueMediaJob,
  getQueueStatus,
  PROFILES,
  UPLOAD_DIR,
  THUMB_DIR,
  VARIANT_DIR,
};
