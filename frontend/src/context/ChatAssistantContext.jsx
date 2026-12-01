/**
 * RETAILQ - AI Assistant Chat Context
 * Shared state for the chatbot so it can be triggered from anywhere
 * (the floating ChatWidget button, or the "Ask RETAILQ AI" quick
 * suggestions on the Dashboard) while staying a single conversation.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import aiAssistantApi from '../api/aiAssistant.api';

const ChatAssistantContext = createContext(null);

export function ChatAssistantProvider({ children }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [sending, setSending] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const requestSeq = useRef(0);

  const loadHistory = useCallback(async () => {
    if (historyLoaded) return;
    try {
      const { data } = await aiAssistantApi.getHistory({ page: 1, limit: 15 });
      // History comes back newest-first; reverse for chronological display.
      const past = [...data.data].reverse().flatMap((m) => [
        { id: `${m.id}-q`, role: 'user', text: m.question, createdAt: m.createdAt },
        { id: `${m.id}-a`, role: 'assistant', text: m.answer, intent: m.intent, createdAt: m.createdAt },
      ]);
      // Preserve any optimistic/in-flight messages queued before history resolved (e.g. quick chip clicks).
      setMessages((current) => {
        if (!current.length) return past;
        const pastIds = new Set(past.map((p) => p.id));
        const liveMsgs = current.filter((m) => !pastIds.has(m.id));
        return [...past, ...liveMsgs];
      });
    } catch (err) {
      // Silent — chat still works without history (e.g. first-ever use).
    } finally {
      setHistoryLoaded(true);
    }
  }, [historyLoaded]);

  useEffect(() => {
    if (open) loadHistory();
  }, [open, loadHistory]);

  const openChat = useCallback(() => setOpen(true), []);
  const closeChat = useCallback(() => setOpen(false), []);
  const toggleChat = useCallback(() => setOpen((o) => !o), []);

  const sendMessage = useCallback(async (text) => {
    const trimmed = (text || '').trim();
    if (!trimmed) return;

    requestSeq.current += 1;
    const mySeq = requestSeq.current;
    setOpen(true);
    const userMsg = { id: `local-${Date.now()}`, role: 'user', text: trimmed, createdAt: new Date().toISOString() };
    setMessages((m) => [...m, userMsg]);
    setSending(true);

    try {
      const { data } = await aiAssistantApi.chat(trimmed);
      if (mySeq !== requestSeq.current) return;
      const reply = {
        id: data.data.id,
        role: 'assistant',
        text: data.data.answer,
        intent: data.data.intent,
        data: data.data.data,
        createdAt: data.data.createdAt,
      };
      setMessages((m) => [...m, reply]);
    } catch (err) {
      if (mySeq !== requestSeq.current) return;
      setMessages((m) => [
        ...m,
        {
          id: `error-${Date.now()}`,
          role: 'assistant',
          text:
            err.response?.data?.message ||
            "Sorry, I couldn't reach the AI Assistant service. Please try again.",
          isError: true,
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      if (mySeq === requestSeq.current) setSending(false);
    }
  }, []);

  const askQuickQuestion = useCallback(
    (question) => {
      openChat();
      sendMessage(question);
    },
    [openChat, sendMessage]
  );

  const clearChat = useCallback(async () => {
    requestSeq.current += 1;
    setSending(false);
    setMessages([]);
    try {
      await aiAssistantApi.clearHistory();
    } catch {
      // Ignore if backend history clear fails after local reset
    }
  }, []);

  const value = {
    open,
    messages,
    sending,
    openChat,
    closeChat,
    toggleChat,
    sendMessage,
    askQuickQuestion,
    clearChat,
  };

  return <ChatAssistantContext.Provider value={value}>{children}</ChatAssistantContext.Provider>;
}

export function useChatAssistant() {
  const ctx = useContext(ChatAssistantContext);
  if (!ctx) throw new Error('useChatAssistant must be used within a ChatAssistantProvider');
  return ctx;
}

export default ChatAssistantContext;
