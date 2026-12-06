import React, { useEffect, useRef, useState } from 'react';
import { Bot, ExternalLink, Globe, Send, Trash2, User } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { PageHeader, Panel } from '../ui/Primitives';

interface GroundingSource {
  title: string;
  uri: string;
}

interface ChatTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
  model?: string;
  timestampIso: string;
  groundingSources?: GroundingSource[];
}

interface RolePreset {
  id: string;
  label: string;
  instruction: string;
}

const ROLE_PRESETS: RolePreset[] = [
  {
    id: 'strategist',
    label: 'Queue Operations Strategist',
    instruction:
      'You are a senior queue engineering and service-operations advisor for Smart-PQTADA 2.0. Analyze M/M/c saturation, SLA thresholds, conformal prediction intervals, and staffing trade-offs with concise, actionable bullet points.',
  },
  {
    id: 'spatial',
    label: '3D Spatial & Bottleneck Advisor',
    instruction:
      'You are a spatial crowd-flow and computer-vision telemetry specialist. Help operators diagnose ROI entrance/exit lines, camera occlusion, social-distancing pinch points, and Digital Twin bottleneck zones.',
  },
  {
    id: 'shift_lead',
    label: 'Shift Allocation & SLA Coach',
    instruction:
      'You are an emergency shift supervisor assistant. Give crisp, step-by-step counter opening, lane splitting, and floor-staffing protocols prioritized by immediate SLA impact.',
  },
];

const CHAT_STORAGE_KEY = 'smart_pqtada_copilot_thread_v1';

const STARTER_PROMPTS = [
  'Evaluate my current queue telemetry and recommend whether to open another counter.',
  'How should our team handle an ABSTAIN or CAUTIOUS reliability alert during peak rush?',
  'Explain the trade-off between counter staffing cost and SLA wait-time breach risk.',
  'What CCTV camera placement adjustments reduce occlusion bias in narrow waiting lanes?',
];

export const CopilotView: React.FC = () => {
  const {
    ops,
    activeCalibratedCount,
    activeInterval,
    activeWaitMin,
    activeReliability,
    activeVisibility,
    activePolicyTier,
    activeArrivalRate,
    activeDecisionTitle,
    history,
  } = useWorkspace();

  const [roleId, setRoleId] = useState<string>('strategist');
  const [customInstruction, setCustomInstruction] = useState<string>(
    ROLE_PRESETS[0].instruction
  );
  const [model, setModel] = useState<'gemini-4-hydrogen' | 'gemini-3.1-flash-lite'>(
    'gemini-4-hydrogen'
  );
  const [attachTelemetry, setAttachTelemetry] = useState<boolean>(true);
  const [useWebSearch, setUseWebSearch] = useState<boolean>(false);
  const [draft, setDraft] = useState<string>('');
  const [sending, setSending] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>(() => {
    try {
      const raw = window.localStorage.getItem(CHAT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore invalid stored thread
    }
    return [];
  });

  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(turns.slice(-30)));
    } catch {
      // Ignore quota errors
    }
  }, [turns]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns, sending]);

  const handleRoleChange = (nextId: string) => {
    setRoleId(nextId);
    const found = ROLE_PRESETS.find((r) => r.id === nextId);
    if (found) setCustomInstruction(found.instruction);
  };

  const buildEffectiveInstruction = () => {
    if (!attachTelemetry) return customInstruction;
    const telemetryBlock = [
      'Live Smart-PQTADA 2.0 Facility Telemetry Context:',
      `- Facility Type: ${ops.queueType}`,
      `- Active Counters: ${ops.activeCounters} / Max ${ops.maxCounters} (Available Staff: ${ops.availableStaff})`,
      `- Calibrated Queue Count: ${activeCalibratedCount.toFixed(1)} [90% CI: ${activeInterval[0]}..${activeInterval[1]}]`,
      `- Estimated M/M/c Wait Time: ${activeWaitMin.toFixed(1)} min (SLA Target <= ${ops.slaWaitThresholdMin} min)`,
      `- Arrival Rate: ${activeArrivalRate.toFixed(2)}/min | Service Rate/Counter: ${ops.serviceRatePerCounterPerMin.toFixed(2)}/min`,
      `- Sensor Reliability: ${Math.round(activeReliability * 100)}% (${activeVisibility}) | Policy Tier: ${activePolicyTier}`,
      `- Latest Optimizer Recommendation: ${activeDecisionTitle}`,
      `- Saved Session Observations: ${history.length}`,
    ].join('\n');
    return `${customInstruction}\n\n${telemetryBlock}`;
  };

  const sendMessage = async (overrideText?: string) => {
    const text = (overrideText ?? draft).trim();
    if (!text || sending) return;

    const userTurn: ChatTurn = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
      timestampIso: new Date().toISOString(),
    };
    const nextTurns = [...turns, userTurn];
    setTurns(nextTurns);
    if (!overrideText) setDraft('');
    setSending(true);
    setErrorMsg(null);

    try {
      const response = await fetch('/api/gemini/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          systemInstruction: buildEffectiveInstruction(),
          useWebSearch,
          messages: nextTurns.map((t) => ({ role: t.role, text: t.text })),
        }),
      });
      const data = (await response.json()) as {
        reply?: string;
        model?: string;
        groundingSources?: GroundingSource[];
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error || `Request failed (${response.status})`);
      }

      const modelTurn: ChatTurn = {
        id: `m-${Date.now()}`,
        role: 'model',
        text: data.reply || '',
        model: data.model ?? model,
        timestampIso: new Date().toISOString(),
        groundingSources: Array.isArray(data.groundingSources)
          ? data.groundingSources
          : [],
      };
      setTurns((prev) => [...prev, modelTurn]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to reach Gemini chat API.');
    } finally {
      setSending(false);
    }
  };

  const clearThread = () => {
    setTurns([]);
    setErrorMsg(null);
    try {
      window.localStorage.removeItem(CHAT_STORAGE_KEY);
    } catch {
      // Ignore storage error
    }
  };

  return (
    <>
      <PageHeader
        title="Gemini Operations Copilot"
        subtitle="Multi-turn operational chatbot with role presets, live queue telemetry attachment, free-tier model switching, and optional Google Search citations."
        actions={
          <button
            type="button"
            className="btn-secondary"
            onClick={clearThread}
            disabled={turns.length === 0 || sending}
          >
            <Trash2 size={14} /> Clear Conversation
          </button>
        }
      />

      <div className="split-sidebar-stage">
        <Panel
          title="Copilot Configuration"
          subtitle="Adjust system persona, model speed/depth, and telemetry grounding."
        >
          <div className="field-group">
            <label className="field-label" htmlFor="copilot-model">
              Free-Tier Model
            </label>
            <select
              id="copilot-model"
              className="select-control"
              value={model}
              onChange={(e) =>
                setModel(
                  e.target.value as 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite'
                )
              }
            >
              <option value="gemini-4-hydrogen">
                gemini-4-hydrogen (Balanced Reasoning)
              </option>
              <option value="gemini-3.1-flash-lite">
                gemini-3.1-flash-lite (Fast Shift Triage)
              </option>
            </select>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="copilot-role">
              Operator Role Preset
            </label>
            <select
              id="copilot-role"
              className="select-control"
              value={roleId}
              onChange={(e) => handleRoleChange(e.target.value)}
            >
              {ROLE_PRESETS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="copilot-system">
              System Instruction
            </label>
            <textarea
              id="copilot-system"
              className="input-control"
              rows={4}
              value={customInstruction}
              onChange={(e) => setCustomInstruction(e.target.value)}
              style={{ resize: 'vertical', lineHeight: 1.45 }}
            />
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              padding: '10px 12px',
              background: 'var(--bg-secondary)',
              borderRadius: 'var(--radius-control)',
              border: '1px solid var(--border-hairline)',
              marginBottom: 14,
            }}
          >
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={attachTelemetry}
                onChange={(e) => setAttachTelemetry(e.target.checked)}
              />
              <span>Attach Live Queue Telemetry ({ops.queueType})</span>
            </label>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={useWebSearch}
                onChange={(e) => setUseWebSearch(e.target.checked)}
              />
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Globe size={14} /> Enable Google Search Grounding
              </span>
            </label>
          </div>

          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Live Telemetry Snapshot: Count {activeCalibratedCount.toFixed(1)} · Wait{' '}
            {activeWaitMin.toFixed(1)}m · Counters {ops.activeCounters}/{ops.maxCounters} ·{' '}
            {activePolicyTier}
          </div>
        </Panel>

        <Panel
          title="Conversation Thread"
          subtitle={`${turns.length} message${turns.length === 1 ? '' : 's'} persisted locally across turns`}
        >
          {errorMsg && (
            <div className="notice-box err" style={{ marginBottom: 12 }}>
              {errorMsg}
            </div>
          )}

          <div
            style={{
              minHeight: 360,
              maxHeight: 520,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              padding: '12px',
              background: 'var(--bg-input)',
              border: '1px solid var(--border-hairline)',
              borderRadius: 'var(--radius-control)',
              marginBottom: 14,
            }}
          >
            {turns.length === 0 ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  margin: 'auto 0',
                  padding: 12,
                }}
              >
                <div style={{ fontWeight: 600, fontSize: 14 }}>
                  Start an operational dialogue
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                  Ask about queue congestion, counter openings, conformal uncertainty, or select a starter question below:
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
                  {STARTER_PROMPTS.map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      className="btn-secondary"
                      style={{
                        justifyContent: 'flex-start',
                        whiteSpace: 'normal',
                        textAlign: 'left',
                        height: 'auto',
                        padding: '9px 12px',
                      }}
                      onClick={() => void sendMessage(sp)}
                      disabled={sending}
                    >
                      {sp}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              turns.map((turn) => {
                const isUser = turn.role === 'user';
                return (
                  <div
                    key={turn.id}
                    style={{
                      alignSelf: isUser ? 'flex-end' : 'flex-start',
                      maxWidth: '88%',
                      background: isUser ? 'var(--accent-soft)' : 'var(--bg-panel)',
                      border: `1px solid ${isUser ? 'var(--border-accent)' : 'var(--border-hairline)'}`,
                      borderRadius: 'var(--radius-control)',
                      padding: '10px 13px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        fontSize: 11.5,
                        color: isUser ? 'var(--accent)' : 'var(--text-muted)',
                        fontWeight: 600,
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        {isUser ? <User size={13} /> : <Bot size={13} />}
                        {isUser ? 'Operator' : `Gemini (${turn.model ?? model})`}
                      </span>
                      <span className="mono-num">
                        {new Date(turn.timestampIso).toLocaleTimeString()}
                      </span>
                    </div>

                    <div
                      style={{
                        whiteSpace: 'pre-wrap',
                        fontSize: 13.5,
                        lineHeight: 1.55,
                        color: 'var(--text-primary)',
                      }}
                    >
                      {turn.text}
                    </div>

                    {turn.groundingSources && turn.groundingSources.length > 0 && (
                      <div
                        style={{
                          marginTop: 4,
                          paddingTop: 6,
                          borderTop: '1px solid var(--border-hairline)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 4,
                          fontSize: 12,
                        }}
                      >
                        <div style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
                          Verified Grounding Sources
                        </div>
                        {turn.groundingSources.map((src, idx) => (
                          <a
                            key={`${turn.id}-src-${idx}`}
                            href={src.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              color: 'var(--accent-secondary)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              textDecoration: 'none',
                            }}
                          >
                            <ExternalLink size={12} />
                            <span>{src.title}</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
            {sending && (
              <div
                style={{
                  alignSelf: 'flex-start',
                  padding: '9px 12px',
                  background: 'var(--bg-panel)',
                  border: '1px solid var(--border-hairline)',
                  borderRadius: 'var(--radius-control)',
                  fontSize: 13,
                  color: 'var(--text-secondary)',
                }}
              >
                Generating response with {model}...
              </div>
            )}
            <div ref={scrollEndRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            style={{ display: 'flex', gap: 10, alignItems: 'flex-end' }}
          >
            <textarea
              className="input-control"
              rows={2}
              placeholder="Ask Gemini about queue bottlenecks, counter staffing, conformal intervals, or SLA risk..."
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage();
                }
              }}
              style={{ flex: 1, resize: 'vertical' }}
            />
            <button
              type="submit"
              className="btn-primary"
              disabled={sending || !draft.trim()}
              style={{ minHeight: 44 }}
            >
              <Send size={15} /> Send
            </button>
          </form>
        </Panel>
      </div>
    </>
  );
};
