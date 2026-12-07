import React, { useEffect, useState } from 'react';
import HomePage from './components/HomePage.jsx';
import ClientOnboarding from './components/ClientOnboarding.jsx';
import AdminDashboard from './components/AdminDashboard.jsx';
import Privacy from './components/Privacy.jsx';
import { request } from './api.js';

export default function App() {
  const [config, setConfig] = useState(null);
  const [error, setError] = useState('');
  const path = window.location.pathname;
  useEffect(() => {
    let active = true;
    request('/api/config').then(value => { if (active) setConfig(value); }).catch(() => { if (active) setError('We cannot load the service right now. Please refresh to retry.'); });
    const titles = { '/': 'Less chasing. More follow-through.', '/onboarding': 'Plan your workflow', '/privacy': 'Privacy notice', '/admin': 'Operator dashboard' };
    document.title = `AutoFlow — ${titles[path] || 'Page not found'}`;
    return () => { active = false; };
  }, [path]);
  let page;
  if (error) page = <section className="narrow section"><h1>Temporarily unavailable</h1><p role="alert">{error}</p><button className="button primary" onClick={() => window.location.reload()}>Retry</button></section>;
  else if (!config) page = <section className="narrow section" role="status">Loading AutoFlow…</section>;
  else if (path === '/') page = <HomePage config={config} />;
  else if (path === '/onboarding') page = <ClientOnboarding />;
  else if (path === '/privacy') page = <Privacy config={config} />;
  else if (path === '/admin') page = <AdminDashboard />;
  else page = <section className="narrow section"><p className="eyebrow">404</p><h1>That page is not here.</h1><a href="/" className="button primary">Back to AutoFlow</a></section>;
  return <>
    <a className="skip-link" href="#main">Skip to content</a>
    <header className="site-header"><nav className="container topbar" aria-label="Main navigation">
      <a className="brand" href="/" aria-label="AutoFlow home"><span className="brand-mark" aria-hidden="true">↗</span>AutoFlow<span className="brand-dot">.</span></a>
      <div className="nav-links"><a href="/#how-it-works">How it works</a><a href="/#packages">Packages</a><a href="/onboarding" className="button small primary">Plan your workflow <span aria-hidden="true">↗</span></a></div>
    </nav></header>
    <main id="main" tabIndex={-1}>{page}</main>
    <footer className="site-footer container"><div><a className="brand" href="/">AutoFlow<span className="brand-dot">.</span></a><p>One useful workflow. A better working day.</p><small>{config?.businessName || 'Operator details pending launch review'} · © {new Date().getFullYear()}</small></div><div className="footer-links"><a href="/privacy">Privacy notice</a><a href="/onboarding">Make an enquiry</a>{config?.contactEmail && <a href={`mailto:${encodeURIComponent(config.contactEmail)}`}>Contact</a>}</div></footer>
  </>;
}
