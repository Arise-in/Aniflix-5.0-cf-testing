import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';

interface SettingsPanelProps {
  open: boolean;
  onClose: () => void;
  onClearConversation?: () => void;
}

const SettingsPanel: React.FC<SettingsPanelProps> = ({ open, onClose, onClearConversation }) => {
  const [ttsEnabled, setTtsEnabled] = useState(() => localStorage.getItem('aniflix_tts') === 'true');

  useEffect(() => {
    localStorage.setItem('aniflix_tts', String(ttsEnabled));
  }, [ttsEnabled]);

  if (!open) return null;

  return (
    <>
      <div className="fixed inset-0 z-50" style={{ background: 'rgba(0,0,0,0.5)' }} onClick={onClose} />
      <div
        className="fixed right-0 top-0 bottom-0 w-80 z-50 glass glass-border rounded-l-2xl p-6 flex flex-col gap-6"
        style={{ background: 'rgba(10, 0, 20, 0.95)', backdropFilter: 'blur(30px)', animation: 'slideInRight 0.3s ease-out' }}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold text-foreground">Settings</h2>
          <button onClick={onClose} className="p-2 text-muted-foreground hover:text-foreground transition-colors">
            <X size={20} />
          </button>
        </div>

        <div className="flex flex-col gap-5">
          {/* TTS Toggle */}
          <div>
            <label className="block text-sm text-muted-foreground mb-3 font-body">Text-to-Speech</label>
            <button
              onClick={() => setTtsEnabled(!ttsEnabled)}
              className={`relative w-12 h-6 rounded-full transition-colors ${ttsEnabled ? 'bg-primary' : 'bg-secondary'}`}
            >
              <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-foreground transition-transform ${ttsEnabled ? 'left-[26px]' : 'left-0.5'}`} />
            </button>
          </div>

          {/* Clear conversation */}
          {onClearConversation && (
            <div>
              <button
                onClick={() => { onClearConversation(); onClose(); }}
                className="text-sm text-muted-foreground hover:text-foreground font-body transition-colors"
              >
                Clear conversation
              </button>
            </div>
          )}
        </div>

        <p className="mt-auto text-xs text-muted-foreground font-body">
          AI powered by Lovable Cloud. No API key needed.
        </p>
      </div>
    </>
  );
};

export default SettingsPanel;
