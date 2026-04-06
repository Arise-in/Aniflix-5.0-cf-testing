import React, { useState, useRef } from 'react';
import { Send, Mic, ImagePlus } from 'lucide-react';

interface ChatInputProps {
  onSend: (message: string) => void;
  onImageUpload: (file: File) => void;
  disabled?: boolean;
  isLanding?: boolean;
}

const QUICK_CHIPS = [
  { label: '🎯 Top Action', message: 'Show me the best action anime' },
  { label: '😭 Make me cry', message: 'I want something that will make me cry' },
  { label: '🔥 Trending now', message: 'What anime is trending right now?' },
  { label: '📸 Identify scene', message: '' },
];

const ChatInput: React.FC<ChatInputProps> = ({ onSend, onImageUpload, disabled, isLanding }) => {
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [sendAnim, setSendAnim] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleSend = () => {
    if (!input.trim() || disabled) return;
    setSendAnim(true);
    setTimeout(() => setSendAnim(false), 120);
    onSend(input.trim());
    setInput('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
  };

  const handleVoice = () => {
    if (!('webkitSpeechRecognition' in window || 'SpeechRecognition' in window)) return;
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onstart = () => setListening(true);
    recognition.onend = () => setListening(false);
    recognition.onresult = (e: any) => {
      setInput(e.results[0][0].transcript);
    };
    recognition.start();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onImageUpload(file);
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 160) + 'px';
  };

  const handleChipClick = (chip: typeof QUICK_CHIPS[0]) => {
    if (chip.message === '') {
      fileRef.current?.click();
      return;
    }
    onSend(chip.message);
  };

  if (isLanding) {
    return (
      <div className="w-full max-w-[720px] mx-auto px-4 sm:px-0">
        <div className="glass input-card-enter" style={{ borderRadius: '16px', padding: '20px 24px' }}>
          <textarea
            ref={textareaRef}
            value={input}
            onChange={handleTextareaChange}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
            }}
            placeholder="Ask about any anime..."
            className="w-full bg-transparent border-none outline-none text-foreground font-body text-base resize-none"
            style={{ color: 'white', fontSize: '16px', minHeight: '60px' }}
            disabled={disabled}
            rows={2}
          />
          <div className="flex items-center justify-end gap-2 mt-3">
            <button onClick={() => fileRef.current?.click()} className="p-2.5 rounded-xl text-muted-foreground hover:text-foreground transition-colors" title="Scene Search">
              <ImagePlus size={20} />
            </button>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
            <button
              onClick={handleVoice}
              className={`p-2.5 rounded-xl transition-colors ${listening ? 'text-primary mic-pulse' : 'text-muted-foreground hover:text-foreground'}`}
              title="Voice input"
            >
              <Mic size={20} />
            </button>
            <button
              onClick={handleSend}
              disabled={disabled || !input.trim()}
              className={`w-10 h-10 rounded-full bg-primary text-primary-foreground flex items-center justify-center hover:brightness-110 transition-all disabled:opacity-30 ${sendAnim ? 'send-click' : ''}`}
            >
              <Send size={18} />
            </button>
          </div>
        </div>
        <div className="flex flex-wrap justify-center gap-2 mt-4 chips-enter">
          {QUICK_CHIPS.map((chip, i) => (
            <button
              key={i}
              className="suggestion-chip active:chip-click"
              onClick={() => handleChipClick(chip)}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="fixed bottom-0 left-0 right-0 z-50 bottom-input-bar" style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))', padding: '12px 16px' }}>
      <div className="max-w-3xl mx-auto glass flex items-center gap-2" style={{ borderRadius: '16px', padding: '8px 12px' }}>
        <button onClick={() => fileRef.current?.click()} className="p-2.5 rounded-xl text-muted-foreground hover:text-foreground transition-colors" title="Scene Search">
          <ImagePlus size={20} />
        </button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
        <button
          onClick={handleVoice}
          className={`p-2.5 rounded-xl transition-colors ${listening ? 'text-primary mic-pulse' : 'text-muted-foreground hover:text-foreground'}`}
          title="Voice input"
        >
          <Mic size={20} />
        </button>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSend()}
          placeholder="Ask about any anime..."
          className="flex-1 bg-transparent border-none outline-none text-foreground text-sm px-2 font-body"
          style={{ color: 'white' }}
          disabled={disabled}
        />
        <button
          onClick={handleSend}
          disabled={disabled || !input.trim()}
          className={`w-10 h-10 rounded-full bg-primary text-primary-foreground flex items-center justify-center hover:brightness-110 transition-all disabled:opacity-30 ${sendAnim ? 'send-click' : ''}`}
        >
          <Send size={18} />
        </button>
      </div>
    </div>
  );
};

export default ChatInput;
