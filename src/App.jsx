import React, { useEffect, useState } from 'react';
import HomePage from './components/HomePage.jsx';
import ClientOnboarding from './components/ClientOnboarding.jsx';
import Admin from './components/Admin.jsx';
import Privacy from './components/Privacy.jsx';
import Layout from './components/Layout.jsx';

export default function App() {
  const [config, setConfig] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const path = window.location.pathname;
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    fetch('/api/config', { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error();
      setConfig(await response.json());
    }).catch(error => { if (error.name !== 'AbortError') setError('We could not load the service information. Please try again.'); });
    return () => controller.abort();
  }, [attempt]);
  useEffect(() => {
    const titles = { '/': 'Practical business automation', '/onboarding': 'Tell us about your workflow', '/privacy': 'Privacy notice', '/admin': 'Operator workspace' };
    document.title = `${titles[path] || 'Page not found'} | AutoFlow`;
  }, [path]);
  return <Layout config={config}>
    {error ? <section className="section narrow"><h1>Temporarily unavailable</h1><p role="alert">{error}</p><button onClick={() => setAttempt(value => value + 1)}>Retry</button></section>
      : !config ? <section className="section narrow" role="status">Loading AutoFlow…</section>
      : path === '/' ? <HomePage config={config} />
      : path === '/onboarding' ? <ClientOnboarding config={config} />
      : path === '/privacy' ? <Privacy config={config} />
      : path === '/admin' ? <Admin />
      : <section className="section narrow"><h1>Page not found</h1><a href="/">Return home</a></section>}
  </Layout>;
}
