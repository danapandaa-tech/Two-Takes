import { CLIP_SERVICES } from "../shared/formats";
import * as Sentry from "@sentry/react";
import { useQuery } from "convex/react";
import { useEffect } from "react";
import { BrowserRouter, Link, NavLink, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { api } from "../convex/_generated/api";
import { SessionProvider, convex, useSession } from "./lib/session";
import { Landing } from "./pages/Landing";
import { Library } from "./pages/Library";
import { Share } from "./pages/Share";
import { NewDebate, Studio } from "./pages/Studio";

export function App() {
  if (!convex) {
    return (
      <main className="page narrow">
        <h1 className="display">Almost there</h1>
        <p>Two Takes can't find its Convex backend. Set <code>VITE_CONVEX_URL</code> and restart. The README has the steps.</p>
      </main>
    );
  }
  return (
    <Sentry.ErrorBoundary fallback={<Crash />}>
      <SessionProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Landing />} />
              <Route path="studio" element={<SignedIn><NewDebate /></SignedIn>} />
              <Route path="studio/:id" element={<SignedIn><Studio /></SignedIn>} />
              <Route path="library" element={<SignedIn><Library /></SignedIn>} />
              <Route path="d/:shareId" element={<Share />} />
              <Route path="callback" element={<p className="page narrow" role="status">Signing you in…</p>} />
              <Route path="*" element={<Lost />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </SessionProvider>
    </Sentry.ErrorBoundary>
  );
}

const NAMES = { workos: "WorkOS sign-in", firecrawl: "Firecrawl", assemblyai: "AssemblyAI", llm: "Script writer", clips: "Presenter videos" } as const;
function DemoBadge() {
  const live = useQuery(api.status.providers);
  if (!live) return null;
  const mocked = (Object.keys(NAMES) as (keyof typeof NAMES)[]).filter((k) => !live[k]);
  if (mocked.length === 0) return null;
  return (
    <details className="demo-badge">
      <summary>Demo mode</summary>
      <div>
        <p>These services don't have a key yet, so a stand-in is answering for them:</p>
        <ul>{mocked.map((k) => <li key={k}>{NAMES[k]}{k === "clips" && ` (${CLIP_SERVICES[live.clipService].name}, needs ${live.missingClipKeys.join(" and ") || "demo mode off"})`}</li>)}</ul>
        <p>Add a key and that service goes live. No code changes.</p>
      </div>
    </details>
  );
}

function Layout() {
  const films = CLIP_SERVICES[useQuery(api.status.providers)?.clipService ?? "hedra"].name;
  const { demo, signedIn, loading, name, signIn, signOut } = useSession();
  const { pathname } = useLocation();
  useEffect(() => { scrollTo(0, 0); }, [pathname]);
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="top">
        <Link to="/" className="brand" aria-label="Two Takes, home"><span>Two</span><span>Takes</span></Link>
        <nav aria-label="Main">
          <NavLink to="/studio" end>New debate</NavLink>
          <NavLink to="/library">Library</NavLink>
          {!demo && !loading && (signedIn
            ? <button className="link" onClick={signOut} title={`Signed in as ${name}`}>Sign out</button>
            : <button className="link" onClick={signIn}>Sign in</button>)}
          <DemoBadge />
        </nav>
      </header>
      <main id="main" tabIndex={-1}><Outlet /></main>
      <footer className="foot">
        <p>Every presenter, voice and script here is AI-generated. We argue with ideas, never people.</p>
        <p>Built with Convex, {films}, AssemblyAI and Firecrawl.</p>
      </footer>
    </>
  );
}

function SignedIn({ children }: { children: React.ReactNode }) {
  const { loading, signedIn, signIn } = useSession();
  if (loading) return <p className="page narrow" role="status">Checking your ticket…</p>;
  if (signedIn) return children;
  return (
    <div className="page narrow">
      <h1 className="display">Sign in to step up</h1>
      <p>Your takes, scripts and debates stay in your own library.</p>
      <button className="btn" onClick={signIn}>Sign in</button>
    </div>
  );
}
function Lost() {
  return (
    <div className="page narrow">
      <h1 className="display">Nobody's on this stage</h1>
      <p>That page doesn't exist.</p>
      <Link className="btn" to="/">Back to the start</Link>
    </div>
  );
}
function Crash() {
  return (
    <main className="page narrow">
      <h1 className="display">The lights went out</h1>
      <p>Something broke on this page. Your debates are safe.</p>
      <button className="btn" onClick={() => location.reload()}>Reload</button>
    </main>
  );
}
