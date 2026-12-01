/**
 * RETAILQ - AI Assistant Chat Widget
 * Floating button (bottom-right, every authenticated page) that opens
 * a slide-over chat drawer. Powered by the LangChain + FAISS +
 * Sentence Transformers assistant in ai-service (see
 * ai-service/app/assistant/), reached via backend/src/modules/ai-assistant.
 */
import { useEffect, useRef, useState } from 'react';
import {
  Drawer,
  IconButton,
  TextField,
  Chip,
  Tooltip,
  CircularProgress,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import SendIcon from '@mui/icons-material/Send';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import DeleteSweepIcon from '@mui/icons-material/DeleteSweep';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import CheckIcon from '@mui/icons-material/Check';
import useAuth from '../../hooks/useAuth';
import { useChatAssistant } from '../../context/ChatAssistantContext.jsx';

export const QUICK_QUESTIONS = [
  "Today's Sales",
  'Weekly Revenue',
  'Low Stock Products',
  'Sales Forecast',
  'Recent Sales Anomalies',
  'Customer Segments',
  'Model Accuracy & Status',
  'Business Insights',
];

export const CASHIER_QUICK_QUESTIONS = [
  "Today's Sales",
  'Weekly Revenue',
  'Low Stock Products',
  'Best-Selling Products',
  'Inventory Status',
];

export function getQuickQuestionsForRole(role) {
  return role === 'CASHIER' ? CASHIER_QUICK_QUESTIONS : QUICK_QUESTIONS;
}

function formatInlineMarkdown(text) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={idx} className="px-1 py-0.5 rounded bg-black/10 dark:bg-white/10 font-mono text-[12px]">
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

function FormattedMessage({ text }) {
  const lines = String(text || '').split('\n');
  return (
    <div className="space-y-1.5 text-sm leading-relaxed">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        if (trimmed.startsWith('### ') || trimmed.startsWith('## ')) {
          return (
            <p key={i} className="font-semibold text-sm pt-1">
              {formatInlineMarkdown(trimmed.replace(/^#{2,3}\s+/, ''))}
            </p>
          );
        }
        if (/^[-*•]\s+/.test(trimmed)) {
          return (
            <div key={i} className="flex items-start gap-1.5 pl-1">
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-current opacity-60 shrink-0" />
              <span>{formatInlineMarkdown(trimmed.replace(/^[-*•]\s+/, ''))}</span>
            </div>
          );
        }
        return <p key={i}>{formatInlineMarkdown(trimmed)}</p>;
      })}
    </div>
  );
}

function formatTime(value) {
  if (!value) return '';
  return new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function MessageBubble({ message }) {
  const isUser = message.role === 'user';
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (!navigator?.clipboard) return;
    navigator.clipboard.writeText(message.text || '').then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }).catch(() => {});
  };

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'} mb-3`}>
      <div className={`flex items-end gap-2 max-w-[85%] ${isUser ? 'flex-row-reverse' : ''}`}>
        {!isUser && (
          <div className="w-7 h-7 rounded-full bg-primary-100 dark:bg-primary-500/20 flex items-center justify-center shrink-0">
            <SmartToyIcon fontSize="small" className="!text-primary-600 dark:!text-primary-400" />
          </div>
        )}
        <div>
          <div
            className={`px-3.5 py-2.5 rounded-2xl ${
              isUser
                ? 'bg-primary-600 text-white rounded-br-sm text-sm whitespace-pre-wrap'
                : message.isError
                ? 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300 rounded-bl-sm text-sm whitespace-pre-wrap'
                : 'bg-gray-100 text-gray-800 dark:bg-slate-700 dark:text-slate-100 rounded-bl-sm'
            }`}
          >
            {isUser || message.isError ? message.text : <FormattedMessage text={message.text} />}
          </div>
          <div className="flex items-center gap-2 mt-1 px-1">
            <span className="text-[10px] text-gray-400 dark:text-slate-500">{formatTime(message.createdAt)}</span>
            {!isUser && !message.isError && (
              <Tooltip title={copied ? 'Copied' : 'Copy answer'}>
                <IconButton size="small" onClick={handleCopy} className="!p-0.5 !text-gray-400 hover:!text-primary-600">
                  {copied ? <CheckIcon sx={{ fontSize: 12 }} /> : <ContentCopyIcon sx={{ fontSize: 12 }} />}
                </IconButton>
              </Tooltip>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ChatWidget() {
  const { user } = useAuth();
  const { open, messages, sending, closeChat, sendMessage, askQuickQuestion, clearChat } =
    useChatAssistant();
  const quickQuestions = getQuickQuestionsForRole(user?.role);
  const [input, setInput] = useState('');
  const scrollRef = useRef(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open, sending]);

  const handleSend = (e) => {
    e?.preventDefault();
    if (!input.trim() || sending) return;
    sendMessage(input);
    setInput('');
  };

  return (
      <Drawer anchor="right" open={open} onClose={closeChat}>
        <div className="w-[380px] max-w-[90vw] h-full flex flex-col bg-white dark:bg-slate-800">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-slate-700 bg-primary-600 text-white">
            <div className="flex items-center gap-2">
              <SmartToyIcon />
              <div>
                <p className="font-semibold text-sm leading-tight">RETAILQ AI Assistant</p>
                <p className="text-[11px] text-primary-100 leading-tight">
                  {user?.role === 'CASHIER'
                    ? 'Ask about sales, stock & top sellers'
                    : 'Ask about sales, stock, customers & more'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Tooltip title="Clear conversation">
                <IconButton size="small" onClick={clearChat} className="!text-white">
                  <DeleteSweepIcon fontSize="small" />
                </IconButton>
              </Tooltip>
              <IconButton size="small" onClick={closeChat} className="!text-white">
                <CloseIcon fontSize="small" />
              </IconButton>
            </div>
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4">
            {messages.length === 0 && !sending && (
              <div className="text-center mt-6">
                <SmartToyIcon className="!text-5xl !text-gray-200 dark:!text-slate-600 mb-2" />
                <p className="text-sm text-gray-500 dark:text-slate-400 mb-4">
                  Hi! I can answer questions using your live RETAILQ data. Try one of these:
                </p>
                <div className="flex flex-wrap gap-2 justify-center">
                  {quickQuestions.map((q) => (
                    <Chip key={q} label={q} size="small" onClick={() => askQuickQuestion(q)} clickable />
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => (
              <MessageBubble key={m.id} message={m} />
            ))}

            {sending && (
              <div className="flex items-center gap-2 text-gray-400 dark:text-slate-500 text-sm ml-9">
                <CircularProgress size={14} />
                Thinking…
              </div>
            )}
          </div>

          {/* Quick suggestions (once a conversation exists) */}
          {messages.length > 0 && (
            <div className="px-3 pb-2 flex flex-wrap gap-1.5">
              {quickQuestions.slice(0, 4).map((q) => (
                <Chip
                  key={q}
                  label={q}
                  size="small"
                  variant="outlined"
                  onClick={() => askQuickQuestion(q)}
                  disabled={sending}
                />
              ))}
            </div>
          )}

          {/* Input */}
          <form onSubmit={handleSend} className="border-t border-gray-200 dark:border-slate-700 p-3 flex items-center gap-2">
            <TextField
              fullWidth
              size="small"
              placeholder="Ask a business question…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={sending}
            />
            <IconButton type="submit" color="primary" disabled={sending || !input.trim()}>
              <SendIcon fontSize="small" />
            </IconButton>
          </form>
        </div>
      </Drawer>
  );
}

export default ChatWidget;
