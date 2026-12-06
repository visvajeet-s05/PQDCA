import React, { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  MessageSquare,
  Plus,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { HorizontalBarChart } from '../charts/InteractiveCharts';
import { MetricCard, PageHeader, Panel } from '../ui/Primitives';

interface StructuredDocAnalysis {
  summary: string;
  documentType: string;
  keyPoints: string[];
  extractedMetrics: Array<{ label: string; value: string; context: string }>;
  riskLevel: string;
  recommendedActions: string[];
}

interface CorpusItem {
  id: string;
  title: string;
  category: string;
  text: string;
}

interface SearchMatch {
  id: string;
  title: string;
  category: string;
  text: string;
  similarity: number;
}

const DEFAULT_SOP_CORPUS: CorpusItem[] = [
  {
    id: 'sop-peak-rush',
    title: 'SOP-101: Peak Rush Counter Opening Protocol',
    category: 'Playbook',
    text: 'When arrival rate lambda exceeds active service capacity c * mu for 3 consecutive minutes or M/M/c wait time breaches SLA, open standby counters incrementally until utilization rho drops below 0.85.',
  },
  {
    id: 'sop-occlusion',
    title: 'SOP-204: Occluded Camera & ABSTAIN Policy',
    category: 'Vision Reliability',
    text: 'If camera visibility drops below 50% reliability due to heavy crowd occlusion, glare, or motion blur, trigger ABSTAIN policy and require manual floor supervisor headcount verification before staffing changes.',
  },
  {
    id: 'sop-distancing',
    title: 'SOP-309: High-Density Social Distancing Spillover',
    category: 'Safety',
    text: 'When waiting-zone density creates physical proximity violations or overflows outside the designated queue ROI polygon, split the queue into parallel serpentine lanes and deploy floor marshals.',
  },
  {
    id: 'sop-pharmacy',
    title: 'SOP-412: Hospital & Pharmacy Priority Triage',
    category: 'Healthcare',
    text: 'Hospital outpatient and pharmacy queues require strict wait-time SLAs under 6 minutes for vulnerable patients, prioritizing dedicated fast-track express counters during morning clinic discharges.',
  },
  {
    id: 'sop-railway',
    title: 'SOP-518: Railway Concourse Surge Management',
    category: 'Transit',
    text: 'Before major train departures, pre-open ticket and security lanes 15 minutes prior to platform boarding waves to avoid entrance-line bottlenecks and gate spillover.',
  },
];

function inferMimeFromFilename(file: File): string {
  if (file.type) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.docx'))
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (lower.endsWith('.xlsx'))
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (lower.endsWith('.pptx'))
    return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  if (lower.endsWith('.csv')) return 'text/csv';
  if (lower.endsWith('.txt')) return 'text/plain';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'application/octet-stream';
}

export const DocAndSearchView: React.FC = () => {
  const { history } = useWorkspace();
  const [activeTab, setActiveTab] = useState<'docs' | 'search'>('docs');

  // --- Document Analysis State ---
  const [docFile, setDocFile] = useState<{
    name: string;
    mimeType: string;
    base64: string;
    sizeKb: number;
  } | null>(null);
  const [docLoading, setDocLoading] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [structuredResult, setStructuredResult] =
    useState<StructuredDocAnalysis | null>(null);
  const [qaQuestion, setQaQuestion] = useState('');
  const [qaLoading, setQaLoading] = useState(false);
  const [qaPairs, setQaPairs] = useState<Array<{ q: string; a: string }>>([]);

  // --- Multimodal Semantic Search State ---
  const [queryText, setQueryText] = useState(
    'severe crowd occlusion near entrance requiring manual verification'
  );
  const [queryMedia, setQueryMedia] = useState<{
    name: string;
    mimeType: string;
    base64: string;
  } | null>(null);
  const [customNotes, setCustomNotes] = useState<CorpusItem[]>([]);
  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [newNoteText, setNewNoteText] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchDimensions, setSearchDimensions] = useState<number | null>(null);
  const [matches, setMatches] = useState<SearchMatch[]>([]);

  const fullCorpus = useMemo<CorpusItem[]>(() => {
    const historyDocs: CorpusItem[] = history.slice(0, 12).map((h) => ({
      id: `hist-${h.id}`,
      title: `Session: ${h.sourceName} (${h.queueType})`,
      category: `History · ${h.policyTier}`,
      text: `${h.mode} observation at ${h.queueType}. Calibrated queue count ${h.calibratedCount.toFixed(1)} [${h.intervalLow}, ${h.intervalHigh}], wait time ${h.waitTimeMin.toFixed(1)} min, reliability ${Math.round(h.reliabilityScore * 100)}% (${h.visibilityCondition}). Decision: ${h.decisionTitle}.`,
    }));
    return [...DEFAULT_SOP_CORPUS, ...customNotes, ...historyDocs].slice(0, 24);
  }, [customNotes, history]);

  const handleDocUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      setDocError('File exceeds 20 MB limit.');
      return;
    }
    const mimeType = inferMimeFromFilename(file);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setDocFile({
          name: file.name,
          mimeType,
          base64: reader.result,
          sizeKb: Math.round(file.size / 1024),
        });
        setStructuredResult(null);
        setQaPairs([]);
        setDocError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const runStructuredDocAnalysis = async () => {
    if (!docFile || docLoading) return;
    setDocLoading(true);
    setDocError(null);
    try {
      const res = await fetch('/api/gemini/analyze-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: docFile.name,
          mimeType: docFile.mimeType,
          fileBase64: docFile.base64,
          mode: 'summary_structured',
        }),
      });
      const data = (await res.json()) as {
        structured?: StructuredDocAnalysis;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || `Document analysis failed (${res.status})`);
      }
      setStructuredResult(data.structured ?? null);
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Document analysis failed.');
    } finally {
      setDocLoading(false);
    }
  };

  const askDocumentQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docFile || !qaQuestion.trim() || qaLoading) return;
    const q = qaQuestion.trim();
    setQaLoading(true);
    setDocError(null);
    try {
      const res = await fetch('/api/gemini/analyze-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: docFile.name,
          mimeType: docFile.mimeType,
          fileBase64: docFile.base64,
          mode: 'qa',
          question: q,
        }),
      });
      const data = (await res.json()) as { answer?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error || `Document Q&A failed (${res.status})`);
      }
      setQaPairs((prev) => [...prev, { q, a: data.answer ?? '' }]);
      setQaQuestion('');
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Document Q&A failed.');
    } finally {
      setQaLoading(false);
    }
  };

  const handleQueryMediaUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 9 * 1024 * 1024) {
      setSearchError('Multimodal query attachment must be <= 9 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setQueryMedia({
          name: file.name,
          mimeType: file.type || 'image/png',
          base64: reader.result,
        });
        setSearchError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const addCustomCorpusNote = () => {
    if (!newNoteTitle.trim() || !newNoteText.trim()) return;
    setCustomNotes((prev) => [
      {
        id: `note-${Date.now()}`,
        title: newNoteTitle.trim(),
        category: 'Custom Note',
        text: newNoteText.trim(),
      },
      ...prev,
    ]);
    setNewNoteTitle('');
    setNewNoteText('');
  };

  const runSemanticSearch = async () => {
    if ((!queryText.trim() && !queryMedia) || searchLoading) return;
    setSearchLoading(true);
    setSearchError(null);
    try {
      const res = await fetch('/api/gemini/embed-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: {
            text: queryText.trim() || undefined,
            fileBase64: queryMedia?.base64,
            mimeType: queryMedia?.mimeType,
          },
          corpus: fullCorpus,
        }),
      });
      const data = (await res.json()) as {
        matches?: SearchMatch[];
        dimensions?: number;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || `Semantic search failed (${res.status})`);
      }
      setMatches(data.matches ?? []);
      setSearchDimensions(data.dimensions ?? null);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Semantic search failed.');
    } finally {
      setSearchLoading(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Documents & Multimodal Semantic Match"
        subtitle="Extract structured insights from PDF, Word, Excel, and PowerPoint files with gemini-4-hydrogen, or rank SOPs and session history via gemini-embedding-2 cosine similarity."
        actions={
          <div className="segmented-bar" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'docs'}
              className={`segmented-btn ${activeTab === 'docs' ? 'active' : ''}`}
              onClick={() => setActiveTab('docs')}
            >
              <FileSpreadsheet size={14} style={{ marginRight: 6 }} />
              Document Intelligence
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'search'}
              className={`segmented-btn ${activeTab === 'search' ? 'active' : ''}`}
              onClick={() => setActiveTab('search')}
            >
              <Search size={14} style={{ marginRight: 6 }} />
              Semantic Search &amp; Match
            </button>
          </div>
        }
      />

      {activeTab === 'docs' ? (
        <div className="split-sidebar-stage">
          <Panel
            title="Upload Document or Report"
            subtitle="Supports .pdf, .docx, .xlsx, .pptx, .csv, .txt, and images."
          >
            <div className="field-group">
              <label className="btn-secondary" style={{ cursor: 'pointer', width: '100%' }}>
                <Upload size={15} /> Select File (.pdf, .docx, .xlsx, .pptx)
                <input
                  type="file"
                  accept=".pdf,.docx,.xlsx,.pptx,.csv,.txt,.png,.jpg,.jpeg,.webp"
                  onChange={handleDocUpload}
                  style={{ display: 'none' }}
                />
              </label>
            </div>

            {docFile && (
              <div className="notice-box" style={{ marginBottom: 14 }}>
                <div style={{ fontWeight: 600 }}>{docFile.name}</div>
                <div className="mono-num" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {docFile.mimeType} · {docFile.sizeKb} KB
                </div>
              </div>
            )}

            <button
              type="button"
              className="btn-primary"
              style={{ width: '100%' }}
              disabled={!docFile || docLoading}
              onClick={() => void runStructuredDocAnalysis()}
            >
              <Sparkles size={15} />
              {docLoading ? 'Extracting Structured Findings...' : 'Analyze & Extract Data'}
            </button>

            <hr className="divider-line" />

            <form onSubmit={(e) => void askDocumentQuestion(e)}>
              <div className="field-group">
                <label className="field-label" htmlFor="doc-qa-input">
                  Ask Grounded Question About File
                </label>
                <textarea
                  id="doc-qa-input"
                  className="input-control"
                  rows={3}
                  placeholder="e.g., Which counter hours had the highest SLA violations or staffing shortfall?"
                  value={qaQuestion}
                  onChange={(e) => setQaQuestion(e.target.value)}
                />
              </div>
              <button
                type="submit"
                className="btn-secondary"
                style={{ width: '100%' }}
                disabled={!docFile || !qaQuestion.trim() || qaLoading}
              >
                <MessageSquare size={14} />
                {qaLoading ? 'Answering...' : 'Ask File Q&A'}
              </button>
            </form>
          </Panel>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {docError && <div className="notice-box err">{docError}</div>}

            {!structuredResult && qaPairs.length === 0 ? (
              <Panel
                title="Document Extraction Workspace"
                subtitle="Upload any operational spreadsheet, staffing deck, SOP PDF, or audit report."
              >
                <div className="notice-box">
                  <FileText size={15} style={{ verticalAlign: 'text-bottom', marginRight: 8 }} />
                  Uploaded `.docx`, `.xlsx`, and `.pptx` archives are parsed server-side alongside native PDF and image understanding using{' '}
                  <span className="mono-num">gemini-4-hydrogen</span>.
                </div>
              </Panel>
            ) : (
              <>
                {structuredResult && (
                  <>
                    <div className="kpi-grid-4">
                      <MetricCard
                        label="Document Type"
                        value={structuredResult.documentType || 'Report'}
                      />
                      <MetricCard
                        label="Operational Risk"
                        value={structuredResult.riskLevel || 'Unspecified'}
                        tone={
                          /critical|high/i.test(structuredResult.riskLevel)
                            ? 'err'
                            : /moderate|medium/i.test(structuredResult.riskLevel)
                              ? 'warn'
                              : 'ok'
                        }
                      />
                      <MetricCard
                        label="Key Takeaways"
                        value={String(structuredResult.keyPoints.length)}
                        tone="pred"
                      />
                      <MetricCard
                        label="Extracted KPIs"
                        value={String(structuredResult.extractedMetrics.length)}
                      />
                    </div>

                    <Panel title="Executive Summary & Key Points">
                      <p style={{ margin: '0 0 12px', color: 'var(--text-primary)' }}>
                        {structuredResult.summary}
                      </p>
                      <ul style={{ margin: 0, paddingLeft: 20, color: 'var(--text-secondary)' }}>
                        {structuredResult.keyPoints.map((kp, i) => (
                          <li key={i} style={{ marginBottom: 6 }}>
                            {kp}
                          </li>
                        ))}
                      </ul>
                    </Panel>

                    {structuredResult.extractedMetrics.length > 0 && (
                      <Panel title="Extracted Structured Metrics">
                        <div className="data-table-wrap">
                          <table className="data-table">
                            <thead>
                              <tr>
                                <th>Metric</th>
                                <th>Value</th>
                                <th>Context</th>
                              </tr>
                            </thead>
                            <tbody>
                              {structuredResult.extractedMetrics.map((m, idx) => (
                                <tr key={idx}>
                                  <td style={{ fontWeight: 600 }}>{m.label}</td>
                                  <td className="mono-num">{m.value}</td>
                                  <td style={{ color: 'var(--text-secondary)' }}>{m.context}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </Panel>
                    )}

                    {structuredResult.recommendedActions.length > 0 && (
                      <Panel title="Recommended Operational Actions">
                        <ul style={{ margin: 0, paddingLeft: 20, color: 'var(--text-primary)' }}>
                          {structuredResult.recommendedActions.map((act, i) => (
                            <li key={i} style={{ marginBottom: 6 }}>
                              {act}
                            </li>
                          ))}
                        </ul>
                      </Panel>
                    )}
                  </>
                )}

                {qaPairs.length > 0 && (
                  <Panel title="Grounded Document Q&A">
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      {qaPairs.map((item, idx) => (
                        <div
                          key={idx}
                          style={{
                            padding: '10px 12px',
                            background: 'var(--bg-secondary)',
                            border: '1px solid var(--border-hairline)',
                            borderRadius: 'var(--radius-control)',
                          }}
                        >
                          <div style={{ fontWeight: 600, color: 'var(--accent)', marginBottom: 4 }}>
                            Q: {item.q}
                          </div>
                          <div style={{ whiteSpace: 'pre-wrap', fontSize: 13.5 }}>
                            {item.a}
                          </div>
                        </div>
                      ))}
                    </div>
                  </Panel>
                )}
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="split-sidebar-stage">
          <Panel
            title="Multimodal Query (gemini-embedding-2)"
            subtitle={`Ranks ${fullCorpus.length} SOP playbooks, custom notes, and persisted sessions by cosine similarity.`}
          >
            <div className="field-group">
              <label className="field-label" htmlFor="embed-query-text">
                Text Query
              </label>
              <textarea
                id="embed-query-text"
                className="input-control"
                rows={3}
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="Describe queue condition, incident, or operational symptom..."
              />
            </div>

            <div className="field-group">
              <span className="field-label">Optional Image or Audio Query</span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <label className="btn-secondary" style={{ cursor: 'pointer' }}>
                  <Upload size={14} /> {queryMedia ? 'Replace Media' : 'Attach Image/Audio'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,audio/mpeg,audio/mp3,audio/wav,audio/ogg,audio/webm"
                    onChange={handleQueryMediaUpload}
                    style={{ display: 'none' }}
                  />
                </label>
                {queryMedia && (
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => setQueryMedia(null)}
                  >
                    Remove ({queryMedia.name})
                  </button>
                )}
              </div>
            </div>

            <button
              type="button"
              className="btn-primary"
              style={{ width: '100%' }}
              disabled={searchLoading || (!queryText.trim() && !queryMedia)}
              onClick={() => void runSemanticSearch()}
            >
              <Search size={15} />
              {searchLoading ? 'Computing Embeddings...' : 'Rank Semantic Matches'}
            </button>

            <hr className="divider-line" />

            <div className="field-group">
              <label className="field-label" htmlFor="new-note-title">
                Add Custom Note to Search Corpus
              </label>
              <input
                id="new-note-title"
                type="text"
                className="input-control"
                placeholder="Note title..."
                value={newNoteTitle}
                onChange={(e) => setNewNoteTitle(e.target.value)}
                style={{ marginBottom: 6 }}
              />
              <textarea
                className="input-control"
                rows={2}
                placeholder="Incident or operational rule details..."
                value={newNoteText}
                onChange={(e) => setNewNoteText(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn-secondary"
              style={{ width: '100%' }}
              disabled={!newNoteTitle.trim() || !newNoteText.trim()}
              onClick={addCustomCorpusNote}
            >
              <Plus size={14} /> Add Note ({customNotes.length} added)
            </button>
          </Panel>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {searchError && <div className="notice-box err">{searchError}</div>}

            {matches.length === 0 ? (
              <Panel
                title="Semantic Ranking Results"
                subtitle="Enter a query (text, image, or audio) and click 'Rank Semantic Matches'."
              >
                <div className="notice-box">
                  Uses <span className="mono-num">gemini-embedding-2</span> to map text, images,
                  audio clips, SOPs, and session observations into a unified vector space and rank
                  matches by exact cosine similarity.
                </div>
              </Panel>
            ) : (
              <>
                <Panel
                  title="Cosine Similarity Rankings"
                  subtitle={
                    searchDimensions
                      ? `Embedding vector dimensions: ${searchDimensions} · Top ${matches.length} ranked entries`
                      : undefined
                  }
                >
                  <HorizontalBarChart
                    items={matches.slice(0, 8).map((m, i) => ({
                      label: `${m.title} (${m.category})`,
                      value: Math.max(0, m.similarity * 100),
                      displayValue: `${(m.similarity * 100).toFixed(1)}%`,
                      highlight: i === 0,
                      tone: i === 0 ? 'accent' : 'secondary',
                    }))}
                  />
                </Panel>

                <Panel title="Matched Playbooks & Session Records">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {matches.map((m, idx) => (
                      <div
                        key={m.id}
                        style={{
                          padding: '11px 13px',
                          background: 'var(--bg-secondary)',
                          border: `1px solid ${idx === 0 ? 'var(--border-accent)' : 'var(--border-hairline)'}`,
                          borderRadius: 'var(--radius-control)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 4,
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            gap: 8,
                            alignItems: 'center',
                          }}
                        >
                          <strong style={{ fontSize: 13.5 }}>{m.title}</strong>
                          <span className="mono-num status-ok" style={{ fontSize: 12.5 }}>
                            {(m.similarity * 100).toFixed(1)}% match
                          </span>
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {m.category}
                        </div>
                        <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                          {m.text}
                        </div>
                      </div>
                    ))}
                  </div>
                </Panel>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
};
