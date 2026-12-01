import { Router } from 'express';
import multer from 'multer';
import { requireAuth } from '../middleware/auth.ts';
import {
  ElevenLabsApiError,
  fetchElevenLabsVoices,
  speechToTextElevenLabs,
  textToSpeechElevenLabs,
} from '../integrations/elevenlabs.ts';

const router = Router();

const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024, // 15 MB audio clip limit
    files: 1,
  },
});

function handleVoiceError(
  res: import('express').Response,
  err: unknown,
  stage: string,
  fallbackMessage: string,
) {
  if (err instanceof ElevenLabsApiError) {
    res.status(err.statusCode).json({
      error: err.message,
      stage,
      errorCategory: err.errorCategory,
      retryable: err.retryable,
    });
    return;
  }
  const msg = err instanceof Error ? err.message : fallbackMessage;
  const status = msg.includes('ELEVENLABS_API_KEY') ? 503 : 500;
  res.status(status).json({
    error: msg,
    stage,
    errorCategory: status === 503 ? 'config_error' : 'internal_error',
    retryable: status >= 500,
  });
}

router.get('/voices', requireAuth, async (_req, res) => {
  try {
    const result = await fetchElevenLabsVoices();
    res.json(result);
  } catch (err) {
    handleVoiceError(res, err, 'elevenlabs_voices', 'Unable to fetch voices.');
  }
});

router.post('/stt', requireAuth, audioUpload.single('audio'), async (req, res) => {
  try {
    const file = req.file;
    if (!file || !file.buffer) {
      res.status(400).json({ error: 'Audio recording is required.', stage: 'elevenlabs_stt' });
      return;
    }
    const result = await speechToTextElevenLabs(file.buffer, file.mimetype || 'audio/webm');
    res.json(result);
  } catch (err) {
    handleVoiceError(res, err, 'elevenlabs_stt', 'Speech-to-text failed.');
  }
});

router.post('/tts', requireAuth, async (req, res) => {
  try {
    const body = req.body as { text?: string; voiceId?: string };
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!text) {
      res.status(400).json({ error: 'Text is required for speech generation.', stage: 'elevenlabs_tts' });
      return;
    }
    const audioBuffer = await textToSpeechElevenLabs(text, body.voiceId);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Length', String(audioBuffer.length));
    res.send(audioBuffer);
  } catch (err) {
    handleVoiceError(res, err, 'elevenlabs_tts', 'Text-to-speech failed.');
  }
});

export default router;
