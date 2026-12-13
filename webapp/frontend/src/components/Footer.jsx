export const FOOTER_TEXT =
  "Simulation mode: On-screen maintenance training experiment. No live hardware required.";

export default function Footer() {
  return (
    <footer className="app-footer border-t border-slate-200 bg-white/85 px-5 py-1.5 text-center text-xs text-muted">
      {FOOTER_TEXT}
    </footer>
  );
}
