import { GoogleGenAI, Type, type Content, type Part } from '@google/genai';
import express, { type Request, type Response, type Router } from 'express';
import { extractOoxmlText, isOoxmlMime } from './ooxmlParser.ts';

const ALLOWED_CHAT_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
]);

const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/csv',
  'text/plain',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

const ALLOWED_EMBED_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
  'audio/webm',
]);

const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
]);

const MAX_INLINE_BYTES = 10 * 1024 * 1024;
const MAX_UPLOAD_BYTES = 22 * 1024 * 1024;

let cachedKey = '';
let cachedAi: GoogleGenAI | null = null;
let cachedDecisionsAi: GoogleGenAI | null = null;

function getClients(): { ai: GoogleGenAI; decisionsAi: GoogleGenAI } {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured in Settings > Secrets.'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }
  if (!cachedAi || !cachedDecisionsAi || cachedKey !== apiKey) {
    cachedKey = apiKey;
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedDecisionsAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return { ai: cachedAi, decisionsAi: cachedDecisionsAi };
}

function stripDataUrlPrefix(b64: string): string {
  const idx = b64.indexOf(',');
  if (b64.startsWith('data:') && idx !== -1) {
    return b64.slice(idx + 1).trim();
  }
  return b64.trim();
}

function safeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      return u.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function formatError(err: unknown): { status: number; message: string } {
  if (err && typeof err === 'object') {
    const anyErr = err as {
      statusCode?: number;
      status?: number;
      message?: string;
    };
    const status =
      typeof anyErr.statusCode === 'number'
        ? anyErr.statusCode
        : typeof anyErr.status === 'number' && anyErr.status >= 400 && anyErr.status < 600
          ? anyErr.status
          : 500;
    const message =
      typeof anyErr.message === 'string' && anyErr.message.trim()
        ? anyErr.message
        : 'Gemini request failed.';
    return { status, message };
  }
  return { status: 500, message: 'Unexpected Gemini server error.' };
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom > 0 ? dot / denom : 0;
}

export function createGeminiRouter(): Router {
  const router = express.Router();
  router.use(express.json({ limit: '32mb' }));

  // 1. Multi-turn Gemini Chatbot (Free-tier models + optional Google Search grounding)
  router.post('/chat', async (req: Request, res: Response) => {
    try {
      const { ai } = getClients();
      const body = req.body as {
        model?: unknown;
        systemInstruction?: unknown;
        messages?: unknown;
        useWebSearch?: unknown;
      };

      const model =
        typeof body.model === 'string' ? body.model.trim() : 'gemini-4-hydrogen';
      if (!ALLOWED_CHAT_MODELS.has(model)) {
        res.status(400).json({
          error: `Unsupported model "${model}". Allowed free-tier models: gemini-4-hydrogen, gemini-3.1-flash-lite.`,
        });
        return;
      }

      if (!Array.isArray(body.messages) || body.messages.length === 0) {
        res.status(400).json({ error: 'messages must be a non-empty array.' });
        return;
      }
      if (body.messages.length > 50) {
        res.status(400).json({ error: 'Conversation exceeds maximum 50 turns per request.' });
        return;
      }

      const normalized: Array<{ role: 'user' | 'model'; text: string }> = [];
      for (const item of body.messages) {
        if (!item || typeof item !== 'object') {
          res.status(400).json({ error: 'Invalid message entry.' });
          return;
        }
        const m = item as { role?: unknown; text?: unknown };
        if (m.role !== 'user' && m.role !== 'model') {
          res.status(400).json({ error: 'Message role must be "user" or "model".' });
          return;
        }
        if (typeof m.text !== 'string' || !m.text.trim()) {
          res.status(400).json({ error: 'Message text must be non-empty.' });
          return;
        }
        if (m.text.length > 16000) {
          res.status(400).json({ error: 'Single message exceeds 16,000 characters.' });
          return;
        }
        const trimmed = m.text.trim();
        const prev = normalized[normalized.length - 1];
        if (prev && prev.role === m.role) {
          prev.text = `${prev.text}\n\n${trimmed}`;
        } else {
          normalized.push({ role: m.role, text: trimmed });
        }
      }

      while (normalized.length > 0 && normalized[0].role === 'model') {
        normalized.shift();
      }
      if (
        normalized.length === 0 ||
        normalized[normalized.length - 1].role !== 'user'
      ) {
        res.status(400).json({ error: 'The latest turn must be a user message.' });
        return;
      }

      const latestUserMessage = normalized[normalized.length - 1].text;
      const history: Content[] = normalized.slice(0, -1).map((m) => ({
        role: m.role,
        parts: [{ text: m.text }],
      }));

      const systemInstruction =
        typeof body.systemInstruction === 'string' && body.systemInstruction.trim()
          ? body.systemInstruction.trim().slice(0, 6000)
          : 'You are an operations research and computer-vision queue analyst for Smart-PQTADA 2.0. Provide concise, actionable, mathematically grounded guidance.';

      const useWebSearch = Boolean(body.useWebSearch);

      const chat = ai.chats.create({
        model,
        history,
        config: {
          systemInstruction,
          ...(useWebSearch ? { tools: [{ googleSearch: {} }] } : {}),
        },
      });

      const response = await chat.sendMessage({
        message: latestUserMessage,
      });

      const rawChunks =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const groundingSources: Array<{ title: string; uri: string }> = [];
      for (const ch of rawChunks) {
        const web = ch?.web;
        const uri = safeHttpUrl(web?.uri);
        if (uri) {
          groundingSources.push({
            title:
              typeof web?.title === 'string' && web.title.trim()
                ? web.title.trim()
                : uri,
            uri,
          });
        }
      }

      res.json({
        reply: response.text ?? '',
        model,
        groundingSources,
      });
    } catch (err) {
      const { status, message } = formatError(err);
      res.status(status).json({ error: message });
    }
  });

  // 2. Calibrated Sort, Score & Decide (gemini-decision-1 via v1beta decisions.create)
  router.post('/decisions', async (req: Request, res: Response) => {
    try {
      const { decisionsAi } = getClients();
      const body = req.body as {
        inputText?: unknown;
        imageBase64?: unknown;
        imageMimeType?: unknown;
        customQuestion?: {
          type?: unknown;
          instructions?: unknown;
          criteria?: unknown;
        };
      };

      if (typeof body.inputText !== 'string' || !body.inputText.trim()) {
        res.status(400).json({ error: 'inputText is required and cannot be empty.' });
        return;
      }
      if (body.inputText.length > 40000) {
        res.status(400).json({ error: 'inputText exceeds 40,000 characters.' });
        return;
      }

      const input: Array<Record<string, unknown>> = [
        { type: 'text', text: body.inputText.trim() },
      ];

      if (typeof body.imageBase64 === 'string' && body.imageBase64.trim()) {
        const mime =
          typeof body.imageMimeType === 'string'
            ? body.imageMimeType.trim()
            : 'image/jpeg';
        if (!ALLOWED_IMAGE_MIMES.has(mime)) {
          res.status(400).json({
            error: 'Optional decision image must be image/png, image/jpeg, or image/webp.',
          });
          return;
        }
        const cleanB64 = stripDataUrlPrefix(body.imageBase64);
        const bytes = Buffer.from(cleanB64, 'base64');
        if (bytes.length === 0 || bytes.length > 15 * 1024 * 1024) {
          res.status(400).json({ error: 'Decision image must be between 1 B and 15 MB.' });
          return;
        }
        input.push({
          type: 'image',
          data: cleanB64,
          mime_type: mime,
          resolution: 'low',
        });
      }

      const questions: Record<string, Record<string, unknown>> = {
        sla_breach_risk: {
          type: 'noul',
          instructions:
            'Does the operational telemetry or scenario describe an active or imminent SLA wait-time breach or severe backlog?',
          criteria: {
            true_description:
              'Wait time exceeds SLA, saturation ratio rho >= 0.90, or queue length is rapidly growing beyond capacity.',
            false_description:
              'Queue wait time and utilization remain comfortably within SLA and capacity limits.',
          },
        },
        feed_degraded: {
          type: 'noul',
          instructions:
            'Is there evidence of visual occlusion, poor lighting, sensor ambiguity, or low reliability requiring cautious human review?',
          criteria: {
            true_description:
              'Low visibility/reliability score, heavy crowd occlusion, or ambiguous camera evidence.',
            false_description:
              'Clear sightlines and reliable vision/telemetry measurements.',
          },
        },
        recommended_action: {
          type: 'choice',
          instructions:
            'Which operational counter action is best supported by the queue state and sensor reliability?',
          criteria: {
            hold_current:
              'Keep active counters unchanged because arrival rate matches service capacity.',
            human_review:
              'Defer automation and escalate to a human supervisor due to degraded camera reliability or conflicting signals.',
            open_counter:
              'Open one or more standby counters to absorb excessive waiting load and reduce SLA breach risk.',
            other:
              'Non-standard or specialized intervention outside standard counter adjustment.',
            rebalance_flow:
              'Redirect traffic or split lanes without adding staffed counters.',
          },
        },
        congestion_severity: {
          type: 'score',
          instructions:
            'Rate overall queue congestion and operational urgency on the 4-level ordered rubric.',
          criteria: [
            'Level 0: Free flow, minimal waiting, and stable capacity headroom.',
            'Level 1: Moderate queue buildup still within SLA tolerance.',
            'Level 2: High queue pressure approaching SLA threshold or saturation.',
            'Level 3: Critical congestion, SLA breach, or unsafe crowding requiring immediate action.',
          ],
        },
      };

      if (body.customQuestion && typeof body.customQuestion === 'object') {
        const cq = body.customQuestion;
        if (
          typeof cq.instructions === 'string' &&
          cq.instructions.trim() &&
          (cq.type === 'noul' || cq.type === 'choice' || cq.type === 'score')
        ) {
          const instr = cq.instructions.trim().slice(0, 1200);
          if (cq.type === 'noul') {
            questions.custom_check = {
              type: 'noul',
              instructions: instr,
            };
          } else if (
            cq.type === 'score' &&
            Array.isArray(cq.criteria) &&
            cq.criteria.length >= 2 &&
            cq.criteria.length <= 10 &&
            cq.criteria.every((c) => typeof c === 'string' && c.trim().length > 0)
          ) {
            questions.custom_check = {
              type: 'score',
              instructions: instr,
              criteria: cq.criteria.map((c: string) => c.trim()),
            };
          } else if (
            cq.type === 'choice' &&
            cq.criteria &&
            typeof cq.criteria === 'object' &&
            !Array.isArray(cq.criteria)
          ) {
            const entries = Object.entries(cq.criteria as Record<string, unknown>).filter(
              ([k, v]) => /^[A-Za-z0-9_-]{1,40}$/.test(k) && typeof v === 'string'
            );
            if (entries.length >= 2 && entries.length <= 20) {
              questions.custom_check = {
                type: 'choice',
                instructions: instr,
                criteria: Object.fromEntries(entries),
              };
            }
          }
        }
      }

      const result = await decisionsAi.decisions.create({
        model: 'gemini-decision-1',
        input: input as unknown as never,
        questions: questions as unknown as never,
      });

      if (!result.answers) {
        res.status(400).json({
          error: 'Decision evaluation returned no answers (input may have triggered safety filtering).',
          promptFeedback: (result as unknown as { prompt_feedback?: unknown }).prompt_feedback ?? null,
        });
        return;
      }

      res.json({
        model: 'gemini-decision-1',
        answers: result.answers,
        usage: result.usage ?? null,
      });
    } catch (err) {
      const { status, message } = formatError(err);
      res.status(status).json({ error: message });
    }
  });

  // 3. Document & File Analysis (PDF, DOCX, XLSX, PPTX, CSV, TXT, Images via gemini-4-hydrogen)
  router.post('/analyze-file', async (req: Request, res: Response) => {
    let uploadedFileName: string | null = null;
    try {
      const { ai } = getClients();
      const body = req.body as {
        fileName?: unknown;
        mimeType?: unknown;
        fileBase64?: unknown;
        mode?: unknown;
        question?: unknown;
      };

      const fileName =
        typeof body.fileName === 'string' && body.fileName.trim()
          ? body.fileName.trim().slice(0, 180)
          : 'uploaded-document';
      const mimeType =
        typeof body.mimeType === 'string' ? body.mimeType.trim() : '';
      if (!ALLOWED_DOC_MIMES.has(mimeType)) {
        res.status(400).json({
          error:
            'Unsupported file MIME type. Allowed: .pdf, .docx, .xlsx, .pptx, .csv, .txt, .png, .jpg, .webp.',
        });
        return;
      }

      if (typeof body.fileBase64 !== 'string' || !body.fileBase64.trim()) {
        res.status(400).json({ error: 'fileBase64 is required.' });
        return;
      }

      const cleanB64 = stripDataUrlPrefix(body.fileBase64);
      const buffer = Buffer.from(cleanB64, 'base64');
      if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
        res.status(400).json({
          error: 'File must be non-empty and at most 22 MB.',
        });
        return;
      }

      const mode = body.mode === 'qa' ? 'qa' : 'summary_structured';
      const question =
        typeof body.question === 'string' ? body.question.trim().slice(0, 4000) : '';
      if (mode === 'qa' && !question) {
        res.status(400).json({ error: 'A question is required in Q&A mode.' });
        return;
      }

      const contentParts: Part[] = [];

      if (isOoxmlMime(mimeType)) {
        const extractedText = extractOoxmlText(buffer, mimeType, fileName);
        contentParts.push({
          text: `Extracted content from "${fileName}":\n\n${extractedText}`,
        });
      } else if (mimeType === 'text/plain' || mimeType === 'text/csv') {
        const textBody = buffer.toString('utf8').slice(0, 120000);
        contentParts.push({
          text: `File "${fileName}" (${mimeType}):\n\n${textBody}`,
        });
      } else if (buffer.length > MAX_INLINE_BYTES) {
        const uploaded = await ai.files.upload({
          file: new Blob([buffer], { type: mimeType }),
          config: { mimeType, displayName: fileName },
        });
        uploadedFileName = uploaded.name ?? null;
        if (!uploaded.uri) {
          throw new Error('File upload succeeded without a URI.');
        }
        contentParts.push({
          fileData: {
            fileUri: uploaded.uri,
            mimeType: uploaded.mimeType ?? mimeType,
          },
        });
      } else {
        contentParts.push({
          inlineData: {
            mimeType,
            data: cleanB64,
          },
        });
      }

      if (mode === 'summary_structured') {
        contentParts.push({
          text:
            'Analyze the provided document thoroughly. Summarize its purpose, list key findings, extract concrete quantitative metrics/KPIs if present, classify operational risk level (Low, Moderate, High, or Critical), and list actionable recommendations.',
        });

        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: { parts: contentParts },
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: { type: Type.STRING },
                documentType: { type: Type.STRING },
                keyPoints: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                extractedMetrics: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      label: { type: Type.STRING },
                      value: { type: Type.STRING },
                      context: { type: Type.STRING },
                    },
                    required: ['label', 'value', 'context'],
                  },
                },
                riskLevel: { type: Type.STRING },
                recommendedActions: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: [
                'summary',
                'documentType',
                'keyPoints',
                'extractedMetrics',
                'riskLevel',
                'recommendedActions',
              ],
            },
          },
        });

        const parsed = JSON.parse((response.text ?? '{}').trim());
        res.json({
          mode: 'summary_structured',
          model: 'gemini-4-hydrogen',
          fileName,
          structured: parsed,
        });
        return;
      }

      contentParts.push({
        text: `Answer the user's question strictly grounded in the uploaded file "${fileName}". Cite concrete figures, sections, slides, or rows from the document when available.\n\nQuestion: ${question}`,
      });

      const qaResponse = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts: contentParts },
      });

      res.json({
        mode: 'qa',
        model: 'gemini-4-hydrogen',
        fileName,
        answer: qaResponse.text ?? '',
      });
    } catch (err) {
      const { status, message } = formatError(err);
      res.status(status).json({ error: message });
    } finally {
      if (uploadedFileName) {
        try {
          const { ai } = getClients();
          await ai.files.delete({ name: uploadedFileName });
        } catch {
          // Best-effort cleanup
        }
      }
    }
  });

  // 4. Multimodal Semantic Search & Match (gemini-embedding-2)
  router.post('/embed-search', async (req: Request, res: Response) => {
    try {
      const { ai } = getClients();
      const body = req.body as {
        query?: {
          text?: unknown;
          fileBase64?: unknown;
          mimeType?: unknown;
        };
        corpus?: Array<{
          id?: unknown;
          title?: unknown;
          category?: unknown;
          text?: unknown;
          fileBase64?: unknown;
          mimeType?: unknown;
        }>;
      };

      const queryObj = body.query;
      if (!queryObj || typeof queryObj !== 'object') {
        res.status(400).json({ error: 'query object is required.' });
        return;
      }

      const buildEmbeddingParts = (item: {
        text?: unknown;
        fileBase64?: unknown;
        mimeType?: unknown;
      }): Array<string | { inlineData: { data: string; mimeType: string } }> => {
        const parts: Array<
          string | { inlineData: { data: string; mimeType: string } }
        > = [];
        if (typeof item.text === 'string' && item.text.trim()) {
          parts.push(item.text.trim().slice(0, 8000));
        }
        if (typeof item.fileBase64 === 'string' && item.fileBase64.trim()) {
          const mime =
            typeof item.mimeType === 'string' ? item.mimeType.trim() : '';
          if (!ALLOWED_EMBED_MIMES.has(mime)) {
            const err = new Error(
              `Unsupported multimodal embedding MIME type "${mime}". Allowed: PNG, JPEG, WEBP, MP3/MPEG, WAV, OGG, WEBM.`
            ) as Error & { statusCode?: number };
            err.statusCode = 400;
            throw err;
          }
          const cleanB64 = stripDataUrlPrefix(item.fileBase64);
          const bytes = Buffer.from(cleanB64, 'base64');
          if (bytes.length === 0 || bytes.length > 10 * 1024 * 1024) {
            const err = new Error(
              'Multimodal attachment for embedding must be <= 10 MB.'
            ) as Error & { statusCode?: number };
            err.statusCode = 400;
            throw err;
          }
          parts.push({
            inlineData: {
              data: cleanB64,
              mimeType: mime,
            },
          });
        }
        return parts;
      };

      const queryParts = buildEmbeddingParts(queryObj);
      if (queryParts.length === 0) {
        res.status(400).json({
          error: 'Provide search query text and/or an image/audio file.',
        });
        return;
      }

      if (!Array.isArray(body.corpus) || body.corpus.length === 0) {
        res.status(400).json({ error: 'corpus must contain at least 1 item.' });
        return;
      }
      if (body.corpus.length > 24) {
        res.status(400).json({ error: 'corpus is capped at 24 items per search call.' });
        return;
      }

      const validCorpus: Array<{
        id: string;
        title: string;
        category: string;
        text: string;
        parts: Array<string | { inlineData: { data: string; mimeType: string } }>;
      }> = [];

      for (let i = 0; i < body.corpus.length; i++) {
        const entry = body.corpus[i];
        if (!entry || typeof entry !== 'object') continue;
        const parts = buildEmbeddingParts(entry);
        if (parts.length === 0) continue;
        validCorpus.push({
          id:
            typeof entry.id === 'string' && entry.id.trim()
              ? entry.id.trim()
              : `item-${i}`,
          title:
            typeof entry.title === 'string' && entry.title.trim()
              ? entry.title.trim().slice(0, 140)
              : `Entry ${i + 1}`,
          category:
            typeof entry.category === 'string' && entry.category.trim()
              ? entry.category.trim().slice(0, 60)
              : 'General',
          text: typeof entry.text === 'string' ? entry.text.trim() : '',
          parts,
        });
      }

      if (validCorpus.length === 0) {
        res.status(400).json({ error: 'No valid corpus entries to embed.' });
        return;
      }

      const embedOne = async (
        contents: Array<string | { inlineData: { data: string; mimeType: string } }>
      ): Promise<number[]> => {
        const result = await ai.models.embedContent({
          model: 'gemini-embedding-2',
          contents,
        });
        const values = result.embeddings?.[0]?.values;
        if (!Array.isArray(values) || values.length === 0) {
          throw new Error('gemini-embedding-2 returned an empty embedding vector.');
        }
        return values;
      };

      const queryVector = await embedOne(queryParts);
      const corpusVectors = await Promise.all(
        validCorpus.map((c) => embedOne(c.parts))
      );

      const matches = validCorpus
        .map((c, idx) => ({
          id: c.id,
          title: c.title,
          category: c.category,
          text: c.text,
          similarity: cosineSimilarity(queryVector, corpusVectors[idx]),
        }))
        .sort((a, b) => b.similarity - a.similarity);

      res.json({
        model: 'gemini-embedding-2',
        dimensions: queryVector.length,
        matches,
      });
    } catch (err) {
      const { status, message } = formatError(err);
      res.status(status).json({ error: message });
    }
  });

  return router;
}
