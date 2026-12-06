import React, { useState } from 'react';
import { CheckCircle2, Image as ImageIcon, Scale, ShieldCheck, Trash2 } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { HorizontalBarChart } from '../charts/InteractiveCharts';
import { MetricCard, PageHeader, Panel } from '../ui/Primitives';

interface NoulAnswer {
  type: 'noul';
  noul: number;
  confidence: number;
}

interface ChoiceAnswer {
  type: 'choice';
  choice: string;
  probabilities: Record<string, number>;
  confidence: number;
}

interface ScoreAnswer {
  type: 'score';
  score: number;
  legend: Record<string, string>;
  probabilities: Record<string, number>;
  confidence: number;
}

type AnyDecisionAnswer = NoulAnswer | ChoiceAnswer | ScoreAnswer;

interface DecisionsApiResponse {
  model: string;
  answers: Record<string, AnyDecisionAnswer>;
  usage: { total_input_tokens?: number; total_output_tokens?: number } | null;
  error?: string;
}

const SCENARIO_PRESETS = [
  {
    id: 'rush',
    label: 'Peak Rush Backlog',
    text: 'Facility: Railway Ticket Counter. Calibrated queue count: 34.8 people [90% CI: 31..39]. Arrival rate 6.4/min exceeds current service capacity of 4.2/min across 3 open counters (2 standby counters available, staff available: 5). Estimated M/M/c wait time: 14.6 min vs SLA target 6.0 min. Camera visibility: Clear (reliability 94%).',
  },
  {
    id: 'degraded',
    label: 'Occluded CCTV / Low Visibility',
    text: 'Facility: Hospital Pharmacy. Raw visible heads: 9, calibrated count: 16.4 [90% CI: 9..26]. Heavy glare and crowd occlusion at entrance gate dropped sensor reliability to 44% (Visibility: Degraded). Estimated wait time uncertain (7.5 to 18.2 min). Supervisor verification recommended before reallocating clinical staff.',
  },
  {
    id: 'balanced',
    label: 'Balanced Off-Peak Flow',
    text: 'Facility: Supermarket Express Lanes. Calibrated queue count: 4.2 [90% CI: 3..6]. Arrival rate 2.1/min, 3 counters open providing 3.9/min combined service capacity (rho = 0.54). Estimated M/M/c wait: 1.8 min (SLA <= 4.0 min). Visibility Clear (96% reliability).',
  },
];

export const DecisionsCalibratorView: React.FC = () => {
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
  } = useWorkspace();

  const [inputText, setInputText] = useState<string>(SCENARIO_PRESETS[0].text);
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<string>('image/jpeg');
  const [imageName, setImageName] = useState<string | null>(null);

  const [enableCustom, setEnableCustom] = useState<boolean>(false);
  const [customType, setCustomType] = useState<'noul' | 'choice' | 'score'>('noul');
  const [customInstr, setCustomInstr] = useState<string>(
    'Does this situation justify paging an on-call shift supervisor?'
  );

  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<DecisionsApiResponse | null>(null);

  const loadLiveTelemetry = () => {
    const capacity = ops.activeCounters * ops.serviceRatePerCounterPerMin;
    const rho = capacity > 0 ? activeArrivalRate / capacity : 0;
    const snapshot = [
      `Facility: ${ops.queueType}`,
      `Active Counters: ${ops.activeCounters} / Max ${ops.maxCounters} (Available Staff: ${ops.availableStaff})`,
      `Calibrated Queue Count: ${activeCalibratedCount.toFixed(1)} [90% CI: ${activeInterval[0]}..${activeInterval[1]}]`,
      `Estimated M/M/c Wait Time: ${activeWaitMin.toFixed(2)} min (SLA Target <= ${ops.slaWaitThresholdMin} min)`,
      `Arrival Rate: ${activeArrivalRate.toFixed(2)}/min vs Service Capacity: ${capacity.toFixed(2)}/min (Utilization rho=${rho.toFixed(2)})`,
      `Sensor Reliability: ${Math.round(activeReliability * 100)}% (Visibility: ${activeVisibility})`,
      `Current Policy Tier: ${activePolicyTier} | Optimizer Note: ${activeDecisionTitle}`,
    ].join('\n');
    setInputText(snapshot);
  };

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setErrorMsg('Please select a PNG, JPEG, or WEBP image.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageDataUrl(reader.result);
        setImageMime(file.type);
        setImageName(file.name);
        setErrorMsg(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const runDecisionEvaluation = async () => {
    if (!inputText.trim() || loading) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const payload: Record<string, unknown> = {
        inputText: inputText.trim(),
      };
      if (imageDataUrl) {
        payload.imageBase64 = imageDataUrl;
        payload.imageMimeType = imageMime;
      }
      if (enableCustom && customInstr.trim()) {
        if (customType === 'noul') {
          payload.customQuestion = {
            type: 'noul',
            instructions: customInstr.trim(),
          };
        } else if (customType === 'score') {
          payload.customQuestion = {
            type: 'score',
            instructions: customInstr.trim(),
            criteria: [
              'No urgency (0)',
              'Monitor only (1)',
              'Escalate soon (2)',
              'Immediate escalation (3)',
            ],
          };
        } else {
          payload.customQuestion = {
            type: 'choice',
            instructions: customInstr.trim(),
            criteria: {
              automate: 'Execute counter change automatically.',
              human_review: 'Require supervisor confirmation first.',
              other: 'Needs external floor inspection.',
            },
          };
        }
      }

      const res = await fetch('/api/gemini/decisions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as DecisionsApiResponse;
      if (!res.ok) {
        throw new Error(data.error || `Decisions API error (${res.status})`);
      }
      setResult(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Decision evaluation failed.');
    } finally {
      setLoading(false);
    }
  };

  const slaAns =
    result?.answers?.sla_breach_risk?.type === 'noul'
      ? result.answers.sla_breach_risk
      : null;
  const feedAns =
    result?.answers?.feed_degraded?.type === 'noul'
      ? result.answers.feed_degraded
      : null;
  const actionAns =
    result?.answers?.recommended_action?.type === 'choice'
      ? result.answers.recommended_action
      : null;
  const severityAns =
    result?.answers?.congestion_severity?.type === 'score'
      ? result.answers.congestion_severity
      : null;
  const customAns = result?.answers?.custom_check ?? null;

  const actionBars = actionAns
    ? Object.entries(actionAns.probabilities)
        .sort(([, a], [, b]) => b - a)
        .map(([k, p]) => ({
          label: k.replace(/_/g, ' '),
          value: p * 100,
          displayValue: `${(p * 100).toFixed(1)}%`,
          highlight: k === actionAns.choice,
          tone:
            k === actionAns.choice
              ? ('accent' as const)
              : ('secondary' as const),
        }))
    : [];

  const severityBars = severityAns
    ? Object.entries(severityAns.probabilities)
        .sort(([a], [b]) => Number(a) - Number(b))
        .map(([idx, p]) => ({
          label: severityAns.legend[idx] ?? `Level ${idx}`,
          value: p * 100,
          displayValue: `${(p * 100).toFixed(1)}%`,
          tone:
            Number(idx) >= 3
              ? ('err' as const)
              : Number(idx) === 2
                ? ('warn' as const)
                : ('pred' as const),
        }))
    : [];

  return (
    <>
      <PageHeader
        title="Calibrated Decisions Gate (gemini-decision-1)"
        subtitle="Zero-output-token calibrated probability triage (noul yes/no gates, multi-class counter routing, and 4-level congestion rubric scoring)."
        actions={
          <button type="button" className="btn-secondary" onClick={loadLiveTelemetry}>
            <ShieldCheck size={14} /> Load Live Queue Telemetry
          </button>
        }
      />

      <div className="split-sidebar-stage">
        <Panel
          title="Scenario & Multimodal Evidence"
          subtitle="Evaluate live queue telemetry or test operational edge cases."
        >
          <div className="field-group">
            <span className="field-label">Quick Test Scenarios</span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {SCENARIO_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="btn-secondary"
                  style={{ justifyContent: 'flex-start', fontSize: 12.5 }}
                  onClick={() => setInputText(p.text)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="decision-input">
              Operational Evidence Text
            </label>
            <textarea
              id="decision-input"
              className="input-control"
              rows={7}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              style={{ resize: 'vertical', lineHeight: 1.5 }}
            />
          </div>

          <div className="field-group">
            <span className="field-label">Optional Camera Frame / Snapshot</span>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <label className="btn-secondary" style={{ cursor: 'pointer' }}>
                <ImageIcon size={14} /> {imageName ? 'Change Image' : 'Attach Image'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleImagePick}
                  style={{ display: 'none' }}
                />
              </label>
              {imageDataUrl && (
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => {
                    setImageDataUrl(null);
                    setImageName(null);
                  }}
                >
                  <Trash2 size={14} /> Remove ({imageName})
                </button>
              )}
            </div>
          </div>

          <div
            style={{
              padding: '10px 12px',
              background: 'var(--bg-secondary)',
              borderRadius: 'var(--radius-control)',
              border: '1px solid var(--border-hairline)',
              marginBottom: 14,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={enableCustom}
                onChange={(e) => setEnableCustom(e.target.checked)}
              />
              <span>Include Custom Policy Question</span>
            </label>
            {enableCustom && (
              <>
                <select
                  className="select-control"
                  value={customType}
                  onChange={(e) =>
                    setCustomType(e.target.value as 'noul' | 'choice' | 'score')
                  }
                >
                  <option value="noul">Yes / No Gate (noul)</option>
                  <option value="choice">Routing Choice (choice)</option>
                  <option value="score">0–3 Urgency Rubric (score)</option>
                </select>
                <input
                  type="text"
                  className="input-control"
                  value={customInstr}
                  onChange={(e) => setCustomInstr(e.target.value)}
                  placeholder="Write question instructions..."
                />
              </>
            )}
          </div>

          <button
            type="button"
            className="btn-primary"
            style={{ width: '100%' }}
            onClick={() => void runDecisionEvaluation()}
            disabled={loading || !inputText.trim()}
          >
            <Scale size={15} />
            {loading ? 'Evaluating Probabilities...' : 'Run Calibrated Decision Gate'}
          </button>
        </Panel>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {errorMsg && <div className="notice-box err">{errorMsg}</div>}

          {!result ? (
            <Panel
              title="Awaiting Decision Evaluation"
              subtitle="Click 'Run Calibrated Decision Gate' to score SLA breach risk, feed quality, counter routing, and severity rubric."
            >
              <div className="notice-box">
                The Decisions API evaluates all closed-ended gates in one batched call using{' '}
                <span className="mono-num">gemini-decision-1</span> with calibrated probabilities
                and zero generated output tokens.
              </div>
            </Panel>
          ) : (
            <>
              <div className="kpi-grid-4">
                <MetricCard
                  label="P(SLA Breach Risk)"
                  value={slaAns ? `${(slaAns.noul * 100).toFixed(1)}%` : '—'}
                  sub={
                    slaAns
                      ? `Confidence ${(slaAns.confidence * 100).toFixed(1)}%`
                      : undefined
                  }
                  tone={
                    slaAns && slaAns.noul >= 0.7
                      ? 'err'
                      : slaAns && slaAns.noul >= 0.4
                        ? 'warn'
                        : 'ok'
                  }
                />
                <MetricCard
                  label="P(Feed Degraded)"
                  value={feedAns ? `${(feedAns.noul * 100).toFixed(1)}%` : '—'}
                  sub={
                    feedAns
                      ? `Confidence ${(feedAns.confidence * 100).toFixed(1)}%`
                      : undefined
                  }
                  tone={feedAns && feedAns.noul >= 0.5 ? 'warn' : 'ok'}
                />
                <MetricCard
                  label="Top Routed Action"
                  value={
                    actionAns ? actionAns.choice.replace(/_/g, ' ') : '—'
                  }
                  sub={
                    actionAns
                      ? `Confidence ${(actionAns.confidence * 100).toFixed(1)}%`
                      : undefined
                  }
                  tone="pred"
                />
                <MetricCard
                  label="Severity Rubric Score"
                  value={severityAns ? `${severityAns.score.toFixed(2)} / 3.00` : '—'}
                  sub={
                    result.usage
                      ? `Out tokens: ${result.usage.total_output_tokens ?? 0}`
                      : undefined
                  }
                  tone={
                    severityAns && severityAns.score >= 2.2
                      ? 'err'
                      : severityAns && severityAns.score >= 1.3
                        ? 'warn'
                        : 'ok'
                  }
                />
              </div>

              <div className="grid-2">
                <Panel
                  title="Action Routing Probabilities (choice)"
                  subtitle="Calibrated probability mass across counter intervention classes"
                >
                  <HorizontalBarChart items={actionBars} />
                </Panel>

                <Panel
                  title="Ordered Congestion Rubric (score)"
                  subtitle="Probability distribution over levels 0–3"
                >
                  <HorizontalBarChart items={severityBars} />
                </Panel>
              </div>

              {customAns && (
                <Panel title="Custom Policy Check Output">
                  <div className="notice-box ok" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    <CheckCircle2 size={16} />
                    <span>
                      {customAns.type === 'noul' &&
                        `P(yes) = ${(customAns.noul * 100).toFixed(1)}% (confidence ${(customAns.confidence * 100).toFixed(1)}%)`}
                      {customAns.type === 'choice' &&
                        `Selected: ${customAns.choice} (confidence ${(customAns.confidence * 100).toFixed(1)}%)`}
                      {customAns.type === 'score' &&
                        `Expected Score: ${customAns.score.toFixed(2)} (confidence ${(customAns.confidence * 100).toFixed(1)}%)`}
                    </span>
                  </div>
                </Panel>
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
};
