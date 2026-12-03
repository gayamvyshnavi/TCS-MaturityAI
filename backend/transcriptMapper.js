/**
 * backend/transcriptMapper.js
 * Maps a hidden backend Whisper transcript to framework questions (SDLC / AMS),
 * infers L0-L5 maturity levels, toolsUsed, and <=100-word practiceDescriptions,
 * and computes domain & overall scores matching assessment/page.js.
 */

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'your', 'our',
  'are', 'was', 'were', 'have', 'has', 'had', 'use', 'used', 'using', 'what',
  'which', 'when', 'where', 'how', 'extent', 'does', 'team', 'process', 'ai',
  'tools', 'tool', 'across', 'within', 'between', 'about', 'can', 'will',
]);

const TOOL_ALIASES = [
  [/\bgithub\s+co[-\s]?pilot\s+coding\s+agent\b/gi, 'GitHub Copilot Coding Agent'],
  [/\b(github\s+co[-\s]?pilot|co-pilot)\b/gi, 'GitHub Copilot'],
  [/\b(chat\s*gpt|gpt[-\s]?4o?)\b/gi, 'ChatGPT'],
  [/\b(claude\s*3\.?5\s*sonnet|claude\s*sonnet|claude)\b/gi, 'Claude'],
  [/\b(google\s+gemini|gemini\s+\d+(\.\d+)?\s*(pro|flash)?|gemini)\b/gi, 'Gemini'],
  [/\b(cursor\s*ide|cursor)\b/gi, 'Cursor'],
  [/\b(wind\s*surf)\b/gi, 'Windsurf (Codeium)'],
  [/\b(codeium)\b/gi, 'Codeium'],
  [/\b(tab\s*nine)\b/gi, 'Tabnine'],
  [/\b(code\s*whisperer|amazon\s+q)\b/gi, 'Amazon CodeWhisperer'],
  [/\b(jet\s*brains\s+ai)\b/gi, 'JetBrains AI Assistant'],
  [/\b(continue\s*\.?\s*dev)\b/gi, 'Continue.dev'],
  [/\b(cline)\b/gi, 'Cline'],
  [/\b(aider)\b/gi, 'Aider'],
  [/\b(roo\s*code)\b/gi, 'Roo Code'],
  [/\b(bolt\s*\.?\s*new)\b/gi, 'Bolt.new'],
  [/\b(v0(\s+by\s+vercel)?)\b/gi, 'v0 by Vercel'],
  [/\b(devin)\b/gi, 'Devin (Cognition AI)'],
  [/\b(swe[-\s]?agent)\b/gi, 'SWE-agent'],
  [/\b(open\s*hands)\b/gi, 'OpenHands'],
  [/\b(meta\s*gpt)\b/gi, 'MetaGPT'],
  [/\b(auto\s*gpt)\b/gi, 'AutoGPT'],
  [/\b(replit\s+ai(\s+agent)?)\b/gi, 'Replit AI Agent'],
  [/\b(lang\s*graph)\b/gi, 'LangGraph'],
  [/\b(crew\s*ai)\b/gi, 'CrewAI'],
  [/\b(auto\s*gen)\b/gi, 'Microsoft AutoGen'],
  [/\b(semantic\s+kernel)\b/gi, 'Semantic Kernel'],
  [/\b(llama\s*index)\b/gi, 'LlamaIndex Agents'],
  [/\b(bedrock\s+agents?)\b/gi, 'AWS Bedrock Agents'],
  [/\b(vertex\s+ai(\s+agent\s+builder|\s+agents?)?)\b/gi, 'Google Vertex AI Agents'],
  [/\b(azure\s+ai\s+agent\s+service)\b/gi, 'Azure AI Agent Service'],
  [/\b(service\s*now)\b/gi, 'ServiceNow'],
  [/\b(pager\s*duty)\b/gi, 'PagerDuty'],
  [/\b(dyna\s*trace)\b/gi, 'Dynatrace'],
  [/\b(new\s+relic)\b/gi, 'New Relic'],
  [/\b(ops\s*genie)\b/gi, 'Opsgenie'],
  [/\b(splunk)\b/gi, 'Splunk'],
  [/\b(jira(\s+product\s+discovery|\s+service\s+management)?)\b/gi, 'Jira'],
  [/\b(product\s*board)\b/gi, 'Productboard'],
  [/\b(mermaid(\.js)?)\b/gi, 'Mermaid.js'],
  [/\b(eraser(\.io)?)\b/gi, 'Eraser.io'],
  [/\b(arch\s*unit)\b/gi, 'ArchUnit'],
  [/\b(play\s*wright)\b/gi, 'Playwright'],
  [/\b(cypress)\b/gi, 'Cypress'],
  [/\b(jest)\b/gi, 'Jest'],
  [/\b(mockito)\b/gi, 'Mockito'],
  [/\b(selenium)\b/gi, 'Selenium'],
  [/\b(github\s+actions)\b/gi, 'GitHub Actions'],
  [/\b(azure\s+devops)\b/gi, 'Azure DevOps'],
  [/\b(argo\s*cd)\b/gi, 'ArgoCD'],
  [/\b(terra\s*form)\b/gi, 'Terraform'],
  [/\b(data\s*dog)\b/gi, 'Datadog'],
];

const DEFAULT_TOOLS_BY_LEVEL = {
  1: [
    'GitHub Copilot', 'ChatGPT', 'Claude', 'Gemini', 'Tabnine',
    'Amazon CodeWhisperer', 'Codeium', 'JetBrains AI Assistant',
  ],
  2: [
    'Cursor', 'Windsurf (Codeium)', 'Cline', 'Continue.dev',
    'Aider', 'Roo Code', 'Bolt.new', 'v0 by Vercel',
  ],
  3: [
    'Devin (Cognition AI)', 'SWE-agent', 'OpenHands', 'MetaGPT',
    'AutoGPT', 'GitHub Copilot Coding Agent', 'Replit AI Agent',
  ],
  4: [
    'LangGraph', 'CrewAI', 'Microsoft AutoGen', 'Semantic Kernel',
    'LlamaIndex Agents', 'AWS Bedrock Agents', 'Google Vertex AI Agents',
  ],
  5: [
    'Azure AI Agent Service',
  ],
};

const KNOWN_TOOLS = Array.from(new Set([
  ...Object.values(DEFAULT_TOOLS_BY_LEVEL).flat(),
  'Jira', 'Productboard', 'Mermaid.js', 'Eraser.io', 'ArchUnit',
  'Playwright', 'Cypress', 'Jest', 'Mockito', 'Selenium',
  'GitHub Actions', 'Azure DevOps', 'Terraform', 'Datadog',
  'PagerDuty', 'Splunk', 'Opsgenie', 'New Relic', 'ServiceNow', 'Dynatrace', 'ArgoCD',
]));

const AREA_ANCHORS = {
  Requirements: [
    'requirement', 'requirements', 'backlog', 'story', 'stories', 'user story',
    'epic', 'epics', 'acceptance criteria', 'traceability', 'grooming',
    'refinement', 'specification', 'specs', 'prd', 'scope', 'jira', 'productboard',
  ],
  Architecture: [
    'architecture', 'architectural', 'diagram', 'diagrams', 'adr', 'drift',
    'design', 'system design', 'compliance', 'finops', 'schema', 'mermaid',
    'eraser', 'archunit', 'blueprint', 'component', 'microservice',
  ],
  Development: [
    'development', 'develop', 'coding', 'code', 'ide', 'pull request', 'pr',
    'prs', 'refactor', 'refactoring', 'autocomplete', 'mcp', 'repository',
    'commit', 'review', 'code review', 'implementation', 'cursor', 'copilot',
  ],
  Testing: [
    'test', 'testing', 'qa', 'quality', 'unit test', 'e2e', 'end to end',
    'integration test', 'synthetic', 'mock data', 'defect', 'bug', 'triage',
    'regression', 'vulnerability', 'playwright', 'jest', 'cypress', 'selenium',
  ],
  Deployment: [
    'deploy', 'deployment', 'ci/cd', 'cicd', 'pipeline', 'pipelines', 'release',
    'release notes', 'canary', 'rollback', 'monitoring', 'observability',
    'capacity', 'self-healing', 'argocd', 'github actions', 'terraform', 'datadog',
  ],
  'Service Management': [
    'service management', 'service catalog', 'catalogue', 'sla', 'slas',
    'service desk', 'self-service', 'fulfilment', 'fulfillment', 'request',
    'escalation', 'servicenow', 'monitoring',
  ],
  'Incident Management': [
    'incident', 'incidents', 'outage', 'p1', 'p2', 'triage', 'mttr',
    'runbook', 'runbooks', 'alert', 'alerts', 'pagerduty', 'opsgenie', 'splunk',
  ],
  'Change Management': [
    'change management', 'change request', 'cab', 'risk score', 'risk scoring',
    'blast radius', 'conflict detection', 'impact analysis', 'approval',
  ],
  'Problem Management': [
    'problem management', 'root cause', 'rca', 'recurring', 'pattern',
    'correlation', 'telemetry', 'anomaly', 'dynatrace', 'new relic', 'proactive',
  ],
  'Release Management': [
    'release management', 'release gate', 'quality gate', 'readiness',
    'go/no-go', 'regression', 'release candidate', 'azure devops',
  ],
};

const DOMAIN_SYNONYMS = {
  e2e: ['end to end', 'playwright', 'cypress', 'selenium', 'browser test'],
  backlog: ['user story', 'stories', 'sprint', 'grooming', 'refinement', 'jira'],
  traceability: ['trace', 'linkage', 'impact analysis', 'requirements'],
  adr: ['architecture decision', 'decision record', 'design doc'],
  drift: ['divergence', 'sync', 'synchronization', 'archunit'],
  pr: ['pull request', 'code review', 'merge request'],
  triage: ['classification', 'classify', 'routing', 'prioritization'],
  rca: ['root cause', 'postmortem', 'correlation'],
  cicd: ['ci/cd', 'pipeline', 'github actions', 'argocd', 'deployment'],
};

const MATURITY_CUES = [
  { level: 5, weight: 5, patterns: ['self-healing', 'self healing', 'self-optimizing', 'self optimizing', 'zero touch', 'fully autonomous', 'auto-remediate', 'auto remediate'] },
  { level: 4, weight: 4, patterns: ['autonomous', 'long-running', 'long running', 'rollback protection', 'guardrail', 'guardrails', 'safety net', 'evals', 'without human intervention'] },
  { level: 3, weight: 3, patterns: ['agent', 'agents', 'agentic', 'multi-step', 'multi step', 'orchestrate', 'human approval', 'approval gate', 'supervised', 'mcp', 'runbook execution'] },
  { level: 2, weight: 2, patterns: ['copilot', 'delegated', 'draft', 'drafts', 'assistant', 'open pr', 'opens pr', 'pull request review', 'code review', 'pair programming'] },
  { level: 1, weight: 1, patterns: ['ad-hoc', 'ad hoc', 'autocomplete', 'auto-complete', 'chat prompt', 'chatgpt', 'occasionally', 'basic prompt', 'ask ai'] },
  { level: 0, weight: 1, patterns: ['manual', 'manually', 'spreadsheet', 'spreadsheets', 'no ai', 'traditional', 'by hand', 'completely manual'] },
];

const NEGATION_REGEX = /\b(no ai|don't use|do not use|not using|never use|haven't adopted|have not adopted|without ai|entirely manual|completely manual|still manual|plan to|planning to|not yet)\b/i;

function normalizeTranscriptText(text) {
  let out = String(text || '');
  for (const [pattern, canonical] of TOOL_ALIASES) {
    out = out.replace(pattern, canonical);
  }
  return out.replace(/\s+/g, ' ').trim();
}

function truncateWords(text, maxWords = 100) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return words.join(' ');
  return `${words.slice(0, maxWords - 1).join(' ')}…`;
}

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9/+.-]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

const termRegexCache = new Map();

function containsTerm(text, term) {
  const key = String(term || '').toLowerCase();
  if (!key) return false;
  let re = termRegexCache.get(key);
  if (!re) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    re = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    termRegexCache.set(key, re);
  }
  return re.test(text);
}

function detectChunkAreas(text) {
  const lower = String(text || '').toLowerCase();
  const matched = [];
  for (const [area, anchors] of Object.entries(AREA_ANCHORS)) {
    if (anchors.some((a) => containsTerm(lower, a))) matched.push(area);
  }
  return matched;
}

function buildSlidingChunks(normalizedText, segments) {
  // Prefer fine-grained sentences so negation or tools in one domain never bleed into adjacent domains.
  const rawUnits = Array.isArray(segments) && segments.length > 0
    ? segments.flatMap((s) =>
        normalizeTranscriptText(s.text || '')
          .split(/(?<=[.!?])\s+/)
          .map((t) => ({ start: Number(s.start || 0), end: Number(s.end || 0), text: t.trim() }))
          .filter((u) => u.text.length > 0)
      )
    : normalizedText
        .split(/(?<=[.!?])\s+/)
        .map((t) => ({ start: 0, end: 0, text: t.trim() }))
        .filter((u) => u.text.length > 0);

  if (rawUnits.length === 0) return [];

  return rawUnits.map((unit, i) => {
    const unitAreas = detectChunkAreas(unit.text);
    const next = rawUnits[i + 1];
    let text = unit.text;

    // Only merge the next sentence if it stays in the same domain (or has no domain anchor of its own)
    if (next) {
      const nextAreas = detectChunkAreas(next.text);
      const sameOrNeutral =
        nextAreas.length === 0 ||
        unitAreas.length === 0 ||
        nextAreas.some((a) => unitAreas.includes(a));
      if (sameOrNeutral) {
        text = `${unit.text} ${next.text}`;
      }
    }

    return {
      index: i,
      start: unit.start,
      end: unit.end,
      text,
      primaryText: unit.text,
      lower: text.toLowerCase(),
      primaryLower: unit.text.toLowerCase(),
    };
  });
}

function detectToolsInText(text) {
  const lower = String(text || '').toLowerCase();
  const found = [];
  for (const tool of KNOWN_TOOLS) {
    const escaped = tool.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(lower)) {
      found.push(tool);
    }
  }
  return found;
}

function inferToolLevel(tools) {
  let highest = 0;
  for (const tool of tools) {
    for (const [lvlStr, list] of Object.entries(DEFAULT_TOOLS_BY_LEVEL)) {
      if (list.includes(tool)) {
        highest = Math.max(highest, Number(lvlStr));
      }
    }
  }
  return highest;
}

function buildQuestionProfile(question) {
  const areaAnchors = AREA_ANCHORS[question.area] || [];
  const practiceTokens = tokenize(`${question.subArea} ${question.practice}`);
  const textTokens = tokenize(question.questionText);

  const expanded = new Set([...practiceTokens, ...textTokens]);
  for (const token of [...expanded]) {
    if (DOMAIN_SYNONYMS[token]) {
      for (const syn of DOMAIN_SYNONYMS[token]) expanded.add(syn);
    }
  }

  return {
    areaAnchors,
    practiceTokens: new Set(practiceTokens),
    expandedTokens: expanded,
  };
}

function scoreChunkForQuestion(chunk, profile, allAreas, questionArea) {
  let score = 0;
  const text = chunk.primaryLower || chunk.lower;

  for (const anchor of profile.areaAnchors) {
    if (containsTerm(text, anchor)) score += 2.5;
  }

  // Penalize if primary sentence explicitly anchors a different domain and has zero target anchors
  if (score === 0) {
    for (const area of allAreas) {
      if (area === questionArea) continue;
      if ((AREA_ANCHORS[area] || []).some((a) => containsTerm(text, a))) {
        score -= 2;
        break;
      }
    }
  }

  for (const pt of profile.practiceTokens) {
    if (containsTerm(chunk.lower, pt)) score += 2;
  }
  for (const tok of profile.expandedTokens) {
    if (containsTerm(chunk.lower, tok)) score += 1;
  }

  const tools = detectToolsInText(chunk.primaryText || chunk.text);
  if (tools.length > 0 && score > 0) score += 1.5;

  return { score, tools };
}

function runDeterministicMapping(chunks, questions, allAreas) {
  const answers = {};
  const meta = {};

  for (const q of questions) {
    const profile = buildQuestionProfile(q);
    const ranked = chunks
      .map((chunk) => {
        const { score, tools } = scoreChunkForQuestion(chunk, profile, allAreas, q.area);
        return { chunk, score, tools };
      })
      .filter((item) => item.score >= 3.5)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    if (ranked.length === 0) {
      answers[q.id] = { level: null, toolsUsed: [], practiceDescription: '' };
      meta[q.id] = { matched: false, negated: false, score: 0, evidenceText: '' };
      continue;
    }

    const topChunk = ranked[0].chunk;
    const combinedText = ranked.map((r) => r.chunk.text).join(' ');
    const primaryLower = topChunk.primaryLower || topChunk.lower;
    const negated = NEGATION_REGEX.test(primaryLower);
    const toolsUsed = Array.from(new Set(detectToolsInText(topChunk.primaryText || topChunk.text)));

    let estimatedLevel = 0;
    if (!negated) {
      let bestCueLevel = 0;
      for (const cue of MATURITY_CUES) {
        if (cue.patterns.some((p) => primaryLower.includes(p))) {
          bestCueLevel = Math.max(bestCueLevel, cue.level);
        }
      }
      const toolLevel = inferToolLevel(toolsUsed);
      estimatedLevel = Math.max(bestCueLevel, toolLevel);
      if (estimatedLevel === 0 && toolsUsed.length > 0) {
        estimatedLevel = 1;
      }
    }

    answers[q.id] = {
      level: estimatedLevel,
      toolsUsed: negated ? [] : toolsUsed,
      practiceDescription: truncateWords(topChunk.primaryText || topChunk.text, 100),
    };
    meta[q.id] = {
      matched: true,
      negated,
      score: ranked[0].score,
      evidenceText: combinedText,
    };
  }

  return { answers, meta };
}

function buildMappingPrompt(frameworkName, questions, normalizedTranscript) {
  const qLines = questions.map((q) =>
    JSON.stringify({
      id: q.id,
      area: q.area,
      subArea: q.subArea,
      practice: q.practice,
      questionText: q.questionText,
    })
  ).join('\n');

  return [
    `You are an expert ${frameworkName} AI Maturity Assessor.`,
    'Map the spoken walkthrough transcript below to EACH assessment question.',
    '',
    'Maturity Scale (0-5):',
    '0 = L0 Traditional (entirely manual, no AI)',
    '1 = L1 Assisted (ad-hoc autocomplete or chat prompts)',
    '2 = L2 Delegated (copilot integrations, micro-task drafting under human review)',
    '3 = L3 Supervised Agent (multi-step AI agents with human approval gates)',
    '4 = L4 Autonomous Workforce (long-running autonomous agents with rollback protection & evals)',
    '5 = L5 Agentic Enterprise (self-healing, self-optimizing autonomous pipelines)',
    '',
    'Rules:',
    '- Return ONLY a single raw JSON object. No markdown fences or commentary.',
    '- Base levels strictly on evidence in the transcript.',
    '- If a practice is explicitly stated as manual / no AI / planned only -> level: 0, toolsUsed: [].',
    '- If a domain/practice is NOT mentioned anywhere in the transcript -> level: null, toolsUsed: [], practiceDescription: "".',
    '- Keep practiceDescription concise (max 80 words) summarizing evidence from the transcript.',
    '- Only list tools actually named or clearly referenced in the transcript for that practice.',
    '',
    'Questions:',
    qLines,
    '',
    'Transcript:',
    normalizedTranscript.slice(0, 24000),
    '',
    'Required JSON schema:',
    '{ "mappedAnswers": { "<questionId>": { "level": 0, "toolsUsed": ["Tool"], "practiceDescription": "..." } } }',
  ].join('\n');
}

function parseMappedJson(rawText) {
  if (!rawText) return null;
  let cleaned = String(rawText).trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```[a-z]*\n?/i, '').replace(/```$/, '').trim();
  }
  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed.mappedAnswers === 'object' && parsed.mappedAnswers !== null) {
      return parsed.mappedAnswers;
    }
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        const parsed = JSON.parse(match[0]);
        if (parsed && typeof parsed.mappedAnswers === 'object' && parsed.mappedAnswers !== null) {
          return parsed.mappedAnswers;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

function mergeTierResults(questions, tier1, llmMapped) {
  if (!llmMapped) return tier1.answers;

  const merged = {};
  for (const q of questions) {
    const t1 = tier1.answers[q.id] || { level: null, toolsUsed: [], practiceDescription: '' };
    const t1Meta = tier1.meta[q.id] || { matched: false, negated: false };
    const ai = llmMapped[q.id] || llmMapped[String(q.id)];

    if (!ai || typeof ai !== 'object') {
      merged[q.id] = t1;
      continue;
    }

    let level = ai.level === null || ai.level === undefined ? null : parseInt(ai.level, 10);
    if (level !== null && (Number.isNaN(level) || level < 0 || level > 5)) {
      level = t1.level;
    }

    // Negation guardrail: prevent inflated scores when explicit negation was detected without higher evidence
    if (t1Meta.negated && level !== null && level >= 2 && t1.level === 0) {
      level = 0;
    }

    const toolsUsed = Array.isArray(ai.toolsUsed)
      ? Array.from(new Set(ai.toolsUsed.map((t) => String(t).trim()).filter(Boolean)))
      : t1.toolsUsed;

    const desc = typeof ai.practiceDescription === 'string' && ai.practiceDescription.trim()
      ? truncateWords(ai.practiceDescription.trim(), 100)
      : t1.practiceDescription;

    merged[q.id] = {
      level,
      toolsUsed: level === 0 || level === null ? [] : toolsUsed,
      practiceDescription: desc,
    };
  }
  return merged;
}

/**
 * Compute area averages (0..5) and overallScore (0..100) matching frontend/src/app/assessment/page.js.
 */
export function computeAssessmentScores(areas, questions, answers) {
  const scores = {};
  areas.forEach((area) => {
    const areaQ = questions.filter((q) => q.area === area);
    let sum = 0;
    areaQ.forEach((q) => {
      const a = answers[q.id];
      if (a?.level !== null && a?.level !== undefined) {
        const v = parseInt(a.level, 10);
        if (!Number.isNaN(v)) sum += v;
      }
    });
    scores[area] = areaQ.length > 0 ? sum / areaQ.length : 0;
  });

  const sumOfSectionAverages = areas.reduce((sum, area) => sum + (scores[area] || 0), 0);
  const divisor = areas.length || 5;
  const overallAverageLevel = sumOfSectionAverages / divisor;
  const overallScore = Math.round((overallAverageLevel / 5) * 100);

  return { scores, overallScore };
}

/**
 * Map a hidden transcript to framework questions and scores.
 * @param {{ transcriptText: string, segments?: Array, questions: Array, fwCfg: object, settings: object, callAI?: Function }} params
 */
export async function mapTranscriptToAssessment({
  transcriptText,
  segments = [],
  questions = [],
  fwCfg,
  settings,
  callAI,
}) {
  const normalizedText = normalizeTranscriptText(transcriptText);
  const chunks = buildSlidingChunks(normalizedText, segments);

  // Filter questions to valid areas configured for the framework
  const validQuestions = questions.filter((q) => fwCfg.areas.includes(q.area));
  const tier1 = runDeterministicMapping(chunks, validQuestions, fwCfg.areas);

  let llmMapped = null;
  let mappingMode = 'deterministic';

  const activeProvider = settings?.activeAIProvider || 'expert';
  if (activeProvider !== 'expert' && typeof callAI === 'function' && validQuestions.length > 0) {
    try {
      const prompt = buildMappingPrompt(fwCfg.name, validQuestions, normalizedText);
      const aiResult = await callAI(prompt, settings);
      const parsed = parseMappedJson(aiResult?.text);
      if (parsed) {
        llmMapped = parsed;
        mappingMode = `hybrid-${activeProvider}`;
      }
    } catch (err) {
      console.warn('[TranscriptMapper] Tier-2 LLM mapping failed, using Tier-1 fallback:', err.message);
    }
  }

  const answers = mergeTierResults(validQuestions, tier1, llmMapped);
  const answeredQuestions = validQuestions.filter(
    (q) => answers[q.id]?.level !== null && answers[q.id]?.level !== undefined
  );
  const areasCovered = Array.from(new Set(answeredQuestions.map((q) => q.area)));

  // Guard against completely off-topic or silent recordings
  const insufficientCoverage = answeredQuestions.length < 2 && areasCovered.length < 2;

  const { scores, overallScore } = computeAssessmentScores(fwCfg.areas, validQuestions, answers);

  return {
    answers,
    scores,
    overallScore,
    mappingMode,
    insufficientCoverage,
    coverageStats: {
      matchedQuestions: answeredQuestions.length,
      totalQuestions: validQuestions.length,
      areasCovered,
    },
  };
}
