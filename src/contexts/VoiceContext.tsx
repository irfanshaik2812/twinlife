import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api, ApiRequestError } from '../services/api';
import { useAuth } from './AuthContext';
import { useHealthData } from './HealthDataContext';
import type { ChatMessage } from '../types/health';

export interface VoiceOption {
  voice_id: string;
  name: string;
  category?: string;
  preview_url?: string;
}

export type VoiceState = 'idle' | 'listening' | 'processing' | 'speaking';

export interface VoiceStageError {
  stage: 'microphone' | 'elevenlabs_stt' | 'gemini' | 'elevenlabs_tts';
  message: string;
  retryable?: boolean;
}

interface VoiceContextValue {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  voiceState: VoiceState;
  messages: ChatMessage[];
  voices: VoiceOption[];
  selectedVoiceId: string;
  setSelectedVoiceId: (id: string) => void;
  error: string | null;
  voiceWarning: string | null;
  stageError: VoiceStageError | null;
  lastFailedPrompt: string | null;
  retryLastPrompt: () => Promise<void>;
  pendingNavConfirm: string | null;
  confirmNavigation: () => void;
  cancelNavigation: () => void;
  startRecording: () => Promise<void>;
  stopRecording: () => void;
  sendTextMessage: (text: string, opts?: { skipAppendUserMsg?: boolean }) => Promise<void>;
  replayAudio: (text: string) => Promise<void>;
  previewVoice: (voice: VoiceOption) => Promise<void>;
  stopPlayback: () => void;
  clearConversation: () => void;
  loadVoices: () => Promise<void>;
}

const VoiceContext = createContext<VoiceContextValue | null>(null);

const ROUTE_LABELS: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/assistant': 'AI Assistant',
  '/digital-twin': 'Interactive 3D Digital Twin',
  '/time-travel': 'Time Travel Digital Twin',
  '/experiments': 'Personal Experiment Lab',
  '/insights': 'AI Insights',
  '/devices': 'Device Connection',
  '/profile': 'Profile',
  '/settings': 'Settings',
  '/notifications': 'Notifications',
};

export function VoiceProvider({ children }: { children: React.ReactNode }) {
  const { user, configStatus } = useAuth();
  const { summaries, records, experiments } = useHealthData();
  const location = useLocation();
  const navigate = useNavigate();

  const [isOpen, setIsOpen] = useState(false);
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [selectedVoiceId, setSelectedVoiceId] = useState('21m00Tcm4TlvDq8ikWAM');
  const [voiceWarning, setVoiceWarning] = useState<string | null>(null);
  const [stageError, setStageError] = useState<VoiceStageError | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [pendingNavConfirm, setPendingNavConfirm] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);
  const currentAudioUrlRef = useRef<string | null>(null);
  const voicesLoadedForUserRef = useRef<string | null>(null);
  const selectedVoiceIdRef = useRef(selectedVoiceId);
  selectedVoiceIdRef.current = selectedVoiceId;

  const stopPlayback = useCallback(() => {
    if (currentAudioRef.current) {
      currentAudioRef.current.pause();
      currentAudioRef.current.currentTime = 0;
      currentAudioRef.current = null;
    }
    if (currentAudioUrlRef.current) {
      URL.revokeObjectURL(currentAudioUrlRef.current);
      currentAudioUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setVoiceState((prev) => (prev === 'speaking' ? 'idle' : prev));
  }, []);

  const loadVoices = useCallback(async () => {
    if (!user || !configStatus?.elevenlabsConfigured) return;
    try {
      const res = await api.getVoices();
      setVoices(res.voices);
      setVoiceWarning(res.warning ?? null);
      if (res.voices.length > 0 && !res.voices.some((v) => v.voice_id === selectedVoiceIdRef.current)) {
        setSelectedVoiceId(res.voices[0].voice_id);
      }
    } catch {
      // ElevenLabs voice list unavailable; keep text fallback working
    }
  }, [user, configStatus?.elevenlabsConfigured]);

  useEffect(() => {
    if (!user) {
      voicesLoadedForUserRef.current = null;
      setVoices([]);
      setVoiceWarning(null);
      return;
    }
    if (isOpen && configStatus?.elevenlabsConfigured && voicesLoadedForUserRef.current !== user.id) {
      voicesLoadedForUserRef.current = user.id;
      void loadVoices();
    }
  }, [user, isOpen, configStatus?.elevenlabsConfigured, loadVoices]);

  const speakWithBrowserFallback = useCallback((text: string): boolean => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return false;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text.slice(0, 1500));
      utterance.onend = () => setVoiceState('idle');
      utterance.onerror = () => setVoiceState('idle');
      setVoiceState('speaking');
      window.speechSynthesis.speak(utterance);
      return true;
    } catch {
      return false;
    }
  }, []);

  const speakText = useCallback(
    async (text: string) => {
      if (!configStatus?.elevenlabsConfigured) return;
      stopPlayback();
      setVoiceState('speaking');
      try {
        const blob = await api.textToSpeechBlob(text, selectedVoiceId);
        const url = URL.createObjectURL(blob);
        currentAudioUrlRef.current = url;
        const audio = new Audio(url);
        currentAudioRef.current = audio;
        audio.onended = () => {
          setVoiceState('idle');
        };
        audio.onerror = () => {
          setVoiceState('idle');
        };
        await audio.play();
      } catch (err) {
        const usedBrowserSpeech = speakWithBrowserFallback(text);
        if (!usedBrowserSpeech) {
          setVoiceState('idle');
        }
        const msg =
          err instanceof Error
            ? err.message
            : 'Voice playback unavailable right now; text reply is shown above.';
        if (usedBrowserSpeech) {
          setVoiceWarning('Using browser speech fallback because ElevenLabs TTS is currently unavailable.');
        } else {
          setStageError({
            stage: 'elevenlabs_tts',
            message: `ElevenLabs TTS: ${msg} (Your text response above is preserved.)`,
            retryable: err instanceof ApiRequestError ? err.retryable : true,
          });
        }
      }
    },
    [configStatus?.elevenlabsConfigured, selectedVoiceId, speakWithBrowserFallback, stopPlayback],
  );

  const sendTextMessage = useCallback(
    async (rawText: string, opts?: { skipAppendUserMsg?: boolean }) => {
      const trimmed = rawText.trim();
      if (!trimmed) return;
      setStageError(null);
      setLastFailedPrompt(null);

      const pageContext = ROUTE_LABELS[location.pathname] || location.pathname;
      if (!opts?.skipAppendUserMsg) {
        const userMsg: ChatMessage = {
          id: `${Date.now()}-u`,
          role: 'user',
          content: trimmed,
          timestamp: new Date().toISOString(),
          pageContext,
        };
        setMessages((prev) => [...prev, userMsg]);
      }
      setVoiceState('processing');

      try {
        const historyPayload = messages
          .slice(-8)
          .map((m) => ({ role: m.role, content: m.content }));

        const res = await api.aiChat({
          message: trimmed,
          history: historyPayload,
          pageContext,
          localHealthContext: {
            summaries,
            recentRecords: records.slice(0, 1500),
            experiments: experiments.slice(0, 10),
          },
        });

        const assistantMsg: ChatMessage = {
          id: `${Date.now()}-a`,
          role: 'assistant',
          content: res.reply,
          timestamp: new Date().toISOString(),
          pageContext,
          navigationTarget: res.navigationTarget,
          supportingData: res.supportingData,
        };
        setMessages((prev) => [...prev, assistantMsg]);

        if (res.navigationTarget) {
          if (res.requiresConfirmation) {
            setPendingNavConfirm(res.navigationTarget);
          } else {
            navigate(res.navigationTarget);
          }
        }

        // ElevenLabs TTS runs independently after Gemini responds; TTS failure never removes the text reply
        if (configStatus?.elevenlabsConfigured) {
          await speakText(res.reply);
        } else {
          setVoiceState('idle');
        }
      } catch (err) {
        setVoiceState('idle');
        setLastFailedPrompt(trimmed);
        const isApiErr = err instanceof ApiRequestError;
        const is503 = isApiErr && (err.status === 503 || err.status === 429);
        const rawMsg = err instanceof Error ? err.message : 'Assistant request failed.';
        setStageError({
          stage: 'gemini',
          message: is503
            ? `${rawMsg} Your question is preserved above — tap Retry without speaking again.`
            : `Gemini AI: ${rawMsg}`,
          retryable: isApiErr ? err.retryable : true,
        });
      }
    },
    [
      configStatus?.elevenlabsConfigured,
      experiments,
      location.pathname,
      messages,
      navigate,
      records,
      speakText,
      summaries,
    ],
  );

  const retryLastPrompt = useCallback(async () => {
    if (!lastFailedPrompt || voiceState === 'processing') return;
    await sendTextMessage(lastFailedPrompt, { skipAppendUserMsg: true });
  }, [lastFailedPrompt, sendTextMessage, voiceState]);

  const startRecording = async () => {
    setStageError(null);
    stopPlayback();

    if (!configStatus?.elevenlabsConfigured) {
      setStageError({
        stage: 'elevenlabs_stt',
        message: 'ElevenLabs voice requires ELEVENLABS_API_KEY in backend secrets. Text mode remains active.',
        retryable: false,
      });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const audioBlob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (audioBlob.size < 200) {
          setVoiceState('idle');
          return;
        }
        setVoiceState('processing');
        try {
          const stt = await api.speechToText(audioBlob);
          if (!stt.text) {
            setVoiceState('idle');
            setStageError({
              stage: 'elevenlabs_stt',
              message: 'No speech detected in recording. Please try speaking again.',
              retryable: true,
            });
            return;
          }
          // STT succeeded: sendTextMessage preserves the recognized user text even if Gemini returns 503
          await sendTextMessage(stt.text);
        } catch (err) {
          setVoiceState('idle');
          setStageError({
            stage: 'elevenlabs_stt',
            message:
              err instanceof Error
                ? `ElevenLabs STT: ${err.message}`
                : 'ElevenLabs speech recognition failed.',
            retryable: err instanceof ApiRequestError ? err.retryable : true,
          });
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setVoiceState('listening');
    } catch {
      setVoiceState('idle');
      setStageError({
        stage: 'microphone',
        message: 'Microphone permission denied or unavailable.',
        retryable: false,
      });
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const previewVoice = async (voice: VoiceOption) => {
    stopPlayback();
    setStageError(null);
    if (voice.preview_url) {
      setVoiceState('speaking');
      const audio = new Audio(voice.preview_url);
      currentAudioRef.current = audio;
      audio.onended = () => setVoiceState('idle');
      audio.onerror = () => setVoiceState('idle');
      await audio.play();
      return;
    }
    await speakText(`Hello, I am ${voice.name}, your LifeTwin AI voice assistant.`);
  };

  const confirmNavigation = () => {
    if (pendingNavConfirm) {
      navigate(pendingNavConfirm);
      setPendingNavConfirm(null);
    }
  };

  const cancelNavigation = () => setPendingNavConfirm(null);
  const clearConversation = () => {
    stopPlayback();
    setMessages([]);
    setStageError(null);
    setLastFailedPrompt(null);
  };

  useEffect(() => {
    return () => {
      stopPlayback();
    };
  }, [stopPlayback]);

  return (
    <VoiceContext.Provider
      value={{
        isOpen,
        setIsOpen,
        voiceState,
        messages,
        voices,
        selectedVoiceId,
        setSelectedVoiceId,
        error: stageError?.message ?? null,
        voiceWarning,
        stageError,
        lastFailedPrompt,
        retryLastPrompt,
        pendingNavConfirm,
        confirmNavigation,
        cancelNavigation,
        startRecording,
        stopRecording,
        sendTextMessage,
        replayAudio: speakText,
        previewVoice,
        stopPlayback,
        clearConversation,
        loadVoices,
      }}
    >
      {children}
    </VoiceContext.Provider>
  );
}

export function useVoice() {
  const ctx = useContext(VoiceContext);
  if (!ctx) throw new Error('useVoice must be used inside VoiceProvider');
  return ctx;
}
