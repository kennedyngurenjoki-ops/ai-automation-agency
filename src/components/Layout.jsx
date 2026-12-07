import React from 'react';

export default function Layout({ config, children }) {
  return <>
    <a className="skip-link" href="#main">Skip to content</a>
    <header className="site-header"><nav className="container nav" aria-label="Main navigation">
      <a className="brand" href="/" aria-label="AutoFlow home"><span className="brand-mark" aria-hidden="true">↗</span>AutoFlow<span className="brand-dot">.</span></a>
      <div className="nav-links"><a href="/#how-it-works">How it works</a><a href="/#services">Services</a><a className="button small" href="/onboarding">Discuss a workflow <span aria-hidden="true">↗</span></a></div>
    </nav></header>
    {config && (!config.businessName || !config.contactEmail) && <aside className="preview-notice" role="status">Preview configuration · operator identity and business contact must be set before public launch.</aside>}
    <main id="main">{children}</main>
    <footer className="site-footer"><div className="container footer-inner"><div><a className="brand" href="/">AutoFlow<span className="brand-dot">.</span></a><p>Less copying. Better follow-through.</p></div><div className="footer-links"><a href="/privacy">Privacy notice</a>{config?.contactEmail && <a href={`mailto:${config.contactEmail}`}>Contact the team</a>}<span>© {new Date().getFullYear()} {config?.businessName || 'AutoFlow'}</span></div></div></footer>
  </>;
}
