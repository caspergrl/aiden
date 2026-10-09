import { todayISO } from '../../localDate';
import { aiAllowed } from '../../consent';
import { useState, useRef, useEffect } from 'react';
import { Send, Heart, Plus, ThumbsUp, ThumbsDown, Paperclip, X } from 'lucide-react';
import { ScrollArea } from '@base-ui-components/react/scroll-area';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { getFirestore, getDoc, setDoc } from 'firebase/firestore';
import { ref as storageRef, uploadBytes } from 'firebase/storage';
import { storage } from '../../firebase';
import { C, serif } from '../../theme';
import { SUGGESTIONS } from '../../data';
import { spaceDoc, spacePath, authorMark, chatDocId, isPersonal } from '../../space';
import { useAuth } from '../../App';
import { checkEmergency } from '../../lib/emergencyCheck';
import EmergencyBanner from '../../components/chat/EmergencyBanner';
import ConfirmActionCard from '../../components/chat/ConfirmActionCard';
import RecipientPill from '../../components/chat/RecipientPill';
import { sharingFields } from '../../careTeam';
import { renderMarkdown } from '../../renderMarkdown';

// ─── Pendo Agent Analytics ─────────────────────────────────────────────────────
const PENDO_AGENT_ID = 'YyDQbe2g0wvyaQLp2r1VFIx9RFI';

// crypto.randomUUID() only exists in secure contexts (HTTPS / localhost)
const newMessageId = prefix => crypto.randomUUID?.() ?? `${prefix}_${Date.now()}`;

const GREETING = (name) =>
  `Hi${name ? ` ${name}` : ''}! I'm Aiden, your personal caregiving assistant. I'm here to help you navigate caring for your loved ones — from medical questions to legal documents, insurance, and emotional support. What can I help you with?`;

function makeConvId() {
  return 'chat_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

export default function Chat({ conversationId: propConvId, onNewChat, services }) {
  const { user, profile, org, orgRole } = useAuth();
  const [convId, setConvId] = useState(() => propConvId || makeConvId());
  const [messages, setMessages] = useState(null);
  const [input, setInput]       = useState('');
  const [waiting, setWaiting]   = useState(false);
  const [error, setError]       = useState(null);
  const [emergencyState, setEmergencyState]   = useState(null);
  const [pendingAction, setPendingAction]     = useState(null);
  const [confirmingAction, setConfirmingAction] = useState(false);
  const [recipientId, setRecipientId]         = useState(null);
  const [feedback, setFeedback]               = useState({});
  const [attachment, setAttachment]           = useState(null);
  const [uploading, setUploading]             = useState(false);
  const titledRef = useRef(false);
  const bottomRef = useRef(null);
  const fileInputRef = useRef(null);
  // Whether the conversation has had its first user message (locks recipient)
  const hasMessagedRef = useRef(false);

  // Aiden's suggestions may only be saved about someone in this account
  function checkRecipient(args) {
    if (services.recipients.some(r => r.id === args.recipientId)) return args;
    throw new Error('Suggested record names nobody in this account');
  }

  // Maps tool names to service functions
  const serviceMap = services ? {
    create_appointment:     async (args) => services.addAppointment(checkRecipient(args)),
    update_appointment:     ({ appointmentId, ...rest }) => services.updateAppointment(appointmentId, rest),
    create_logistic_item:   async ({ recipientId, ...args }) => services.addLogistic({
      ...args, completed: false,
      ...(services.recipients.some(r => r.id === recipientId) ? { recipientId } : {}),
    }),
    complete_logistic_item: ({ logisticId }) => services.updateLogistic(logisticId, { completed: true }),
    create_care_change:     async (args) => services.addChange(checkRecipient(args)),
    add_doctor:             async ({ recipientId, ...rest }) => checkRecipient({ recipientId }) && services.addDoctor({ role: 'Doctor', ...rest, ...sharingFields(false, [recipientId]) }),
  } : {};

  const firstName = profile?.name?.split(' ')[0] || '';
  const chatRef = db => spaceDoc(db, user.uid, org?.id, 'conversations', chatDocId(user.uid, org?.id, convId));

  useEffect(() => {
    if (!user) return;
    titledRef.current = false;
    hasMessagedRef.current = false;
    const db = getFirestore();
    getDoc(chatRef(db))
      .then(snap => {
        // A chat from this login's other side (personal or business): start a new one
        if (snap.exists() && !org && !isPersonal(snap.data())) { setConvId(makeConvId()); return; }
        if (snap.exists() && snap.data().messages?.length) {
          if (snap.data().title) titledRef.current = true;
          if (snap.data().recipientId) {
            setRecipientId(snap.data().recipientId);
            hasMessagedRef.current = true; // existing conversation: lock recipient
          }
          if (snap.data().feedback) setFeedback(snap.data().feedback);
          setMessages(snap.data().messages);
        } else {
          // Auto-select the only recipient for new conversations
          const recs = services?.recipients || [];
          if (recs.length === 1) setRecipientId(recs[0].id);
          setMessages([{ role: 'assistant', text: GREETING(firstName) }]);
        }
      })
      .catch(() => {
        const recs = services?.recipients || [];
        if (recs.length === 1) setRecipientId(recs[0].id);
        setMessages([{ role: 'assistant', text: GREETING(firstName) }]);
      });
  }, [user, convId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, waiting]);

  function handleFeedback(idx, dir) {
    const next = { ...feedback, [idx]: feedback[idx] === dir ? null : dir };
    setFeedback(next);
    const db = getFirestore();
    setDoc(chatRef(db), { feedback: next }, { merge: true }).catch(() => {});
  }

  function handleFileSelect(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setAttachment(file);
  }

  async function handleSend() {
    if (waiting || !messages || pendingAction || uploading) return;
    let text = input.trim();
    const currentAttachment = attachment;
    if (!text && !currentAttachment) return;
    if (!(await mayAsk(text))) return; // what they wrote stays in the box

    setInput('');
    setAttachment(null);

    if (currentAttachment) {
      const isText = /text\/(plain|csv)/.test(currentAttachment.type) || /\.(txt|csv)$/i.test(currentAttachment.name);
      if (isText && currentAttachment.size < 100000) {
        try {
          const content = await new Promise((res, rej) => {
            const reader = new FileReader();
            reader.onload = ev => res(ev.target.result);
            reader.onerror = rej;
            reader.readAsText(currentAttachment);
          });
          const preview = content.length > 8000 ? content.slice(0, 8000) + '\n[...truncated]' : content;
          text = text
            ? `${text}\n\n[Attached: ${currentAttachment.name}]\n${preview}`
            : `[File: ${currentAttachment.name}]\n${preview}`;
        } catch {
          setError('Failed to read file.');
          setAttachment(currentAttachment);
          return;
        }
      } else {
        setUploading(true);
        try {
          const path = `${spacePath(user.uid, org?.id)}/documents/${Date.now()}_${currentAttachment.name}`;
          const sRef = storageRef(storage, path);
          await uploadBytes(sRef, currentAttachment, {
            contentType: currentAttachment.type || 'application/octet-stream',
            customMetadata: { originalName: currentAttachment.name, recipientId: recipientId || '', docType: 'Other', ...authorMark(user, profile, org?.id) },
          });
          const mention = `I've uploaded **${currentAttachment.name}** as a reference document.`;
          text = text ? `${text}\n\n${mention}` : mention;
        } catch {
          setError('Failed to upload file. Please try again.');
          setAttachment(currentAttachment);
          setUploading(false);
          return;
        }
        setUploading(false);
      }
    }

    if (!text.trim()) return;
    await send(text);
  }

  // Shows emergency numbers at once, before asking to use AI or waiting for it
  function mayAsk(text) {
    const emergency = checkEmergency(text);
    setEmergencyState(emergency.isEmergency ? emergency : null);
    return aiAllowed();
  }

  // Pendo: Aiden's reply was added to the conversation
  function trackAgentResponse(messageId, content) {
    window.pendo?.trackAgent?.('agent_response', {
      agentId: PENDO_AGENT_ID,
      conversationId: convId,
      messageId,
      content,
    });
  }

  async function send(text, suggestedPrompt = false) {
    if (!text.trim() || waiting || !messages || pendingAction) return;
    setError(null);
    if (!(await mayAsk(text))) return;

    const promptId = newMessageId('prompt');
    const userMsg = { id: promptId, role: 'user', text, ts: Date.now() };
    const updated = [...messages, userMsg];
    setMessages(updated);
    setWaiting(true);

    // Pendo: user sent a prompt (typed or suggested)
    window.pendo?.trackAgent?.('prompt', {
      agentId: PENDO_AGENT_ID,
      conversationId: convId,
      messageId: promptId,
      content: text,
      suggestedPrompt,
    });

    // Save title + recipientId on first user message
    if (!titledRef.current) {
      titledRef.current = true;
      hasMessagedRef.current = true;
      const title = text.trim().slice(0, 60) + (text.trim().length > 60 ? '…' : '');
      const db = getFirestore();
      setDoc(chatRef(db), {
        title,
        ...(recipientId ? { recipientId } : {}),
        ...authorMark(user, profile, org?.id),
      }, { merge: true }).catch(() => {});
    }

    try {
      const fn = httpsCallable(getFunctions(), 'askAiden');
      const result = await fn({ messages: updated, conversationId: convId, scopedRecipientId: recipientId || null, today: todayISO() });

      if (result.data.pendingAction) {
        // Claude wants to call a tool — show confirm card
        const pa = result.data.pendingAction;
        // Show Claude's pre-tool text if any
        const preTextId = pa.preText ? newMessageId('agent_response') : null;
        if (pa.preText) {
          setMessages(prev => [...prev, { id: preTextId, role: 'assistant', text: pa.preText, ts: Date.now() }]);
          trackAgentResponse(preTextId, pa.preText);
        }
        setPendingAction({ ...pa, preTextId, sentMessages: updated });
      } else {
        const replyId = newMessageId('agent_response');
        setMessages(prev => [...prev, { id: replyId, role: 'assistant', text: result.data.text, ts: Date.now() }]);
        trackAgentResponse(replyId, result.data.text);
      }
    } catch (e) {
      console.error('askAiden error:', e);
      setError(e?.code === 'functions/failed-precondition' ? e.message : 'Something went wrong. Please try again.');
      setMessages(prev => prev.filter(m => m !== userMsg));
      setInput(text);
    } finally {
      setWaiting(false);
    }
  }

  async function handleConfirmAction() {
    if (!pendingAction || confirmingAction) return;
    setConfirmingAction(true);
    setError('');
    try {
      // Save it first. Only when that worked is the card replaced with a tick.
      const save = serviceMap[pendingAction.tool];
      if (!save || (await save(pendingAction.args)) === false) throw new Error('Not saved');
    } catch (e) {
      console.error('confirm action error:', e);
      setError("That wasn't saved. Please try again.");
      setConfirmingAction(false);
      return;
    }

    // Saved. Losing Aiden's reply now must not invite a second save.
    let reply = 'Done!';
    const replyId = newMessageId('agent_response');
    let replyFromAiden = false;
    try {
      const fn = httpsCallable(getFunctions(), 'askAiden');
      const result = await fn({
        messages: pendingAction.sentMessages,
        conversationId: convId,
        scopedRecipientId: recipientId || null,
        today: todayISO(),
        toolConfirmation: {
          toolUseBlock: pendingAction.toolUseBlock,
          summary: pendingAction.summary,
          success: true,
          cancelled: false,
        },
      });
      reply = result.data.text;
      replyFromAiden = true;
    } catch (e) {
      console.error('askAiden confirmation error:', e);
    }
    setMessages([
      ...pendingAction.sentMessages,
      ...(pendingAction.preText ? [{ id: pendingAction.preTextId, role: 'assistant', text: pendingAction.preText }] : []),
      { role: 'assistant', text: `✓ ${pendingAction.summary}`, ts: Date.now() },
      { id: replyId, role: 'assistant', text: reply, ts: Date.now() },
    ]);
    setPendingAction(null);
    if (replyFromAiden) trackAgentResponse(replyId, reply);
    setConfirmingAction(false);
  }

  async function handleCancelAction() {
    if (!pendingAction || confirmingAction) return;
    setConfirmingAction(true);
    try {
      const fn = httpsCallable(getFunctions(), 'askAiden');
      const result = await fn({
        messages: pendingAction.sentMessages,
        conversationId: convId,
        scopedRecipientId: recipientId || null,
        today: todayISO(),
        toolConfirmation: {
          toolUseBlock: pendingAction.toolUseBlock,
          summary: pendingAction.summary,
          success: false,
          cancelled: true,
        },
      });
      const replyId = newMessageId('agent_response');
      setMessages([
        ...pendingAction.sentMessages,
        ...(pendingAction.preText ? [{ id: pendingAction.preTextId, role: 'assistant', text: pendingAction.preText }] : []),
        { id: replyId, role: 'assistant', text: result.data.text, ts: Date.now() },
      ]);
      setPendingAction(null);
      trackAgentResponse(replyId, result.data.text);
    } catch (e) {
      setError('Something went wrong. Please try again.');
    } finally {
      setConfirmingAction(false);
    }
  }

  if (!messages) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
        <div style={{ width: 28, height: 28, border: '3px solid #ebe2d8', borderTopColor: '#c85c55', borderRadius: '50%', animation: 'spin 0.7s linear infinite' }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 0px)', maxHeight: '100vh' }}>
      {/* Header */}
      <div style={{ background: '#fff', padding: '16px 32px', display: 'flex', alignItems: 'center', gap: 16, flexShrink: 0 }}>
        <div style={{ width: 40, height: 40, background: C.roseLight, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Heart size={18} color={C.roseDark} /></div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={{ fontFamily: serif, fontSize: 18, fontWeight: 600, color: C.text }}>Ask Aiden</h2>
          <p style={{ fontSize: 12, color: C.muted }}>Your AI caregiving assistant</p>
          {org && orgRole !== 'owner' && (
            <p style={{ fontSize: 13, color: C.text, marginTop: 4 }}>Your organization's owner can see this chat, and it can't be deleted.</p>
          )}
        </div>
        {services?.recipients?.length > 0 && (
          <RecipientPill
            recipients={services.recipients}
            recipientId={recipientId}
            onChange={setRecipientId}
            locked={hasMessagedRef.current}
          />
        )}
        {onNewChat && (
          <button onClick={onNewChat} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#f0ece8', border: 'none', borderRadius: 8, padding: '7px 14px', fontSize: 13, fontWeight: 500, color: C.muted, cursor: 'pointer' }}>
            <Plus size={13} /> New chat
          </button>
        )}
      </div>

      {/* Messages */}
      <ScrollArea.Root style={{ flex: 1, overflow: 'hidden' }}>
      <ScrollArea.Viewport style={{ height: '100%', padding: '24px 32px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {messages.map((m, i) => (
          <div key={i} style={{ display: 'flex', justifyContent: m.role === 'user' ? 'flex-end' : 'flex-start', gap: 10, alignItems: 'flex-end', maxWidth: '100%' }}>
            {m.role === 'assistant' && (
              <div style={{ width: 32, height: 32, background: 'linear-gradient(135deg, #c8d5e4, #d8cad4)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, alignSelf: 'flex-start', marginTop: 4 }}><Heart size={14} color={C.roseDark} /></div>
            )}
            <div style={{ maxWidth: '68%', background: m.role === 'user' ? C.roseDark : '#fff', color: m.role === 'user' ? '#fff' : C.text, borderRadius: m.role === 'user' ? '18px 18px 4px 18px' : '18px 18px 18px 4px', padding: '12px 16px', border: 'none', boxShadow: '0 2px 8px rgba(80,60,40,0.06)' }}>
              {m.role === 'assistant' ? renderMarkdown(m.text) : <span style={{ fontSize: 14, lineHeight: 1.75 }}>{m.text}</span>}
              {m.role === 'assistant' && i > 0 && (
                <div style={{ display: 'flex', gap: 6, marginTop: 10, paddingTop: 8, borderTop: '1px solid rgba(0,0,0,0.06)' }}>
                  {['up', 'down'].map(dir => {
                    const active = feedback[i] === dir;
                    return (
                      <button key={dir} onClick={() => handleFeedback(i, dir)} title={dir === 'up' ? 'Helpful' : 'Not helpful'} style={{
                        display: 'flex', alignItems: 'center', gap: 4, padding: '3px 9px',
                        background: active ? (dir === 'up' ? '#e8f5e9' : '#fce4e4') : 'transparent',
                        border: `1px solid ${active ? (dir === 'up' ? '#81c784' : '#e57373') : C.border}`,
                        borderRadius: 20, cursor: 'pointer',
                        color: active ? (dir === 'up' ? '#388e3c' : '#c62828') : C.muted,
                        fontSize: 11, fontWeight: active ? 600 : 400, transition: 'all 0.15s',
                      }}>
                        {dir === 'up' ? <ThumbsUp size={11} /> : <ThumbsDown size={11} />}
                        {active && <span>{dir === 'up' ? 'Helpful' : 'Not helpful'}</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            {m.role === 'user' && (
              <div style={{ width: 32, height: 32, background: C.roseLight, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontSize: 13, fontWeight: 800, color: C.roseDark }}>
                {(firstName[0] || '?').toUpperCase()}
              </div>
            )}
          </div>
        ))}

        {/* Emergency banner — shown after the user's message, before Claude's response */}
        {emergencyState?.isEmergency && (
          <EmergencyBanner isCrisis={emergencyState.isCrisis} isPoisoning={emergencyState.isPoisoning} />
        )}

        {/* Confirm-before-write card */}
        {pendingAction && (
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <div style={{ width: 32, height: 32, background: 'linear-gradient(135deg, #c8d5e4, #d8cad4)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Heart size={14} color={C.roseDark} /></div>
            <ConfirmActionCard
              action={pendingAction}
              onConfirm={handleConfirmAction}
              onCancel={handleCancelAction}
              confirming={confirmingAction}
            />
          </div>
        )}

        {waiting && (
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end' }}>
            <div style={{ width: 32, height: 32, background: 'linear-gradient(135deg, #c8d5e4, #d8cad4)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Heart size={14} color={C.roseDark} /></div>
            <div style={{ background: '#f0ece8', borderRadius: '18px 18px 18px 4px', padding: '13px 18px', display: 'flex', gap: 5 }}>
              {[0, 1, 2].map(j => <div key={j} style={{ width: 7, height: 7, borderRadius: '50%', background: C.mutedLight, animation: 'pulse 1.2s infinite', animationDelay: `${j * 0.2}s` }} />)}
            </div>
          </div>
        )}

        {error && (
          <div style={{ textAlign: 'center', fontSize: 13, color: '#c0392b', background: '#fdf2f2', border: '1px solid #fac5c5', borderRadius: 10, padding: '10px 16px' }}>
            {error}
          </div>
        )}

        <div ref={bottomRef} />
      </ScrollArea.Viewport>
      <ScrollArea.Scrollbar orientation="vertical" style={{ display: 'flex', width: 6, padding: '2px 0', background: 'transparent' }}>
        <ScrollArea.Thumb style={{ background: 'rgba(0,0,0,0.12)', borderRadius: 3, flex: 1 }} />
      </ScrollArea.Scrollbar>
      </ScrollArea.Root>

      {/* Suggestions */}
      {messages.length <= 1 && !waiting && (
        <div style={{ padding: '0 32px 12px' }}>
          <p style={{ fontSize: 13, fontWeight: 500, color: C.muted, marginBottom: 10 }}>Suggested questions</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {SUGGESTIONS.map((s, i) => (
              <button key={i} onClick={() => send(s, true)} style={{ background: '#f0ece8', border: 'none', borderRadius: 20, padding: '8px 16px', fontSize: 13, color: C.text, cursor: 'pointer', fontWeight: 500 }}>
                {s}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Attachment chip */}
      {attachment && (
        <div style={{ padding: '8px 32px 0', background: '#fff', display: 'flex', alignItems: 'center' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 10px 5px 8px', background: '#f3f4f6', borderRadius: 20, fontSize: 13, color: C.text, maxWidth: '100%' }}>
            <Paperclip size={12} color={C.muted} style={{ flexShrink: 0 }} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 200 }}>{attachment.name}</span>
            <button onClick={() => setAttachment(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '0 0 0 2px', color: C.muted, display: 'flex', alignItems: 'center', flexShrink: 0 }}><X size={13} /></button>
          </div>
        </div>
      )}

      {/* Input */}
      <div style={{ padding: '12px 32px 24px', display: 'flex', gap: 10, alignItems: 'center', flexShrink: 0 }}>
        <input ref={fileInputRef} type="file" accept=".pdf,.csv,.txt,image/png,image/jpeg" onChange={handleFileSelect} style={{ display: 'none' }} />
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={!!pendingAction || uploading}
          title="Attach file (PDF, CSV, TXT, PNG)"
          style={{ width: 36, height: 36, background: 'none', border: 'none', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: pendingAction || uploading ? 'default' : 'pointer', color: attachment ? C.rose : C.muted, flexShrink: 0, opacity: pendingAction ? 0.4 : 1, transition: 'color 0.15s' }}>
          <Paperclip size={15} />
        </button>
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && !e.shiftKey && handleSend()}
          placeholder={pendingAction ? 'Confirm or cancel the action above first…' : uploading ? 'Uploading…' : 'Ask anything about caregiving…'}
          disabled={!!pendingAction || uploading}
          style={{ flex: 1, background: pendingAction ? '#f3f4f6' : '#f7f7f7', border: `1px solid ${C.border}`, borderRadius: 24, padding: '11px 20px', fontSize: 14, outline: 'none', color: C.text, opacity: pendingAction || uploading ? 0.6 : 1 }}
        />
        <button onClick={handleSend} disabled={(!input.trim() && !attachment) || waiting || !!pendingAction || uploading}
          style={{ width: 44, height: 44, background: (input.trim() || attachment) && !waiting && !pendingAction && !uploading ? C.roseDark : C.border, border: 'none', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: (input.trim() || attachment) && !waiting && !pendingAction && !uploading ? 'pointer' : 'default', flexShrink: 0, transition: 'background 0.2s' }}>
          <Send size={17} color="#fff" />
        </button>
      </div>

      <style>{`@keyframes pulse { 0%,100%{opacity:0.3;transform:scale(0.8)} 50%{opacity:1;transform:scale(1)} }`}</style>
    </div>
  );
}
