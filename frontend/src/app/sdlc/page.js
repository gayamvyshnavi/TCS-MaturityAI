'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '../AuthContext';
import StartVideoUploadModal from '../components/StartVideoUploadModal';

const AREAS = [
  { name: 'Requirements', color: '#da3633', desc: 'AI-powered idea exploration, backlog refinement, bidirectional traceability, and impact analysis across the full requirements lifecycle.' },
  { name: 'Architecture', color: '#1f6feb', desc: 'Architecture synthesisers, automated diagram generation, PR drift detection, compliance advisors, and FinOps modelling.' },
  { name: 'Development', color: '#2469bc', desc: 'AI coding assistants in agent mode, agentic pull requests, custom MCP scripts, orchestrator/sub-agent architecture, and dependency mapping.' },
  { name: 'Testing', color: '#d29922', desc: 'E2E workflow automation, synthetic test data creation, defect triaging, test script generation, and vulnerability simulation.' },
  { name: 'Deployment', color: '#8957e5', desc: 'Automated release notes, capacity prediction, self-healing systems, CI/CD quality gates, and pipeline creation using AI.' },
];

const LEVELS = [
  { label: 'L0', title: 'Traditional', color: '#484f58', desc: 'Entirely manual workflows. No AI tools integrated into engineering processes.' },
  { label: 'L1', title: 'Assisted / Tool', color: '#1f6feb', desc: 'Basic inline autocomplete, chat assistants, and ad-hoc AI scripts.' },
  { label: 'L2', title: 'Delegated / Assistant', color: '#8957e5', desc: 'AI acts as copilot — opening PRs, drafting specs, reviewing code under supervision.' },
  { label: 'L3', title: 'Supervised Agent', color: '#d29922', desc: 'AI agents orchestrate multi-step refactoring or test runs with human approval gates.' },
  { label: 'L4', title: 'Autonomous Workforce', color: '#2469bc', desc: 'Automated safety nets, autonomous task execution over days, and structured evals.' },
  { label: 'L5', title: 'Agentic Enterprise', color: '#2469bc', desc: 'Self-healing production systems, automatic drift remediation, fully autonomous CI/CD workflows.' },
];

function getDomainDiagram(name) {
  switch (name) {
    case 'Requirements':
      return (
        <svg width="100%" height="100%" viewBox="0 0 240 140" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect width="100%" height="100%" fill="var(--bg-surface)" />
          <rect x="25" y="20" width="190" height="100" rx="6" fill="var(--bg-elevated)" stroke="var(--border-subtle)" strokeWidth="1.5" />
          <rect x="40" y="35" width="60" height="8" rx="2" fill="#DA3633" fillOpacity="0.15" />
          <path d="M40 35H100" stroke="#DA3633" strokeWidth="2" strokeLinecap="round" />
          <circle cx="45" cy="55" r="5" fill="var(--border-subtle)" />
          <path d="M42 55L44 57L48 53" stroke="#DA3633" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="60" y="52" width="135" height="6" rx="2" fill="var(--border-subtle)" />
          <circle cx="45" cy="75" r="5" fill="var(--border-subtle)" />
          <path d="M42 75L44 77L48 73" stroke="#DA3633" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="60" y="72" width="120" height="6" rx="2" fill="var(--border-subtle)" />
          <circle cx="45" cy="95" r="5" fill="var(--border-subtle)" />
          <rect x="60" y="92" width="100" height="6" rx="2" fill="var(--border-subtle)" />
          <text x="140" y="42" fontFamily="Inter, sans-serif" fontSize="10" fontWeight="700" fill="#DA3633">BACKLOG</text>
        </svg>
      );
    case 'Architecture':
      return (
        <svg width="100%" height="100%" viewBox="0 0 240 140" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect width="100%" height="100%" fill="var(--bg-surface)" />
          <rect x="25" y="20" width="190" height="100" rx="6" fill="var(--bg-elevated)" stroke="var(--border-subtle)" strokeWidth="1.5" />
          <rect x="40" y="55" width="45" height="30" rx="4" fill="#1F6FEB" fillOpacity="0.1" stroke="#1F6FEB" strokeWidth="1.5" />
          <text x="62" y="73" fontFamily="Inter, sans-serif" fontSize="9" fontWeight="700" fill="#1F6FEB" textAnchor="middle">API</text>
          <path d="M85 70H110" stroke="#94A3B8" strokeWidth="1.5" strokeDasharray="3 3" />
          <path d="M107 67L110 70L107 73" stroke="#94A3B8" strokeWidth="1.5" strokeLinecap="round" />
          <rect x="110" y="35" width="45" height="30" rx="4" fill="var(--border-subtle)" stroke="#94A3B8" strokeWidth="1.5" />
          <text x="132" y="53" fontFamily="Inter, sans-serif" fontSize="8" fontWeight="600" fill="var(--text-secondary)" textAnchor="middle">API GW</text>
          <rect x="110" y="75" width="45" height="30" rx="4" fill="var(--border-subtle)" stroke="#94A3B8" strokeWidth="1.5" />
          <text x="132" y="93" fontFamily="Inter, sans-serif" fontSize="8" fontWeight="600" fill="var(--text-secondary)" textAnchor="middle">Service</text>
          <path d="M155 50H175V60" stroke="#94A3B8" strokeWidth="1.5" />
          <path d="M155 90H175V80" stroke="#94A3B8" strokeWidth="1.5" />
          <rect x="165" y="60" width="30" height="20" rx="3" fill="#1F6FEB" fillOpacity="0.1" stroke="#1F6FEB" strokeWidth="1.5" />
          <text x="180" y="72" fontFamily="Inter, sans-serif" fontSize="8" fontWeight="700" fill="#1F6FEB" textAnchor="middle">DB</text>
        </svg>
      );
    case 'Development':
      return (
        <svg width="100%" height="100%" viewBox="0 0 240 140" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect width="100%" height="100%" fill="var(--bg-surface)" />
          <rect x="25" y="20" width="190" height="100" rx="6" fill="var(--bg-elevated)" stroke="var(--border-subtle)" strokeWidth="1.5" />
          <path d="M25 26C25 22.6863 27.6863 20 31 20H209C212.314 20 215 22.6863 215 26V35H25V26Z" fill="var(--border-subtle)" />
          <circle cx="35" cy="27" r="3" fill="#EF4444" />
          <circle cx="45" cy="27" r="3" fill="#F59E0B" />
          <circle cx="55" cy="27" r="3" fill="#2469BC" />
          <text x="70" y="30" fontFamily="Inter, sans-serif" fontSize="8" fontWeight="500" fill="var(--text-secondary)">main.js</text>
          <path d="M45 50V110" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
          <circle cx="45" cy="60" r="4" fill="#2469BC" stroke="var(--bg-surface)" strokeWidth="1.5" />
          <path d="M45 60C55 60 60 70 65 75V95C60 100 55 110 45 110" stroke="#2469BC" strokeWidth="2" strokeLinecap="round" />
          <circle cx="65" cy="85" r="4" fill="#2469BC" stroke="var(--bg-surface)" strokeWidth="1.5" />
          <rect x="85" y="50" width="100" height="6" rx="2" fill="#2469BC" fillOpacity="0.18" />
          <rect x="85" y="62" width="70" height="6" rx="2" fill="var(--border-subtle)" />
          <rect x="85" y="74" width="85" height="6" rx="2" fill="#2469BC" fillOpacity="0.18" />
          <rect x="85" y="86" width="115" height="6" rx="2" fill="var(--border-subtle)" />
          <rect x="85" y="98" width="50" height="6" rx="2" fill="var(--border-subtle)" />
        </svg>
      );
    case 'Testing':
      return (
        <svg width="100%" height="100%" viewBox="0 0 240 140" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect width="100%" height="100%" fill="var(--bg-surface)" />
          <rect x="25" y="20" width="190" height="100" rx="6" fill="var(--bg-elevated)" stroke="var(--border-subtle)" strokeWidth="1.5" />
          <rect x="40" y="35" width="75" height="20" rx="4" fill="#D29922" fillOpacity="0.1" stroke="#D29922" strokeWidth="1.5" />
          <text x="77" y="47" fontFamily="Inter, sans-serif" fontSize="8" fontWeight="700" fill="#D29922" textAnchor="middle">TEST PASSED</text>
          <circle cx="165" cy="55" r="20" stroke="var(--border-subtle)" strokeWidth="4" />
          <circle cx="165" cy="55" r="20" stroke="#D29922" strokeWidth="4" strokeDasharray="100 25" strokeDashoffset="25" />
          <text x="165" y="58" fontFamily="Inter, sans-serif" fontSize="8" fontWeight="700" fill="var(--text-secondary)" textAnchor="middle">92%</text>
          <rect x="40" y="65" width="45" height="18" rx="3" fill="var(--border-subtle)" />
          <circle cx="48" cy="74" r="4" fill="#2469BC" />
          <text x="56" y="77" fontFamily="Inter, sans-serif" fontSize="7" fontWeight="600" fill="var(--text-secondary)">Unit</text>
          <rect x="90" y="65" width="45" height="18" rx="3" fill="var(--border-subtle)" />
          <circle cx="98" cy="74" r="4" fill="#2469BC" />
          <text x="106" y="77" fontFamily="Inter, sans-serif" fontSize="7" fontWeight="600" fill="var(--text-secondary)">E2E</text>
          <rect x="40" y="90" width="45" height="18" rx="3" fill="var(--border-subtle)" />
          <circle cx="48" cy="99" r="4" fill="#EF4444" />
          <text x="56" y="102" fontFamily="Inter, sans-serif" fontSize="7" fontWeight="600" fill="var(--text-secondary)">Load</text>
          <rect x="90" y="90" width="45" height="18" rx="3" fill="var(--border-subtle)" />
          <circle cx="98" cy="99" r="4" fill="#2469BC" />
          <text x="106" y="102" fontFamily="Inter, sans-serif" fontSize="7" fontWeight="600" fill="var(--text-secondary)">Sec</text>
        </svg>
      );
    case 'Deployment':
      return (
        <svg width="100%" height="100%" viewBox="0 0 240 140" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect width="100%" height="100%" fill="var(--bg-surface)" />
          <rect x="25" y="20" width="190" height="100" rx="6" fill="var(--bg-elevated)" stroke="var(--border-subtle)" strokeWidth="1.5" />
          <rect x="50" y="75" width="60" height="30" rx="4" fill="var(--border-subtle)" stroke="#94A3B8" strokeWidth="1.5" />
          <rect x="60" y="82" width="40" height="4" rx="2" fill="#94A3B8" />
          <circle cx="63" cy="94" r="2" fill="#2469BC" />
          <circle cx="71" cy="94" r="2" fill="#2469BC" />
          <path d="M150 90C150 90 140 70 155 50C165 70 155 90 155 90" fill="#8957E5" />
          <path d="M160 90C160 90 170 70 155 50C145 70 155 90 155 90" fill="#8957E5" />
          <path d="M155 45L160 55H150L155 45Z" fill="#F59E0B" />
          <circle cx="155" cy="65" r="3" fill="var(--bg-surface)" />
          <path d="M110 90H135" stroke="#8957E5" strokeWidth="1.5" strokeDasharray="3 3" />
          <path d="M132 87L135 90L132 93" stroke="#8957E5" strokeWidth="1.5" strokeLinecap="round" />
          <text x="155" y="105" fontFamily="Inter, sans-serif" fontSize="8" fontWeight="700" fill="#8957E5" textAnchor="middle">PROD DEPLOY</text>
        </svg>
      );
    default:
      return null;
  }
}

export default function SDLCPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [sdlcCount, setSdlcCount] = useState(25);
  const [showUploadModal, setShowUploadModal] = useState(false);

  useEffect(() => {
    const validAreas = AREAS.map(a => a.name);
    fetch('/api/questions?framework=SDLC', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        if (d?.questions?.length) {
          setSdlcCount(d.questions.filter(q => validAreas.includes(q.area)).length);
        }
      })
      .catch(() => { });
  }, []);

  const questionLabel = sdlcCount != null ? `${sdlcCount}-question` : 'multi-domain';

  return (
    <div className="landing-container">

      {/* ── Hero ── */}
      <section style={{
        background: 'var(--bg-elevated)', border: '1px solid var(--border)',
        borderRadius: '20px', padding: '64px 40px',
        position: 'relative', overflow: 'hidden', marginBottom: '40px',
        borderTop: '3px solid #2469bc',
      }}>
        <div style={{ position: 'absolute', top: '-60px', left: '50%', transform: 'translateX(-50%)', width: '500px', height: '280px', background: 'radial-gradient(ellipse at center, rgba(36,105,188,0.12) 0%, transparent 70%)', pointerEvents: 'none' }} />
        <div className="text-center">
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', background: 'rgba(36,105,188,0.12)', border: '1px solid rgba(36,105,188,0.28)', borderRadius: '100px', padding: '6px 16px', marginBottom: '20px', fontSize: '0.78rem', fontWeight: 700, color: 'var(--theme-bright)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            <span className="material-icons" style={{ fontSize: '0.95rem' }}>developer_mode</span>
            Framework 1 — SDLC Assessment
          </div>
          <h1 style={{ fontSize: 'clamp(2rem, 5vw, 3.2rem)', fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.15, marginBottom: '16px', color: 'var(--text-primary)' }}>
            Software Delivery Lifecycle<br />
            <span style={{ color: 'var(--theme-bright)' }}>AI Maturity Assessment</span>
          </h1>
          <p style={{ maxWidth: '680px', margin: '0 auto 28px', color: 'var(--text-secondary)', fontSize: '17px', lineHeight: 1.75 }}>
            A comprehensive <strong style={{ color: 'var(--text-primary)' }}>{questionLabel}</strong> audit across 5 engineering domains — measuring how deeply AI is embedded in your team's software delivery practices, from requirements to production deployment.
          </p>
          <div className="d-flex justify-content-center gap-3 flex-wrap">
            {user ? (
              <button type="button" onClick={() => setShowUploadModal(true)} className="btn-primary-action" style={{ background: '#2469bc', borderColor: '#2469bc', borderStyle: 'solid' }}>
                Start SDLC Assessment →
              </button>
            ) : (
              <>
                <Link href="/signup" className="btn-primary-action" style={{ background: '#2469bc', borderColor: '#2469bc' }}>Get Started Free →</Link>
                <Link href="/login" className="btn-secondary-action">Sign In</Link>
              </>
            )}
          </div>
        </div>
      </section>

      {/* ── Stats ── */}
      <section style={{ marginBottom: '40px', padding: '20px 0', borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}>
        <div className="d-flex justify-content-center gap-5 flex-wrap">
          {[
            { value: sdlcCount != null ? String(sdlcCount) : '—', label: 'Questions' },
            { value: '5', label: 'Engineering Domains' },
            { value: 'L0–L5', label: 'Maturity Scale' },
            { value: 'AI', label: 'Powered Analysis' },
          ].map((s, i) => (
            <div className="text-center" key={i} style={{ minWidth: '120px' }}>
              <strong style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--theme-bright)', display: 'block', letterSpacing: '-0.03em' }}>{s.value}</strong>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{s.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* ── Domains ── */}
      <section id="domains" style={{ marginBottom: '40px' }}>
        <div className="d-flex align-items-center gap-3 mb-4">
          <div className="divider flex-grow-1" />
          <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', whiteSpace: 'nowrap' }}>5 Engineering Domains</span>
          <div className="divider flex-grow-1" />
        </div>
        <div className="row g-3">
          {AREAS.map((area, idx) => (
            <div className="col-lg col-md-4 col-sm-6 col-12" key={idx}>
              <div className="domain-card h-100" style={{ padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}
                onMouseEnter={e => { const c = e.currentTarget.querySelector('.domain-card-img-container'); if (c) c.style.transform = 'scale(1.03)'; }}
                onMouseLeave={e => { const c = e.currentTarget.querySelector('.domain-card-img-container'); if (c) c.style.transform = 'scale(1.0)'; }}
              >
                <div className="domain-card-img-container" style={{ width: '100%', height: '140px', overflow: 'hidden', borderBottom: `2px solid ${area.color}`, background: 'var(--bg-surface)', transition: 'transform 0.3s ease' }}>
                  {getDomainDiagram(area.name)}
                </div>
                <div style={{ padding: '20px', flexGrow: 1, display: 'flex', flexDirection: 'column' }}>
                  <h3 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '8px', color: 'var(--text-primary)' }}>{area.name}</h3>
                  <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.6, margin: 0, flexGrow: 1 }}>{area.desc}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── Maturity Scale ── */}
      <section id="maturity" style={{ marginBottom: '40px' }}>
        <div className="d-flex align-items-center gap-3 mb-4">
          <div className="divider flex-grow-1" />
          <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', whiteSpace: 'nowrap' }}>AI Maturity Scale</span>
          <div className="divider flex-grow-1" />
        </div>
        <div className="row g-3">
          {LEVELS.map((lvl, idx) => (
            <div className="col-lg-4 col-md-6 col-12" key={idx}>
              <div style={{ borderLeft: `3px solid ${lvl.color}`, padding: '16px 20px', background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '0 var(--radius-md) var(--radius-md) 0' }}>
                <div className="d-flex align-items-center gap-2 mb-2">
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem', fontWeight: 700, color: lvl.color, background: `${lvl.color}18`, border: `1px solid ${lvl.color}30`, borderRadius: '4px', padding: '2px 8px', letterSpacing: '0.04em' }}>{lvl.label}</span>
                  <span style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-primary)' }}>{lvl.title}</span>
                </div>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.6 }}>{lvl.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── CTA ── */}
      <section style={{ marginBottom: '40px' }}>
        <div style={{ background: 'linear-gradient(135deg, rgba(36,105,188,0.10) 0%, rgba(36,105,188,0.04) 100%)', border: '1px solid rgba(36,105,188,0.24)', borderRadius: '16px', padding: '40px', textAlign: 'center' }}>
          <h2 style={{ fontSize: '1.4rem', fontWeight: 800, marginBottom: '10px', color: 'var(--text-primary)' }}>
            Ready to benchmark your engineering team?
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', marginBottom: '24px', maxWidth: '560px', margin: '0 auto 24px' }}>
            Complete the SDLC assessment to receive your personalised AI maturity report with domain-level scores and recommendations.
          </p>
          {user ? (
            <button type="button" onClick={() => setShowUploadModal(true)} className="btn-primary-action" style={{ background: '#2469bc', borderColor: '#2469bc', borderStyle: 'solid' }}>
              Start Assessment →
            </button>
          ) : (
            <Link href="/signup" className="btn-primary-action" style={{ background: '#2469bc', borderColor: '#2469bc' }}>
              Get Started Free →
            </Link>
          )}
        </div>
      </section>

      <StartVideoUploadModal
        isOpen={showUploadModal}
        framework="SDLC"
        frameworkConfig={{ label: 'SDLC Assessment', tag: 'Framework 1', color: '#2469bc' }}
        onReportGenerated={(assessmentId) => {
          setShowUploadModal(false);
          router.push(`/report/${assessmentId}?generating=1`);
        }}
        onContinue={() => {
          setShowUploadModal(false);
          router.push('/assessment?framework=SDLC');
        }}
        onClose={() => setShowUploadModal(false)}
      />

    </div>
  );
}
