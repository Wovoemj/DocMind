"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export default function LandingPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("docmind_token");
    if (token) router.replace("/app");
    else setChecking(false);
  }, [router]);

  if (checking) return null;

  return (
    <div className="landing">
      <nav className="landing-nav">
        <div className="landing-nav-logo">DocMind</div>
        <div className="landing-nav-links">
          <Link href="/login">
            <button className="btn btn-ghost">Sign In</button>
          </Link>
          <Link href="/register">
            <button className="btn btn-primary">Get Started</button>
          </Link>
        </div>
      </nav>

      <section className="landing-hero">
        <div className="landing-hero-badge">
          Powered by RAG Technology
        </div>
        <h1>
          Intelligent Document<br />
          <span>Q&A with AI</span>
        </h1>
        <p>
          Upload your documents, ask questions in natural language, and get 
          accurate answers with cited sources. DocMind understands your content 
          so you don&apos;t have to search through it.
        </p>
        <div className="landing-hero-actions">
          <Link href="/register">
            <button className="btn btn-primary btn-lg">Start for Free</button>
          </Link>
          <Link href="/login">
            <button className="btn btn-secondary btn-lg">Sign In</button>
          </Link>
        </div>
      </section>

      <section className="landing-features">
        <div className="landing-features-header">
          <h2>Everything you need for document intelligence</h2>
          <p>Upload any document format and get instant, accurate answers powered by advanced RAG pipelines.</p>
        </div>
        <div className="landing-features-grid">
          <div className="landing-feature-card">
            <div className="landing-feature-icon">{"\u{1F9E0}"}</div>
            <h3>RAG Pipeline</h3>
            <p>Advanced Retrieval-Augmented Generation ensures answers are grounded in your actual documents, not generic knowledge.</p>
          </div>
          <div className="landing-feature-card">
            <div className="landing-feature-icon">{"\u{1F4C4}"}</div>
            <h3>Multi-Format Support</h3>
            <p>Upload PDF, DOCX, Markdown, and plain text files. DocMind handles them all with intelligent chunking and indexing.</p>
          </div>
          <div className="landing-feature-card">
            <div className="landing-feature-icon">{"\u{1F4AC}"}</div>
            <h3>Smart Q&A</h3>
            <p>Ask questions naturally. Our AI understands context, handles follow-ups, and provides comprehensive answers.</p>
          </div>
          <div className="landing-feature-card">
            <div className="landing-feature-icon">{"\u{1F517}"}</div>
            <h3>Source Citations</h3>
            <p>Every answer includes cited sources with relevance scores, so you can verify and trust the information.</p>
          </div>
        </div>
      </section>

      <section className="landing-cta">
        <h2>Ready to unlock your documents?</h2>
        <p>Get started in seconds. No credit card required.</p>
        <Link href="/register">
          <button className="btn btn-primary btn-lg">Create Free Account</button>
        </Link>
      </section>

      <footer className="landing-footer">
        DocMind &mdash; AI-Powered Document Intelligence
      </footer>
    </div>
  );
}
