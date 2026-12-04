'use client';

import React, { useState } from 'react';

const DOMAIN_GUIDES = {
  SDLC: [
    {
      area: 'Requirements',
      phrase: '"For Requirements…"',
      keywords: 'User stories, backlog grooming, acceptance criteria, traceability, Jira, Productboard',
    },
    {
      area: 'Architecture',
      phrase: '"For Architecture…"',
      keywords: 'System design, diagrams, ADRs, drift detection, compliance, FinOps, Mermaid, ArchUnit',
    },
    {
      area: 'Development',
      phrase: '"For Development…"',
      keywords: 'IDE copilots, code generation, PR reviews, refactoring, MCP, Copilot, Cursor, Claude',
    },
    {
      area: 'Testing',
      phrase: '"For Testing…"',
      keywords: 'Unit tests, E2E tests, synthetic test data, defect triage, Playwright, Jest, Cypress',
    },
    {
      area: 'Deployment',
      phrase: '"For Deployment…"',
      keywords: 'CI/CD pipelines, release notes, canary deployments, rollback, GitHub Actions, ArgoCD, Datadog',
    },
  ],
  AMS: [
    {
      area: 'Service Management',
      phrase: '"For Service Management…"',
      keywords: 'SLA monitoring, service catalogue, self-service fulfilment, escalation, ServiceNow',
    },
    {
      area: 'Incident Management',
      phrase: '"For Incident Management…"',
      keywords: 'Ticket triage, classification, runbook execution, MTTR, PagerDuty, Splunk, Opsgenie',
    },
    {
      area: 'Change Management',
      phrase: '"For Change Management…"',
      keywords: 'Change risk scoring, conflict detection, blast radius, CAB approvals, impact analysis',
    },
    {
      area: 'Problem Management',
      phrase: '"For Problem Management…"',
      keywords: 'Root cause analysis (RCA), anomaly detection, recurring incidents, Dynatrace, New Relic',
    },
    {
      area: 'Release Management',
      phrase: '"For Release Management…"',
      keywords: 'Release readiness, quality gates, go/no-go checks, regression, Azure DevOps, GitHub Actions',
    },
  ],
};

const MATURITY_CUES = [
  { level: 'L0', label: 'Traditional', cue: 'Say "completely manual" or "no AI used".' },
  { level: 'L1', label: 'Assisted', cue: 'Mention ad-hoc chat prompts or inline autocomplete.' },
  { level: 'L2', label: 'Delegated', cue: 'Mention copilots drafting specs, PRs, or tests you review.' },
  { level: 'L3', label: 'Supervised Agent', cue: 'Mention multi-step agents with human approval gates.' },
  { level: 'L4', label: 'Autonomous', cue: 'Mention autonomous execution with rollback & guardrails.' },
  { level: 'L5', label: 'Agentic Enterprise', cue: 'Mention self-healing, self-optimizing pipelines.' },
];

const SAMPLE_SCRIPTS = {
  SDLC: `“Hi, this is our SDLC AI maturity walkthrough. For Requirements, we use Jira and Claude to draft user stories and acceptance criteria, which our PM reviews (L2), though traceability is still manual (L0). For Architecture, we generate Mermaid diagrams manually and do not use AI drift detection yet (L0). For Development, engineers use Cursor and GitHub Copilot daily for code generation and PR reviews (L2), plus MCP servers for codebase lookup (L3). For Testing, we use Playwright and Copilot to draft E2E test scripts under QA review (L2), while synthetic test data is manual (L0). For Deployment, GitHub Actions and ArgoCD run automated pipelines with canary rollbacks (L3–L4).”`,
  AMS: `“Hi, this is our AMS AI maturity walkthrough. For Service Management, we use ServiceNow with basic self-service chatbots for ticket routing (L1). For Incident Management, PagerDuty and Splunk classify alerts and run supervised remediation runbooks with engineer approval (L3). For Change Management, risk scoring and CAB impact checks are still done manually without AI (L0). For Problem Management, Dynatrace helps surface anomalies and draft root cause analysis reports (L2). For Release Management, Azure DevOps runs automated quality gates and regression checks before go/no-go approval (L3).”`,
};

export default function VideoGuidelines({ framework = 'SDLC', accentColor = '#2469bc' }) {
  const [showSample, setShowSample] = useState(false);
  const domains = DOMAIN_GUIDES[framework] || DOMAIN_GUIDES.SDLC;
  const sampleScript = SAMPLE_SCRIPTS[framework] || SAMPLE_SCRIPTS.SDLC;

  return (
    <div style={{
      background: 'var(--bg-card)',
      border: `1px solid ${accentColor}30`,
      borderTop: `3px solid ${accentColor}`,
      borderRadius: '16px',
      padding: '24px',
      marginBottom: '20px',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{
            width: '36px', height: '36px', borderRadius: '10px',
            background: `${accentColor}18`, border: `1px solid ${accentColor}35`,
            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
          }}>
            <span className="material-icons" style={{ fontSize: '1.2rem', color: accentColor }}>tips_and_updates</span>
          </div>
          <div>
            <div style={{ fontSize: '0.68rem', fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase', color: accentColor }}>
              Pre-Upload Guidelines · {framework}
            </div>
            <h2 style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
              How to Structure Your Walkthrough Video or Document
            </h2>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowSample(prev => !prev)}
          style={{
            background: `${accentColor}12`, border: `1px solid ${accentColor}35`,
            color: accentColor, borderRadius: '8px', padding: '6px 12px',
            fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer',
            display: 'inline-flex', alignItems: 'center', gap: '5px',
          }}
        >
          <span className="material-icons" style={{ fontSize: '0.95rem' }}>{showSample ? 'expand_less' : 'description'}</span>
          {showSample ? 'Hide Sample Script' : 'View Sample Script'}
        </button>
      </div>

      <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.65, marginBottom: '16px' }}>
        Upload a <strong style={{ color: 'var(--text-primary)' }}>3–10 minute</strong> walkthrough video/audio recording or a <strong style={{ color: 'var(--text-primary)' }}>.pdf / .docx / .txt</strong> document explaining how your team currently works across each domain. Our backend automatically maps your upload to the assessment criteria and generates your maturity report directly — <strong style={{ color: 'var(--text-primary)' }}>no manual questionnaire needed</strong>.
      </p>

      {showSample && (
        <div style={{
          background: 'var(--bg-elevated)',
          border: `1px dashed ${accentColor}45`,
          borderRadius: '10px',
          padding: '14px 16px',
          marginBottom: '16px',
          fontSize: '0.8rem',
          color: 'var(--text-secondary)',
          lineHeight: 1.7,
        }}>
          <div style={{ fontSize: '0.68rem', fontWeight: 800, color: accentColor, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '6px' }}>
            Sample 60-Second {framework} Script
          </div>
          {sampleScript}
        </div>
      )}

      {/* 5 Domains Guide */}
      <div style={{ fontSize: '0.68rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted)', marginBottom: '8px' }}>
        1. Mention All 5 Domains Clearly (Use Transition Phrases & Keywords)
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px', marginBottom: '18px' }}>
        {domains.map((d) => (
          <div key={d.area} style={{
            background: 'var(--bg-elevated)',
            border: '1px solid var(--border-subtle)',
            borderRadius: '10px',
            padding: '10px 12px',
          }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '3px' }}>
              {d.area}
            </div>
            <div style={{ fontSize: '0.72rem', fontWeight: 600, color: accentColor, marginBottom: '4px' }}>
              Start with {d.phrase}
            </div>
            <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
              Keywords: {d.keywords}
            </div>
          </div>
        ))}
      </div>

      {/* L0-L5 Cues */}
      <div style={{ fontSize: '0.68rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted)', marginBottom: '8px' }}>
        2. Name Your Tools & State How Deeply AI Is Used (L0–L5)
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '8px', marginBottom: '16px' }}>
        {MATURITY_CUES.map((c) => (
          <div key={c.level} style={{
            background: 'var(--bg-elevated)',
            border: '1px solid var(--border-subtle)',
            borderRadius: '8px',
            padding: '8px 10px',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '3px' }}>
              <span style={{
                fontFamily: 'var(--font-mono)', fontSize: '0.68rem', fontWeight: 800,
                padding: '1px 6px', borderRadius: '4px', background: `${accentColor}18`, color: accentColor,
              }}>
                {c.level}
              </span>
              <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-primary)' }}>{c.label}</span>
            </div>
            <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>{c.cue}</div>
          </div>
        ))}
      </div>

      {/* Recording Rules */}
      <div style={{
        display: 'flex', flexWrap: 'wrap', gap: '14px',
        paddingTop: '12px', borderTop: '1px solid var(--border-subtle)',
        fontSize: '0.75rem', color: 'var(--text-secondary)',
      }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
          <span className="material-icons" style={{ fontSize: '0.95rem', color: accentColor }}>mic</span>
          Clear English speech or text, minimal background noise
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
          <span className="material-icons" style={{ fontSize: '0.95rem', color: accentColor }}>movie</span>
          Formats: .mp4, .webm, .mov, .mp3, .wav, .pdf, .docx, .txt
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
          <span className="material-icons" style={{ fontSize: '0.95rem', color: accentColor }}>schedule</span>
          Video/audio: 3–10 mins (max 250 MB) · .pdf / .docx / .txt: max 4.2 MB
        </span>
      </div>
    </div>
  );
}
