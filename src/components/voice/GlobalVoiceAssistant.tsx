import React, { useState } from 'react';
import {
  Mic,
  MicOff,
  Send,
  Volume2,
  Square,
  RotateCcw,
  X,
  MessageSquare,
  Loader2,
  Trash2,
  Check,
  AlertCircle,
} from 'lucide-react';
import { useVoice } from '../../contexts/VoiceContext';
import { useAuth } from '../../contexts/AuthContext';

export function GlobalVoiceAssistant() {
  const { configStatus } = useAuth();
  const {
    isOpen,
    setIsOpen,
    voiceState,
    messages,
    voices,
    selectedVoiceId,
    setSelectedVoiceId,
    error,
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
    replayAudio,
    previewVoice,
    stopPlayback,
    clearConversation,
  } = useVoice();

  const [textInput, setTextInput] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim() || voiceState === 'processing') return;
    const msg = textInput;
    setTextInput('');
    await sendTextMessage(msg);
  };

  const selectedVoiceObj = voices.find((v) => v.voice_id === selectedVoiceId);

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end">
      {isOpen && (
        <div className="mb-3 flex w-[min(400px,calc(100vw-2.5rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
                <Mic className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">LifeTwin Voice</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {voiceState === 'listening'
                    ? 'Listening to microphone...'
                    : voiceState === 'processing'
                      ? 'Analyzing your health records...'
                      : voiceState === 'speaking'
                        ? 'Speaking response...'
                        : 'Gemini + ElevenLabs'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={clearConversation}
                  title="Clear conversation"
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close voice panel"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Voice Selection Bar */}
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2 text-xs">
            {configStatus?.elevenlabsConfigured ? (
              <>
                <select
                  value={selectedVoiceId}
                  onChange={(e) => setSelectedVoiceId(e.target.value)}
                  aria-label="Select voice"
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {voices.length === 0 ? (
                    <option value={selectedVoiceId}>Default ElevenLabs Voice</option>
                  ) : (
                    voices.map((v) => (
                      <option key={v.voice_id} value={v.voice_id}>
                        {v.name} {v.category ? `(${v.category})` : ''}
                      </option>
                    ))
                  )}
                </select>
                {selectedVoiceObj && (
                  <button
                    type="button"
                    onClick={() => void previewVoice(selectedVoiceObj)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Preview
                  </button>
                )}
              </>
            ) : (
              <span className="text-slate-500 dark:text-slate-400">
                Voice playback requires <code className="font-mono">ELEVENLABS_API_KEY</code>. Text chat is active.
              </span>
            )}
          </div>

          {voiceWarning && (
            <div className="border-b border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 px-4 py-1.5 text-[11px] text-amber-800 dark:text-amber-300">
              {voiceWarning}
            </div>
          )}

          {/* Conversation History */}
          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 max-h-72 min-h-[180px] bg-slate-50/50 dark:bg-slate-950/40">
            {messages.length === 0 ? (
              <div className="space-y-2 py-4 text-center">
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Ask about your health records or navigate by voice
                </p>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {[
                    'How was my heart rate recently?',
                    'Open my Digital Twin',
                    'Take me to AI Insights',
                  ].map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => void sendTextMessage(sample)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-300 hover:border-blue-400 hover:text-blue-600 transition-colors"
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-blue-600 text-white'
                        : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{m.content}</p>
                    {m.role === 'assistant' && configStatus?.elevenlabsConfigured && (
                      <div className="mt-2 flex items-center gap-2 border-t border-slate-100 dark:border-slate-800 pt-1.5">
                        <button
                          type="button"
                          onClick={() => void replayAudio(m.content)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-cyan-400 hover:underline"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Replay
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Pending Sensitive Navigation Confirmation */}
          {pendingNavConfirm && (
            <div className="flex items-center justify-between gap-2 border-t border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-2 text-xs text-amber-900 dark:text-amber-200">
              <span>Navigate to {pendingNavConfirm}?</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={confirmNavigation}
                  className="inline-flex items-center gap-1 rounded bg-blue-600 px-2 py-1 text-white font-medium"
                >
                  <Check className="h-3 w-3" /> Confirm
                </button>
                <button
                  type="button"
                  onClick={cancelNavigation}
                  className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Stage-Isolated Error Display */}
          {error && (
            <div className="flex items-start gap-2 border-t border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <div className="flex-1 space-y-1.5">
                {stageError && (
                  <p className="font-mono text-[10px] uppercase tracking-wide text-rose-600 dark:text-rose-400">
                    Stage: {stageError.stage.replace('_', ' ')}
                  </p>
                )}
                <p>{error}</p>
                {lastFailedPrompt && (
                  <button
                    type="button"
                    onClick={() => void retryLastPrompt()}
                    disabled={voiceState === 'processing'}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Retry AI Response
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Active Voice & Text Controls */}
          <div className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              {voiceState === 'listening' ? (
                <button
                  type="button"
                  onClick={stopRecording}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 transition-colors"
                >
                  <MicOff className="h-4 w-4" />
                  Stop Recording
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void startRecording()}
                  disabled={voiceState === 'processing'}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
                >
                  {voiceState === 'processing' ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Processing...
                    </>
                  ) : (
                    <>
                      <Mic className="h-4 w-4" />
                      Speak to LifeTwin
                    </>
                  )}
                </button>
              )}

              {voiceState === 'speaking' && (
                <button
                  type="button"
                  onClick={stopPlayback}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  Stop
                </button>
              )}
            </div>

            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder="Or type a question or command..."
                className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                disabled={!textInput.trim() || voiceState === 'processing'}
                aria-label="Send message"
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-900 dark:bg-cyan-500 text-white dark:text-slate-950 disabled:opacity-40 hover:opacity-90 transition-opacity"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Floating Toggle Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-label="Toggle Global Voice Assistant"
        className="flex h-13 items-center gap-2.5 rounded-full bg-blue-600 px-4 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 hover:bg-blue-700 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
      >
        {voiceState === 'listening' ? (
          <Mic className="h-5 w-5 animate-bounce" />
        ) : voiceState === 'speaking' ? (
          <Volume2 className="h-5 w-5" />
        ) : (
          <MessageSquare className="h-5 w-5" />
        )}
        <span className="hidden sm:inline whitespace-nowrap">
          {isOpen ? 'Hide Assistant' : 'Voice Assistant'}
        </span>
      </button>
    </div>
  );
}
