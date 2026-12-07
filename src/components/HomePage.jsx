import React from 'react';
import { money } from '../api.js';

const workflow = [
  ['01', 'Capture the enquiry', 'The right details, collected once.', '↙'],
  ['02', 'Hand off to your CRM', 'A clear place for the next action.', '⇄'],
  ['03', 'Create the follow-up', 'An owner, a deadline, less chasing.', '✓']
];
export default function HomePage({ config }) {
  return <>
    <section className="hero container">
      <div className="hero-copy"><p className="eyebrow"><span className="live-dot" /> PRACTICAL AUTOMATION, NOT ANOTHER TOOL</p>
        <h1>Less chasing.<br /><span className="gradient-text">More follow-through.</span></h1>
        <p className="hero-description">Your next lead shouldn’t get lost in a spreadsheet. Connect your enquiry form, CRM and follow-up tasks—so your team knows what happens next.</p>
        <div className="actions"><a className="button primary" href="/onboarding">Map my first workflow <span aria-hidden="true">↗</span></a><a className="button secondary" href="#packages">See the packages</a></div>
        <p className="fine-print">Clearly scoped work. Human review stays in control. No payment required to enquire.</p>
      </div>
      <div className="workflow-board" aria-label="Illustrative lead-to-follow-up workflow">
        <div className="board-top"><span><span className="live-dot" /> YOUR LEAD WORKFLOW</span><span className="pill">Example only</span></div>
        {workflow.map(([number, title, description, symbol], index) => <React.Fragment key={number}>
          <div className="workflow-node"><div className={`node-icon node-${index}`} aria-hidden="true">{symbol}</div><div><small>STEP {number}</small><h2>{title}</h2><p>{description}</p></div></div>
          {index < 2 && <div className="workflow-connector" aria-hidden="true">↓</div>}
        </React.Fragment>)}
        <div className="board-bottom"><span className="check-circle" aria-hidden="true">✓</span>Built around a process. Not a promise of instant revenue.</div>
      </div>
    </section>
    <section className="principles container" aria-label="Our approach"><div><span aria-hidden="true">01 /</span><strong>Start with one bottleneck</strong><p>Fix a real handoff before adding complexity.</p></div><div><span aria-hidden="true">02 /</span><strong>Use your existing tools</strong><p>Agree the integrations before work begins.</p></div><div><span aria-hidden="true">03 /</span><strong>Know what was delivered</strong><p>Test the workflow and document the handover.</p></div></section>
    <section id="how-it-works" className="section container"><div className="section-heading"><p className="eyebrow">FROM FRICTION TO FOLLOW-THROUGH</p><h2>A small, useful start.<br />Room to grow later.</h2><p>You don’t need to automate your whole business. Start where a missed handoff is costing your team time.</p></div><div className="three-grid">
      {[['Tell us what gets stuck', 'Share the repetitive task, the tools involved and what a good outcome looks like.'], ['Agree a concrete scope', 'We propose the workflow, acceptance checks, responsibilities and a written quote.'], ['Test, hand over, improve', 'Run agreed examples, review failure handling and get clear operating instructions.']].map(([title, text], index) => <article className="card process-card" key={title}><span className="step-number">0{index + 1}</span><h3>{title}</h3><p>{text}</p></article>)}
    </div></section>
    <section id="packages" className="section container"><div className="section-heading"><p className="eyebrow">A CLEAR STARTING POINT</p><h2>One setup.<br />Optional ongoing care.</h2><p>Indicative launch pricing in USD. A final quote follows a scope review. Third-party subscriptions, taxes and usage fees are separate.</p></div><div className="three-grid pricing-grid">
      <article className="card pricing-card featured"><span className="pill accent">START HERE</span><h3>Lead-to-CRM setup</h3><p>One repeatable workflow, from enquiry to next action.</p><p className="price">{money(config.setupPrice)}<small>from · one-time</small></p><ul className="check-list"><li>One enquiry and qualification flow</li><li>Up to two agreed tool connections</li><li>Follow-up task creation</li><li>Acceptance checks and handover guide</li></ul><a className="button primary" href="/onboarding?package=starter">Discuss a setup <span aria-hidden="true">↗</span></a></article>
      <article className="card pricing-card"><span className="pill">KEEP IT HEALTHY</span><h3>Automation care</h3><p>Maintenance for an existing, supported workflow.</p><p className="price">{money(config.carePrice)}<small>from · per month</small></p><ul className="check-list"><li>Scheduled workflow health review</li><li>Help investigating failed handoffs</li><li>One small agreed adjustment monthly</li><li>Written support scope; no 24/7 SLA</li></ul><a className="button secondary" href="/onboarding?package=care">Ask about care</a></article>
      <article className="card pricing-card"><span className="pill">SOMETHING DIFFERENT</span><h3>Custom workflow</h3><p>A different bottleneck, assessed before any commitment.</p><p className="price quote-price">Let’s scope it<small>written quote</small></p><ul className="check-list"><li>Process and integration discovery</li><li>Clear feasibility assessment</li><li>Agreed milestones and ownership</li><li>Human approval for sensitive actions</li></ul><a className="button secondary" href="/onboarding?package=custom">Describe your workflow</a></article>
    </div><p className="fine-print centered">No checkout, automatic subscription or guaranteed savings. Paid work begins only after a separate agreement.</p></section>
    <section className="section narrow"><div className="section-heading"><p className="eyebrow">BEFORE WE START</p><h2>Good questions.</h2></div><div className="faq">
      <details><summary>Is this an AI chatbot subscription?</summary><p>No. AutoFlow is a productized implementation service. AI is used only where it makes sense and is agreed in the scope. The first offer focuses on lead capture, CRM handoff and follow-up tasks.</p></details>
      <details><summary>Will you send messages to my customers automatically?</summary><p>Not by default. We agree which actions need human approval. Outbound email, customer messaging and paid integrations require explicit configuration and authorization.</p></details>
      <details><summary>Which tools can you connect?</summary><p>That depends on API access and your existing subscriptions. Tell us what you use. We confirm feasibility and costs before proposing work; no particular integration is promised before review.</p></details>
      <details><summary>What happens after I enquire?</summary><p>Your request is saved for an operator to review. Keep the confirmation reference. An enquiry is not an order, a payment, or a promise of a particular result.</p></details>
    </div></section>
    <section className="closing-cta container"><p className="eyebrow">LET’S MAKE THE NEXT STEP CLEAR</p><h2>What’s the one task<br />you’re tired of chasing?</h2><a className="button primary" href="/onboarding">Tell us about it <span aria-hidden="true">↗</span></a></section>
  </>;
}
