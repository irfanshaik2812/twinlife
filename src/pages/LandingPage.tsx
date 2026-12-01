import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ShieldCheck,
  Heart,
  Activity,
  Layers,
  Sparkles,
  Lock,
  Compass,
  FileCheck2,
  Check,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import humanBodyIllustration from '../assets/images/human_body_health_illustration_1796130746810.jpg';

export function LandingPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [imageError, setImageError] = useState(false);

  return (
    <div className="min-h-screen bg-[#FCFDFE] text-slate-800 antialiased selection:bg-blue-100 selection:text-blue-900">
      {/* Top Navigation Bar: Minimal 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-slate-100/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-18 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Single text element brand wordmark */}
          <Link
            to="/"
            className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100/80">
              <Activity className="h-4 w-4" />
            </span>
            <span className="tracking-tight text-slate-900 font-semibold">LIFETWIN AI</span>
          </Link>

          {/* Zone 2: Concise single-line navigation links */}
          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-600">
            <a href="#overview" className="hover:text-blue-600 transition-colors whitespace-nowrap shrink-0">
              Overview
            </a>
            <a href="#architecture" className="hover:text-blue-600 transition-colors whitespace-nowrap shrink-0">
              Platform Architecture
            </a>
            <a href="#destinations" className="hover:text-blue-600 transition-colors whitespace-nowrap shrink-0">
              Intelligence Modules
            </a>
            <a href="#privacy" className="hover:text-blue-600 transition-colors whitespace-nowrap shrink-0">
              Privacy &amp; Security
            </a>
          </nav>

          {/* Zone 3: Primary Action & Login Buttons */}
          <div className="flex items-center gap-3 shrink-0">
            <Link
              to={user ? '/dashboard' : '/auth?mode=login'}
              className="rounded-xl px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              {user ? 'Dashboard' : 'Login'}
            </Link>
            <button
              type="button"
              onClick={() => navigate(user ? '/dashboard' : '/auth?mode=signup')}
              className="rounded-xl bg-blue-600 px-4.5 py-2 text-xs sm:text-sm font-semibold text-white shadow-sm hover:bg-blue-700 active:scale-[0.99] transition-all whitespace-nowrap shrink-0"
            >
              {user ? 'Open Dashboard' : 'Get Started'}
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden pt-12 pb-20 sm:pt-16 sm:pb-28">
        {/* Soft Ambient Radiance in healthcare palette */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 -z-10 h-[560px] w-[880px] -translate-x-1/2 rounded-full bg-gradient-to-b from-blue-50/70 via-teal-50/40 to-transparent blur-3xl opacity-80"
        />

        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-14">
            {/* Left Content */}
            <div className="lg:col-span-7 space-y-6 animate-fade-in">
              <div className="inline-flex items-center gap-2 rounded-full border border-teal-200/60 bg-teal-50/70 px-3.5 py-1 text-xs font-medium text-teal-800">
                <span className="h-1.5 w-1.5 rounded-full bg-teal-600" />
                <span>Personal Health Intelligence</span>
              </div>

              <div className="space-y-3">
                <h1 className="font-display text-4xl font-extrabold tracking-tight text-slate-950 sm:text-5xl lg:text-6xl leading-[1.08] [text-wrap:balance]">
                  LIFETWIN AI
                </h1>
                <p className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-slate-700">
                  Your Body. Your Data. Your Intelligence.
                </p>
              </div>

              <p className="max-w-xl text-base sm:text-lg text-slate-600 leading-relaxed font-sans">
                An intelligent, longitudinal digital representation of your personal physiology. Harmonize real-world smartwatch records, Google Takeout archives, and continuous biometric trends into clinical-grade lifestyle insight.
              </p>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link
                  to={user ? '/dashboard' : '/auth?mode=signup'}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 active:scale-[0.99] transition-all whitespace-nowrap"
                >
                  <span>{user ? 'Enter Dashboard' : 'Get Started'}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>

                <Link
                  to={user ? '/dashboard' : '/auth?mode=login'}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors whitespace-nowrap shadow-xs"
                >
                  <span>Login to Account</span>
                </Link>
              </div>

              {/* Serene Trust Markers */}
              <div className="pt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500 font-sans">
                <span className="flex items-center gap-1.5 text-slate-700">
                  <Check className="h-3.5 w-3.5 text-teal-600" />
                  <span>Preserves Your Existing Supabase Records</span>
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="flex items-center gap-1.5 text-slate-700">
                  <Check className="h-3.5 w-3.5 text-teal-600" />
                  <span>Zero Fabricated Readings</span>
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="flex items-center gap-1.5 text-slate-700">
                  <Check className="h-3.5 w-3.5 text-teal-600" />
                  <span>Private Row-Level Security</span>
                </span>
              </div>
            </div>

            {/* Right: Beautiful Human-Body Illustration with Subtle Floating Elements */}
            <div className="lg:col-span-5 relative flex justify-center animate-fade-in-delayed">
              <div className="relative w-full max-w-[420px] rounded-3xl border border-slate-200/70 bg-gradient-to-b from-white via-slate-50/50 to-blue-50/30 p-5 shadow-xl shadow-slate-200/50">
                {/* Visual Frame */}
                <div className="relative overflow-hidden rounded-2xl bg-white border border-slate-100 flex items-center justify-center p-2 min-h-[460px]">
                  {!imageError ? (
                    <img
                      src={humanBodyIllustration}
                      alt="LifeTwin AI human anatomical model illustration"
                      onError={() => setImageError(true)}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-contain max-h-[440px] select-none transition-transform duration-700 hover:scale-[1.02]"
                    />
                  ) : (
                    /* High-fidelity SVG Fallback Container */
                    <div className="flex flex-col items-center justify-center py-12 px-6 text-center space-y-4">
                      <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
                        <Activity className="h-10 w-10 stroke-[1.5]" />
                      </div>
                      <p className="font-display text-base font-semibold text-slate-900">Anatomical Health Model</p>
                      <p className="text-xs text-slate-500 max-w-xs">
                        A personalized digital representation reflecting your verified resting heart rate, oxygen saturation, and activity history.
                      </p>
                    </div>
                  )}

                  {/* Subtle Floating Biometric Cards */}
                  <div
                    aria-label="Resting Heart Rate telemetry node"
                    className="absolute top-8 right-3 animate-float rounded-xl border border-blue-100/90 bg-white/95 px-3 py-2 shadow-md shadow-blue-900/5 backdrop-blur-sm"
                  >
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                        <Heart className="h-3.5 w-3.5" />
                      </span>
                      <div>
                        <p className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">Resting Heart</p>
                        <p className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                          64 <span className="text-[10px] font-normal text-slate-500">bpm</span>
                        </p>
                      </div>
                    </div>
                  </div>

                  <div
                    aria-label="SpO2 oxygen saturation node"
                    className="absolute bottom-16 left-3 animate-float-delayed rounded-xl border border-teal-100/90 bg-white/95 px-3 py-2 shadow-md shadow-teal-900/5 backdrop-blur-sm"
                  >
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
                        <Activity className="h-3.5 w-3.5" />
                      </span>
                      <div>
                        <p className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">Blood Oxygen</p>
                        <p className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                          98.5 <span className="text-[10px] font-normal text-slate-500">% SpO2</span>
                        </p>
                      </div>
                    </div>
                  </div>

                  <div
                    aria-label="Circadian balance indicator"
                    className="absolute top-1/2 -left-2 -translate-y-1/2 animate-float rounded-xl border border-slate-200/80 bg-white/95 px-2.5 py-1.5 shadow-sm backdrop-blur-sm hidden sm:flex items-center gap-2"
                  >
                    <span className="h-2 w-2 rounded-full bg-teal-500" />
                    <span className="text-[11px] font-medium text-slate-700 font-sans">Circadian Balance Nominal</span>
                  </div>
                </div>

                {/* Quiet caption */}
                <div className="mt-3 text-center">
                  <p className="text-[11px] text-slate-400 font-sans">
                    Digital Twin Physiology Engine · Dynamic Anatomic Mapping
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Core Philosophy / Architecture */}
      <section id="architecture" className="border-t border-slate-100 bg-[#F9FBFC] py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">Scientific Foundation</p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950">
              Health intelligence built on genuine evidence
            </h2>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed font-sans">
              Unlike generic fitness trackers, LifeTwin AI adheres to a strict data philosophy: never invent missing measurements, distinguish observations from lifestyle inferences, and preserve full provenance for every record.
            </p>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-3">
            <div className="rounded-2xl border border-slate-200/70 bg-white p-7 shadow-xs space-y-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
                <FileCheck2 className="h-5 w-5" />
              </div>
              <h3 className="font-display text-base font-bold text-slate-900">01. Real-World Records</h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed font-sans">
                Native ingestion of Google Takeout ZIP archives, Android Health Connect, and connected hardware sensors with nanosecond timestamp precision.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/70 bg-white p-7 shadow-xs space-y-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700 ring-1 ring-teal-100">
                <Sparkles className="h-5 w-5" />
              </div>
              <h3 className="font-display text-base font-bold text-slate-900">02. Gemini Reasoning Engine</h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed font-sans">
                Gemini analyzes your longitudinal health history to highlight baseline shifts, activity changes, and physiological correlations without hallucination.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/70 bg-white p-7 shadow-xs space-y-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-50 text-slate-700 ring-1 ring-slate-200">
                <Compass className="h-5 w-5" />
              </div>
              <h3 className="font-display text-base font-bold text-slate-900">03. Digital Twin Visualization</h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed font-sans">
                An interactive 3D human body model that adapts to your actual biometric readings across cardiovascular, respiratory, and metabolic systems.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: The Five Primary Destinations */}
      <section id="destinations" className="py-20 border-t border-slate-100 bg-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-12">
            <div className="max-w-xl space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">Core Experience</p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950">
                Five dedicated intelligence destinations
              </h2>
            </div>
            <Link
              to={user ? '/dashboard' : '/auth?mode=signup'}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <span>Explore full platform</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                number: '01',
                title: 'AI Assistant',
                tag: 'Gemini Analytical Engine',
                desc: 'Conversational health intelligence grounded in your verified records. Inquire about heart rate trends, activity fluctuations, and monthly summaries with cited dates.',
              },
              {
                number: '02',
                title: '3D Digital Twin',
                tag: 'Interactive Three.js Anatomy',
                desc: 'Explore your biological systems in three dimensions. Cardiac pulse and respiratory wave indicators dynamically reflect genuine recorded measurements.',
              },
              {
                number: '03',
                title: 'Time Travel Digital Twin',
                tag: 'Longitudinal Playback',
                desc: 'Step backward across days, weeks, or months to inspect past physiological states and compare two historical windows side-by-side.',
              },
              {
                number: '04',
                title: 'Personal Experiment Lab',
                tag: 'Hypothesis & Baseline Trials',
                desc: 'Design personal lifestyle experiments. Automatically calculate pre-trial baselines from historical data and evaluate follow-up shifts with Gemini interpretation.',
              },
              {
                number: '05',
                title: 'AI Insights',
                tag: 'Google Takeout Analytics',
                desc: 'A dedicated laboratory strictly isolated to genuine Takeout ZIP archives. Automatically discover available metrics, inspect raw data tables, and export CSVs.',
              },
              {
                number: '06',
                title: 'Global Voice Assistant',
                tag: 'ElevenLabs Voice Engine',
                desc: 'Accessible across every authenticated page. Converse using natural voice recognition and speech generation with route-aware navigation.',
              },
            ].map((card) => (
              <div
                key={card.number}
                className="group relative rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs hover:border-blue-300 hover:shadow-md transition-all"
              >
                <div className="flex items-baseline justify-between mb-3">
                  <span className="font-mono text-xs font-bold text-blue-600">{card.number}</span>
                  <span className="text-[11px] font-medium text-teal-700 bg-teal-50 px-2.5 py-0.5 rounded-md">
                    {card.tag}
                  </span>
                </div>
                <h3 className="font-display text-base font-bold text-slate-900 group-hover:text-blue-600 transition-colors">
                  {card.title}
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-slate-600 leading-relaxed font-sans">
                  {card.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 4: Privacy & Medical Boundary Statement */}
      <section id="privacy" className="border-t border-slate-100 bg-[#F9FBFC] py-18">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid gap-10 lg:grid-cols-12 items-center">
            <div className="lg:col-span-8 space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-teal-800">
                <ShieldCheck className="h-4 w-4 text-teal-600" />
                <span>Security &amp; Ethical Guardrails</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950">
                Engineered for personal privacy and honesty
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed max-w-2xl font-sans">
                Health information is sacred. LifeTwin AI maintains complete user isolation through Supabase Row-Level Security, keeps all API secrets on protected server environments, and never shares your health records with third parties.
              </p>
              <div className="grid gap-3 sm:grid-cols-2 pt-2 text-xs text-slate-600">
                <div className="flex items-start gap-2">
                  <Lock className="h-4 w-4 text-teal-600 mt-0.5 shrink-0" />
                  <span>Row-Level Security isolates every user’s records</span>
                </div>
                <div className="flex items-start gap-2">
                  <Layers className="h-4 w-4 text-blue-600 mt-0.5 shrink-0" />
                  <span>Preserves your existing Supabase schema and imports</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs text-center space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
                <Heart className="h-6 w-6" />
              </div>
              <div>
                <p className="font-display text-base font-bold text-slate-900">Wellness Intelligence</p>
                <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                  LifeTwin AI provides educational wellness analysis and personal pattern discovery. It does not provide medical diagnosis or replace professional clinical care.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 5: Minimal Closing CTA */}
      <section className="py-20 border-t border-slate-100 bg-white text-center">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 space-y-6">
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950">
            Understand your body. Explore your history.
          </h2>
          <p className="text-base text-slate-600 max-w-xl mx-auto font-sans leading-relaxed">
            Connect your smartwatch archives or log in with your existing account to experience your living Digital Twin.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              to={user ? '/dashboard' : '/auth?mode=signup'}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 active:scale-[0.99] transition-all whitespace-nowrap"
            >
              <span>Get Started</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to={user ? '/dashboard' : '/auth?mode=login'}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <span>Login</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-100 bg-[#FCFDFE] py-10">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 font-sans">
          <div className="flex items-center gap-2 font-display font-semibold text-slate-900">
            <Activity className="h-4 w-4 text-blue-600" />
            <span>LIFETWIN AI</span>
          </div>
          <p className="text-center sm:text-right">
            Your Body. Your Data. Your Intelligence. © {new Date().getFullYear()} LifeTwin AI.
          </p>
        </div>
      </footer>
    </div>
  );
}
