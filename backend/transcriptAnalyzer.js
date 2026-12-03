/**
 * backend/transcriptAnalyzer.js
 * Maps a Whisper video/audio transcript to SDLC or AMS assessment questions (L0–L5)
 * and computes domain scores and overallScore using the same formula as the UI.
 */

const KNOWN_AI_TOOLS = [
  'GitHub Copilot',
  'ChatGPT',
  'Claude',
  'Gemini',
  'Cursor',
  'Windsurf',
  'Cline',
  'Continue.dev',
  'Aider',
  'Tabnine',
  'Codeium',
  'Amazon CodeWhisperer',
  'Amazon Q',
  'Devin',
  'SWE-agent',
  'OpenHands',
  'LangGraph',
  'CrewAI',
  'AutoGen',
  'Semantic Kernel',
  'LlamaIndex',
  'ServiceNow',
  'PagerDuty',
  'Datadog',
  'Dynatrace',
  'Jira',
  'Whisper',
  'Ollama',
];

function extractToolsMentioned(text) {
  if (!text) return [];
  const lower = text.toLowerCase();
  return KNOWN_AI_TOOLS.filter((tool) => lower.includes(tool.toLowerCase()));
}

function clampWords(text, maxWords = 85) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return words.join(' ');
  return words.slice(0, maxWords).join(' ') + '...';
}

function stripCodeFences(text) {
  let cleaned = String(text || '').trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```[a-zA-Z0-9_-]*\n?/, '').replace(/```$/, '').trim();
  }
  return cleaned;
}

function buildTranscriptMappingPrompt(framework, fwCfg, questions, transcript) {
  const questionList = questions.map((q) => ({
    questionId: q.id,
    area: q.area,
    subArea: q.subArea,
    practice: q.practice,
    questionText: q.questionText,
  }));

  return [
    `You are an expert ${fwCfg.label} (${framework}) AI Maturity Assessor.`,
    'Analyze the following walkthrough video transcript and evaluate EVERY question listed below on the L0–L5 AI Maturity Scale.',
    '',
    'Maturity Scale Rubric:',
    '- 0 (L0 Traditional): Entirely manual workflows; no AI usage or automation evidenced for this practice.',
    '- 1 (L1 Assisted/Tool): Basic ad-hoc AI assistance (chat prompts, inline autocomplete, basic Q&A).',
    '- 2 (L2 Delegated/Assistant): AI copilots/assistants delegated discrete tasks (drafting specs, PR reviews, test generation, triage suggestions) with human supervision.',
    '- 3 (L3 Supervised Agent): Multi-step AI agents or automated workflows orchestrating tasks with human approval gates.',
    '- 4 (L4 Autonomous Workforce): Long-running autonomous agents with safety nets, structured evals, and rollback protection.',
    '- 5 (L5 Agentic Enterprise): Self-healing, self-optimizing, fully autonomous end-to-end production pipelines.',
    '',
    'Instructions:',
    '- Map the transcript evidence to EVERY questionId in the list.',
    '- Assign an integer level 0..5 based on what the speaker demonstrates or states.',
    '- If a specific practice is not mentioned in the video, assign 0 (or 1 only if the video clearly states broad baseline AI tool usage across the team) and note that it was not explicitly covered.',
    '- List any concrete AI tools mentioned for that practice in toolsUsed (empty array [] if none).',
    '- Write a concise 1-sentence practiceDescription citing the transcript evidence (max 40 words).',
    '- Return ONLY a single valid JSON object (no markdown, no prose outside JSON).',
    '',
    'Required JSON format:',
    '{',
    '  "answers": [',
    '    { "questionId": 1, "level": 2, "toolsUsed": ["GitHub Copilot"], "practiceDescription": "Video describes using AI copilot for code generation and PR reviews." }',
    '  ]',
    '}',
    '',
    `Questions (${questionList.length} total):`,
    JSON.stringify(questionList),
    '',
    'Video Transcript:',
    transcript.slice(0, 24000),
  ].join('\n');
}

async function callGeminiJson(prompt, settings) {
  const apiKey = (settings?.apiKeys?.gemini || process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'AIza...') return null;

  const base = (settings?.apiEndpoints?.gemini || 'https://generativelanguage.googleapis.com')
    .trim()
    .replace(/\/$/, '');
  const models = ['gemini-2.5-flash', 'gemini-2.0-flash'];

  for (const model of models) {
    try {
      const res = await fetch(`${base}/v1beta/models/${model}:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
          },
        }),
        signal: AbortSignal.timeout(60000),
      });
      if (!res.ok) {
        console.warn(`[TranscriptMapper] Gemini ${model} status ${res.status}`);
        continue;
      }
      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (text) return { text, model: `gemini:${model}` };
    } catch (err) {
      console.warn(`[TranscriptMapper] Gemini ${model} error:`, err.message);
    }
  }
  return null;
}

async function callGroqJson(prompt) {
  const apiKey = (process.env.GROQ_API_KEY || '').trim();
  if (!apiKey || apiKey === 'gsk_...') return null;

  const model = (process.env.GROQ_LLM_MODEL || 'llama-3.3-70b-versatile').trim();
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.1,
        max_tokens: 4096,
        response_format: { type: 'json_object' },
      }),
      signal: AbortSignal.timeout(60000),
    });
    if (!res.ok) {
      console.warn(`[TranscriptMapper] Groq LLM status ${res.status}`);
      return null;
    }
    const data = await res.json();
    const text = data.choices?.[0]?.message?.content?.trim();
    if (text) return { text, model: `groq:${model}` };
  } catch (err) {
    console.warn('[TranscriptMapper] Groq LLM error:', err.message);
  }
  return null;
}

async function callOpenAIJson(prompt, settings) {
  const apiKey = (settings?.apiKeys?.openai || process.env.OPENAI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'sk-...') return null;

  const url = (settings?.apiEndpoints?.openai || 'https://api.openai.com/v1/chat/completions').trim();
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.1,
        max_tokens: 4096,
        response_format: { type: 'json_object' },
      }),
      signal: AbortSignal.timeout(60000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text = data.choices?.[0]?.message?.content?.trim();
    if (text) return { text, model: 'openai:gpt-4o-mini' };
  } catch (err) {
    console.warn('[TranscriptMapper] OpenAI error:', err.message);
  }
  return null;
}

function scoreQuestionHeuristic(question, transcript) {
  const text = String(transcript || '');
  const lower = text.toLowerCase();
  const keywords = `${question.area} ${question.subArea} ${question.practice}`
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4);

  const matched = keywords.filter((kw) => lower.includes(kw));
  const toolsMentioned = extractToolsMentioned(text);

  if (matched.length === 0) {
    return {
      level: 0,
      toolsUsed: [],
      practiceDescription: 'Not explicitly evidenced in the uploaded walkthrough video.',
    };
  }

  let level = 1;
  if (/(self-healing|fully autonomous|agentic enterprise|zero-touch)/i.test(lower)) level = 5;
  else if (/(autonomous|rollback protection|structured eval|multi-day agent)/i.test(lower)) level = 4;
  else if (/(agent|orchestrat|approval gate|multi-step)/i.test(lower)) level = 3;
  else if (/(copilot|automat|generat|pipeline|triage|review)/i.test(lower)) level = 2;

  return {
    level,
    toolsUsed: toolsMentioned.slice(0, 4),
    practiceDescription: clampWords(
      `Matched transcript references to ${matched.slice(0, 3).join(', ')}.`,
      40
    ),
  };
}

function parseAnswersMap(rawJsonText, questions, transcript) {
  let parsed = null;
  try {
    parsed = JSON.parse(stripCodeFences(rawJsonText));
  } catch {
    return null;
  }

  const byId = new Map();
  if (Array.isArray(parsed?.answers)) {
    for (const item of parsed.answers) {
      if (item && item.questionId != null) {
        byId.set(String(item.questionId), item);
      }
    }
  } else if (parsed?.answers && typeof parsed.answers === 'object') {
    for (const [k, v] of Object.entries(parsed.answers)) {
      byId.set(String(k), v);
    }
  } else if (Array.isArray(parsed)) {
    for (const item of parsed) {
      if (item && item.questionId != null) {
        byId.set(String(item.questionId), item);
      }
    }
  }

  if (byId.size === 0) return null;

  const answers = {};
  for (const q of questions) {
    const raw = byId.get(String(q.id));
    if (raw && raw.level != null && !Number.isNaN(parseInt(raw.level, 10))) {
      const level = Math.max(0, Math.min(5, parseInt(raw.level, 10)));
      const toolsUsed = Array.isArray(raw.toolsUsed)
        ? raw.toolsUsed.map((t) => String(t).trim()).filter(Boolean).slice(0, 8)
        : [];
      const practiceDescription = clampWords(
        raw.practiceDescription || 'Evaluated from uploaded walkthrough video transcript.',
        85
      );
      answers[q.id] = { level, toolsUsed, practiceDescription };
    } else {
      answers[q.id] = scoreQuestionHeuristic(q, transcript);
    }
  }
  return answers;
}

export function computeAssessmentScores(questions, answers, areas) {
  const scores = {};
  areas.forEach((area) => {
    const areaQ = questions.filter((q) => q.area === area);
    let sum = 0;
    areaQ.forEach((q) => {
      const a = answers[q.id] || answers[String(q.id)];
      if (a?.level !== null && a?.level !== undefined) {
        const v = parseInt(a.level, 10);
        if (!Number.isNaN(v)) sum += v;
      }
    });
    scores[area] = areaQ.length > 0 ? sum / areaQ.length : 0;
  });

  const sumOfSectionAverages = areas.reduce((sum, area) => sum + (scores[area] || 0), 0);
  const overallAverageLevel = sumOfSectionAverages / (areas.length || 1);
  const overallScore = Math.round((overallAverageLevel / 5) * 100);

  return { scores, overallScore };
}

export async function analyzeTranscriptToAssessment({ transcript, questions, framework, fwCfg, settings }) {
  const filteredQuestions = questions.filter((q) => fwCfg.areas.includes(q.area));
  const targetQuestions = filteredQuestions.length > 0 ? filteredQuestions : questions;

  let answers = null;
  let mappedBy = 'heuristic';

  if (targetQuestions.length > 0 && transcript && transcript.trim()) {
    const prompt = buildTranscriptMappingPrompt(framework, fwCfg, targetQuestions, transcript);
    const activeProvider = (settings?.activeAIProvider || 'gemini').toLowerCase();

    const attempts = [];
    if (activeProvider === 'gemini') attempts.push(() => callGeminiJson(prompt, settings));
    if (activeProvider === 'openai') attempts.push(() => callOpenAIJson(prompt, settings));
    // Always include Groq and Gemini as resilient fallbacks
    attempts.push(() => callGroqJson(prompt));
    if (activeProvider !== 'gemini') attempts.push(() => callGeminiJson(prompt, settings));

    for (const runAttempt of attempts) {
      const result = await runAttempt();
      if (result?.text) {
        const parsedAnswers = parseAnswersMap(result.text, targetQuestions, transcript);
        if (parsedAnswers) {
          answers = parsedAnswers;
          mappedBy = result.model;
          break;
        }
      }
    }
  }

  if (!answers) {
    answers = {};
    for (const q of targetQuestions) {
      answers[q.id] = scoreQuestionHeuristic(q, transcript);
    }
  }

  const { scores, overallScore } = computeAssessmentScores(targetQuestions, answers, fwCfg.areas);
  return { answers, scores, overallScore, mappedBy };
}
